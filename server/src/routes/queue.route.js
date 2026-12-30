import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  getQueue,
  updateQueuePriority,
  updateQueueStatus,
} from "../controllers/queue.controller.js";

const router = Router();
router.use(authenticate);

router.get("/", getQueue);
router.patch("/:id/status", authorize("admin", "receptionist", "doctor"), updateQueueStatus);
router.patch("/:id/priority", authorize("doctor", "admin"), updateQueuePriority);

export default router;
