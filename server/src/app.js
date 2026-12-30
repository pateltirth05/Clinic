import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import healthRoutes from "./routes/health.route.js";
import authRoutes from "./routes/auth.route.js";
import publicRoutes from "./routes/public.route.js";
import doctorRoutes from "./routes/doctors.route.js";
import patientRoutes from "./routes/patients.route.js";
import appointmentRoutes from "./routes/appointments.route.js";
import queueRoutes from "./routes/queue.route.js";
import consultationRoutes from "./routes/consultations.route.js";
import prescriptionRoutes from "./routes/prescriptions.route.js";
import pharmacyRoutes from "./routes/pharmacy.route.js";
import labRoutes from "./routes/lab.route.js";
import billingRoutes from "./routes/billing.route.js";
import dashboardRoutes from "./routes/dashboard.route.js";
import managementRoutes from "./routes/management.route.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

app.use(helmet());

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(clean)) return callback(null, true);
      return callback(new Error(`CORS blocked origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "4mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get("/", (req, res) => {
  res.json({
    name: "Clinic Bundal ERP API",
    status: "operational",
  });
});

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/queue", queueRoutes);
app.use("/api/consultations", consultationRoutes);
app.use("/api/prescriptions", prescriptionRoutes);
app.use("/api/pharmacy", pharmacyRoutes);
app.use("/api/lab", labRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/management", managementRoutes);

// Express 5 catch-all 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
});

app.use(errorHandler);

export default app;
