import { Server } from "socket.io";
import jwt from "jsonwebtoken";

let ioInstance = null;

export function initSocket(httpServer) {
  const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  ioInstance = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace("Bearer ", "");
      if (!token) {
        // Allow unauthenticated public tracking clients in limited public room
        socket.data.user = null;
        return next();
      }
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      socket.data.user = decoded;
      return next();
    } catch {
      return next(new Error("Unauthorized socket connection"));
    }
  });

  ioInstance.on("connection", (socket) => {
    const user = socket.data.user;
    if (user) {
      socket.join(`clinic:${user.clinicId}`);
      socket.join(`role:${user.clinicId}:${user.role}`);
      socket.join(`user:${user.id}`);
      if (user.role === "doctor") {
        socket.join(`doctor:${user.id}`);
      }
      // Admin and receptionist can listen to clinic-wide operational feeds
      if (user.role === "admin" || user.role === "receptionist") {
        socket.join(`ops:${user.clinicId}`);
      }
    }

    socket.on("disconnect", () => {
      // handled automatically by socket.io
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitEvent(rooms, eventName, payload = {}) {
  if (!ioInstance) return;
  const targets = Array.isArray(rooms) ? rooms : [rooms];
  for (const room of targets) {
    if (room) {
      ioInstance.to(room).emit(eventName, payload);
    }
  }
}
