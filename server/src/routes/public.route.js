import { Router } from "express";
import {
  createPublicAppointment,
  getDoctorAvailableSlots,
  getPublicClinic,
  getPublicDoctorById,
  getPublicDoctors,
  getPublicDoctorSlots,
  trackAppointment,
} from "../controllers/public.controller.js";

const router = Router();

router.get("/clinic", getPublicClinic);
router.get("/doctors", getPublicDoctors);
router.get("/doctors/:id", getPublicDoctorById);
router.get("/doctors/:id/slots", getPublicDoctorSlots);
router.post("/appointments", createPublicAppointment);
router.get("/track/:token", trackAppointment);

export { getDoctorAvailableSlots };
export default router;
