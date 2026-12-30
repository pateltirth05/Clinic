import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createStaff,
  getAttendance,
  getClinicSettings,
  listAuditLogs,
  listNotifications,
  listStaff,
  markAttendance,
  markNotificationRead,
  updateClinicSettings,
  updateStaffStatus,
} from "../controllers/management.controller.js";

const router = Router();
router.use(authenticate);

router.get("/staff", authorize("admin", "accountant", "receptionist"), listStaff);
router.post("/staff", authorize("admin"), createStaff);
router.patch("/staff/:id/status", authorize("admin"), updateStaffStatus);

router.get("/attendance", authorize("admin", "accountant"), getAttendance);
router.post("/attendance", authorize("admin"), markAttendance);

router.get("/notifications", listNotifications);
router.post("/notifications/:id/read", markNotificationRead);

router.get("/audit-logs", authorize("admin"), listAuditLogs);

router.get("/settings", authorize("admin"), getClinicSettings);
router.patch("/settings", authorize("admin"), updateClinicSettings);

export default router;
