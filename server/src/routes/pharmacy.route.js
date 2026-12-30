import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createBatch,
  createMedicine,
  createPurchaseOrder,
  createSupplier,
  dispensePrescription,
  listBatches,
  listCategories,
  listMedicines,
  listPurchaseOrders,
  listStockMovements,
  listSuppliers,
  receivePurchaseOrder,
  updateMedicine,
} from "../controllers/pharmacy.controller.js";

const router = Router();
router.use(authenticate);

router.get("/categories", listCategories);
router.get("/medicines", listMedicines);
router.post("/medicines", authorize("admin", "pharmacist"), createMedicine);
router.patch("/medicines/:id", authorize("admin", "pharmacist"), updateMedicine);

router.get("/batches", authorize("admin", "pharmacist"), listBatches);
router.post("/batches", authorize("admin", "pharmacist"), createBatch);
router.get("/movements", authorize("admin", "pharmacist"), listStockMovements);

router.get("/suppliers", authorize("admin", "pharmacist"), listSuppliers);
router.post("/suppliers", authorize("admin", "pharmacist"), createSupplier);

router.get("/purchases", authorize("admin", "pharmacist"), listPurchaseOrders);
router.post("/purchases", authorize("admin", "pharmacist"), createPurchaseOrder);
router.post("/purchases/:id/receive", authorize("admin", "pharmacist"), receivePurchaseOrder);

router.post("/dispense", authorize("admin", "pharmacist"), dispensePrescription);

export default router;
