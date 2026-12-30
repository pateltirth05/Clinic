import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  checkInAppointment,
  createAppointment,
  listAppointments,
  updateAppointment,
} from "../controllers/appointments.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", listAppointments);
router.post("/", authorize("admin", "receptionist"), createAppointment);
router.post("/:id/check-in", authorize("admin", "receptionist"), checkInAppointment);
router.patch("/:id", authorize("admin", "receptionist", "doctor"), updateAppointment);

export default router;
