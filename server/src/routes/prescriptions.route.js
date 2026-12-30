import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  getPrescriptionById,
  listPrescriptions,
} from "../controllers/prescriptions.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", authorize("admin", "doctor", "pharmacist", "receptionist"), listPrescriptions);
router.get("/:id", authorize("admin", "doctor", "pharmacist"), getPrescriptionById);

export default router;
