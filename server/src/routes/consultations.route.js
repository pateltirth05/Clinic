import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  completeConsultation,
  getConsultationById,
  listConsultations,
  startConsultation,
} from "../controllers/consultations.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("admin", "doctor", "receptionist"), listConsultations);
router.post("/start", authorize("doctor", "admin"), startConsultation);
router.get("/:id", authorize("admin", "doctor"), getConsultationById);
router.post("/:id/complete", authorize("doctor", "admin"), completeConsultation);

export default router;
