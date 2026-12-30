import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createPatient,
  getPatientById,
  listPatients,
  updatePatient,
} from "../controllers/patients.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", listPatients);
router.get("/:id", getPatientById);
router.post("/", authorize("admin", "receptionist", "doctor"), createPatient);
router.patch("/:id", authorize("admin", "receptionist", "doctor"), updatePatient);

export default router;
