import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createException,
  deleteException,
  getDoctorSlots,
  listDoctors,
  updateAvailability,
  updateSchedules,
} from "../controllers/doctors.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", listDoctors);
router.get("/:id/slots", getDoctorSlots);
router.patch("/:id/availability", authorize("admin", "receptionist", "doctor"), updateAvailability);
router.put("/:id/schedules", authorize("admin", "doctor"), updateSchedules);
router.post("/:id/exceptions", authorize("admin", "receptionist", "doctor"), createException);
router.delete("/:id/exceptions/:exceptionId", authorize("admin", "receptionist", "doctor"), deleteException);

export default router;
