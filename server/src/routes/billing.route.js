import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createExpense,
  createRefund,
  getBillingSummary,
  listExpenses,
  listInvoices,
  recordPayment,
} from "../controllers/billing.controller.js";

const router = Router();
router.use(authenticate);

router.get("/invoices", authorize("admin", "accountant", "receptionist", "pharmacist", "lab_technician"), listInvoices);
router.post("/payments", authorize("admin", "accountant", "receptionist", "pharmacist", "lab_technician"), recordPayment);
router.post("/refunds", authorize("admin", "accountant"), createRefund);
router.get("/expenses", authorize("admin", "accountant"), listExpenses);
router.post("/expenses", authorize("admin", "accountant"), createExpense);
router.get("/summary", authorize("admin", "accountant"), getBillingSummary);

export default router;
