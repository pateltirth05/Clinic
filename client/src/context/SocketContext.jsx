import { createContext, useContext, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useQueryClient } from "@tanstack/react-query";
import { SOCKET_URL } from "@/lib/api";
import { useAuth } from "./AuthContext";
import { toast } from "sonner";

const SocketContext = createContext({ connected: false, socket: null });

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem("cb_token");
    if (!user || !token) {
      setConnected(false);
      setSocket(null);
      return;
    }

    const s = io(SOCKET_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1500,
    });

    s.on("connect", () => {
      setConnected(true);
      queryClient.invalidateQueries();
    });
    s.on("disconnect", () => setConnected(false));

    const invalidate = (...keys) => {
      keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
    };

    s.on("appointment:created", () => {
      invalidate("appointments", "dashboard", "queue");
      toast.info("New appointment updated in real time");
    });
    s.on("appointment:updated", () => invalidate("appointments", "dashboard"));
    s.on("appointment:cancelled", () => invalidate("appointments", "dashboard", "queue"));
    s.on("appointment:checked-in", (p) => {
      invalidate("appointments", "queue", "dashboard");
      if (p?.queueEntry?.token_label) {
        toast.info(`Patient checked in — Token ${p.queueEntry.token_label}`);
      }
    });

    s.on("queue:updated", () => invalidate("queue", "dashboard", "appointments"));
    s.on("queue:patient-called", (p) => {
      invalidate("queue", "dashboard");
      if (p?.token_label) toast.info(`Token ${p.token_label} called`);
    });
    s.on("queue:patient-skipped", () => invalidate("queue", "dashboard"));
    s.on("queue:patient-recalled", () => invalidate("queue", "dashboard"));

    s.on("consultation:started", () => invalidate("consultations", "queue", "appointments", "dashboard"));
    s.on("consultation:completed", () => invalidate("consultations", "queue", "appointments", "dashboard", "invoices"));

    s.on("prescription:created", (p) => {
      invalidate("prescriptions", "dashboard");
      toast.info(`New prescription received${p?.patientName ? ` for ${p.patientName}` : ""}`);
    });
    s.on("pharmacy:dispensed", () => invalidate("prescriptions", "medicines", "batches", "movements", "invoices", "dashboard"));
    s.on("inventory:updated", () => invalidate("medicines", "batches", "movements", "dashboard", "purchases"));

    s.on("lab:order-created", (p) => {
      invalidate("lab-orders", "dashboard");
      toast.info(`New lab order received${p?.patientName ? ` for ${p.patientName}` : ""}`);
    });
    s.on("lab:sample-collected", () => invalidate("lab-orders", "dashboard"));
    s.on("lab:report-ready", () => {
      invalidate("lab-orders", "dashboard", "invoices");
      toast.info("Lab report ready for review");
    });

    s.on("payment:recorded", () => invalidate("invoices", "billing-summary", "dashboard"));
    s.on("notification:created", () => invalidate("notifications"));
    s.on("doctor:availability-updated", () => invalidate("doctors", "dashboard"));

    setSocket(s);

    return () => {
      s.disconnect();
    };
  }, [user, queryClient]);

  return (
    <SocketContext.Provider value={{ connected, socket }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
