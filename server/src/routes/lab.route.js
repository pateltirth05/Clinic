import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  collectSample,
  createLabTest,
  listLabOrders,
  listLabTests,
  reviewLabReport,
  uploadLabReport,
} from "../controllers/lab.controller.js";

const router = Router();
router.use(authenticate);

router.get("/tests", listLabTests);
router.post("/tests", authorize("admin", "lab_technician"), createLabTest);

router.get("/orders", authorize("admin", "doctor", "lab_technician", "receptionist"), listLabOrders);
router.post("/orders/:id/collect-sample", authorize("admin", "lab_technician"), collectSample);
router.post("/order-items/:itemId/report", authorize("admin", "lab_technician"), uploadLabReport);
router.post("/reports/:reportId/review", authorize("admin", "doctor"), reviewLabReport);

export default router;
