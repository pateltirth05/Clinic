import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { nextInvoiceNumber } from "../utils/helpers.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";

const router = Router();
router.use(authenticate);

// Medicine categories
router.get(
  "/categories",
  asyncHandler(async (req, res) => {
    const resCats = await query(
      `SELECT * FROM medicine_categories WHERE clinic_id = $1 ORDER BY name ASC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, categories: resCats.rows });
  })
);

// Medicines catalogue with total unexpired available stock & lowest selling price
router.get(
  "/medicines",
  asyncHandler(async (req, res) => {
    const { search, categoryId, lowStock } = req.query;
    const params = [req.user.clinic_id];
    const clauses = ["m.clinic_id = $1"];

    if (search) {
      params.push(`%${search.trim()}%`);
      clauses.push(`(m.name ILIKE $${params.length} OR COALESCE(m.generic_name,'') ILIKE $${params.length} OR COALESCE(m.brand_name,'') ILIKE $${params.length})`);
    }
    if (categoryId && categoryId !== "all") {
      params.push(categoryId);
      clauses.push(`m.category_id = $${params.length}`);
    }

    const medsRes = await query(
      `SELECT m.*,
              mc.name AS category_name,
              COALESCE((
                SELECT SUM(mb.quantity_available)::int
                FROM medicine_batches mb
                WHERE mb.medicine_id = m.id AND mb.expiry_date >= CURRENT_DATE
              ), 0) AS available_stock,
              COALESCE((
                SELECT mb.selling_price
                FROM medicine_batches mb
                WHERE mb.medicine_id = m.id AND mb.expiry_date >= CURRENT_DATE AND mb.quantity_available > 0
                ORDER BY mb.expiry_date ASC LIMIT 1
              ), (
                SELECT mb.selling_price FROM medicine_batches mb WHERE mb.medicine_id = m.id ORDER BY mb.created_at DESC LIMIT 1
              ), 0)::numeric AS selling_price,
              (
                SELECT MIN(mb.expiry_date)
                FROM medicine_batches mb
                WHERE mb.medicine_id = m.id AND mb.expiry_date >= CURRENT_DATE AND mb.quantity_available > 0
              ) AS nearest_expiry
       FROM medicines m
       LEFT JOIN medicine_categories mc ON mc.id = m.category_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY m.name ASC`,
      params
    );

    let medicines = medsRes.rows;
    if (lowStock === "true") {
      medicines = medicines.filter((m) => Number(m.available_stock) <= Number(m.reorder_level));
    }
    res.json({ success: true, medicines });
  })
);

const medicineSchema = z.object({
  category_id: z.string().uuid().optional().nullable(),
  name: z.string().min(2),
  generic_name: z.string().optional().nullable(),
  brand_name: z.string().optional().nullable(),
  strength: z.string().optional().nullable(),
  dosage_form: z.string().optional().nullable(),
  unit: z.string().default("strip"),
  description: z.string().optional().nullable(),
  reorder_level: z.coerce.number().int().min(0).default(10),
  is_active: z.boolean().optional().default(true),
});

router.post(
  "/medicines",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const b = medicineSchema.parse(req.body);
    const ins = await query(
      `INSERT INTO medicines (clinic_id, category_id, name, generic_name, brand_name, strength, dosage_form, unit, description, reorder_level, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [req.user.clinic_id, b.category_id || null, b.name, b.generic_name || null, b.brand_name || null, b.strength || null, b.dosage_form || null, b.unit, b.description || null, b.reorder_level, b.is_active]
    );
    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "medicine.created",
      entityType: "medicine",
      entityId: ins.rows[0].id,
      newValues: b,
    });
    res.status(201).json({ success: true, medicine: ins.rows[0] });
  })
);

router.patch(
  "/medicines/:id",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const b = medicineSchema.partial().parse(req.body);
    const fields = [];
    const params = [];
    for (const [k, v] of Object.entries(b)) {
      if (v !== undefined) {
        params.push(v);
        fields.push(`${k} = $${params.length}`);
      }
    }
    if (fields.length === 0) throw new AppError(400, "No fields to update");
    params.push(req.params.id, req.user.clinic_id);
    const upd = await query(
      `UPDATE medicines SET ${fields.join(", ")}, updated_at = NOW() WHERE id = $${params.length - 1} AND clinic_id = $${params.length} RETURNING *`,
      params
    );
    if (upd.rows.length === 0) throw new AppError(404, "Medicine not found");
    res.json({ success: true, medicine: upd.rows[0] });
  })
);

// Batch Inventory (FEFO order!)
router.get(
  "/batches",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const { expiringSoon, medicineId } = req.query;
    const params = [req.user.clinic_id];
    const clauses = ["mb.clinic_id = $1"];
    if (medicineId) {
      params.push(medicineId);
      clauses.push(`mb.medicine_id = $${params.length}`);
    }
    if (expiringSoon === "true") {
      clauses.push(`mb.expiry_date <= CURRENT_DATE + INTERVAL '45 days' AND mb.quantity_available > 0`);
    }

    const resBatches = await query(
      `SELECT mb.*, m.name AS medicine_name, m.strength, m.dosage_form, m.reorder_level, s.name AS supplier_name
       FROM medicine_batches mb
       JOIN medicines m ON m.id = mb.medicine_id
       LEFT JOIN suppliers s ON s.id = mb.supplier_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY mb.expiry_date ASC`,
      params
    );
    res.json({ success: true, batches: resBatches.rows });
  })
);

// Add batch stock manually (purchase/adjustment)
router.post(
  "/batches",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      medicine_id: z.string().uuid(),
      supplier_id: z.string().uuid().optional().nullable(),
      batch_number: z.string().min(1),
      manufacture_date: z.string().optional().nullable(),
      expiry_date: z.string().min(8),
      purchase_price: z.coerce.number().min(0),
      selling_price: z.coerce.number().min(0),
      quantity_received: z.coerce.number().int().min(1),
    });
    const b = schema.parse(req.body);

    const batch = await withTransaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO medicine_batches
          (clinic_id, medicine_id, supplier_id, batch_number, manufacture_date, expiry_date, purchase_price, selling_price, quantity_received, quantity_available)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING *`,
        [req.user.clinic_id, b.medicine_id, b.supplier_id || null, b.batch_number.trim(), b.manufacture_date || null, b.expiry_date, b.purchase_price, b.selling_price, b.quantity_received]
      );
      await client.query(
        `INSERT INTO stock_movements (clinic_id, medicine_id, batch_id, movement_type, quantity, direction, reference_type, reference_id, reason, performed_by)
         VALUES ($1,$2,$3,'purchase',$4,'in','batch_entry',$3,'Manual batch stock entry',$5)`,
        [req.user.clinic_id, b.medicine_id, ins.rows[0].id, b.quantity_received, req.user.id]
      );
      return ins.rows[0];
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "inventory:updated", { medicineId: b.medicine_id });
    res.status(201).json({ success: true, batch });
  })
);

// Stock movements ledger
router.get(
  "/movements",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const resMov = await query(
      `SELECT sm.*, m.name AS medicine_name, m.strength, mb.batch_number, u.full_name AS performed_by_name
       FROM stock_movements sm
       JOIN medicines m ON m.id = sm.medicine_id
       JOIN medicine_batches mb ON mb.id = sm.batch_id
       LEFT JOIN staff_users u ON u.id = sm.performed_by
       WHERE sm.clinic_id = $1
       ORDER BY sm.created_at DESC
       LIMIT 150`,
      [req.user.clinic_id]
    );
    res.json({ success: true, movements: resMov.rows });
  })
);

// Suppliers
router.get(
  "/suppliers",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const resSup = await query(
      `SELECT * FROM suppliers WHERE clinic_id = $1 ORDER BY name ASC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, suppliers: resSup.rows });
  })
);

router.post(
  "/suppliers",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      contact_person: z.string().optional().nullable(),
      phone: z.string().optional().nullable(),
      email: z.string().email().optional().or(z.literal("")),
      address: z.string().optional().nullable(),
      gst_number: z.string().optional().nullable(),
    });
    const b = schema.parse(req.body);
    const ins = await query(
      `INSERT INTO suppliers (clinic_id, name, contact_person, phone, email, address, gst_number)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.clinic_id, b.name, b.contact_person || null, b.phone || null, b.email || null, b.address || null, b.gst_number || null]
    );
    res.status(201).json({ success: true, supplier: ins.rows[0] });
  })
);

// Purchase orders
router.get(
  "/purchases",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const resPo = await query(
      `SELECT po.*, s.name AS supplier_name, u.full_name AS created_by_name,
              COALESCE(json_agg(
                json_build_object(
                  'id', poi.id,
                  'medicine_id', poi.medicine_id,
                  'medicine_name', m.name,
                  'strength', m.strength,
                  'quantity', poi.quantity,
                  'purchase_price', poi.purchase_price,
                  'received_quantity', poi.received_quantity
                )
              ) FILTER (WHERE poi.id IS NOT NULL), '[]') AS items
       FROM purchase_orders po
       JOIN suppliers s ON s.id = po.supplier_id
       LEFT JOIN staff_users u ON u.id = po.created_by
       LEFT JOIN purchase_order_items poi ON poi.purchase_order_id = po.id
       LEFT JOIN medicines m ON m.id = poi.medicine_id
       WHERE po.clinic_id = $1
       GROUP BY po.id, s.name, u.full_name
       ORDER BY po.created_at DESC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, purchaseOrders: resPo.rows });
  })
);

router.post(
  "/purchases",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      supplier_id: z.string().uuid(),
      expected_date: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
      items: z
        .array(
          z.object({
            medicine_id: z.string().uuid(),
            quantity: z.coerce.number().int().min(1),
            purchase_price: z.coerce.number().min(0),
          })
        )
        .min(1),
    });
    const b = schema.parse(req.body);
    const po = await withTransaction(async (client) => {
      const cntRes = await client.query(`SELECT COUNT(*)::int AS c FROM purchase_orders WHERE clinic_id = $1`, [req.user.clinic_id]);
      const orderNum = `PO-2026-${String((cntRes.rows[0]?.c || 0) + 1).padStart(3, "0")}`;
      const total = b.items.reduce((acc, i) => acc + i.quantity * i.purchase_price, 0);
      const poIns = await client.query(
        `INSERT INTO purchase_orders (clinic_id, supplier_id, order_number, status, expected_date, total_amount, notes, created_by)
         VALUES ($1,$2,$3,'ordered',$4,$5,$6,$7) RETURNING *`,
        [req.user.clinic_id, b.supplier_id, orderNum, b.expected_date || null, total, b.notes || null, req.user.id]
      );
      for (const item of b.items) {
        await client.query(
          `INSERT INTO purchase_order_items (purchase_order_id, medicine_id, quantity, purchase_price, received_quantity)
           VALUES ($1,$2,$3,$4,0)`,
          [poIns.rows[0].id, item.medicine_id, item.quantity, item.purchase_price]
        );
      }
      return poIns.rows[0];
    });
    res.status(201).json({ success: true, purchaseOrder: po });
  })
);

// Receive a purchase order -> creates batches & stock movements
router.post(
  "/purchases/:id/receive",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const result = await withTransaction(async (client) => {
      const poRes = await client.query(
        `SELECT * FROM purchase_orders WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
        [req.params.id, req.user.clinic_id]
      );
      if (poRes.rows.length === 0) throw new AppError(404, "Purchase order not found");
      const po = poRes.rows[0];
      if (po.status === "received") throw new AppError(400, "Purchase order already received");

      const itemsRes = await client.query(
        `SELECT * FROM purchase_order_items WHERE purchase_order_id = $1`,
        [po.id]
      );

      for (let i = 0; i < itemsRes.rows.length; i++) {
        const it = itemsRes.rows[i];
        const batchNo = `${po.order_number}-${i + 1}`;
        const expDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const sellingPrice = Math.round(Number(it.purchase_price) * 1.45 * 100) / 100;

        const bIns = await client.query(
          `INSERT INTO medicine_batches
            (clinic_id, medicine_id, supplier_id, purchase_order_item_id, batch_number, manufacture_date, expiry_date, purchase_price, selling_price, quantity_received, quantity_available)
           VALUES ($1,$2,$3,$4,$5,CURRENT_DATE,$6,$7,$8,$9,$9) RETURNING *`,
          [req.user.clinic_id, it.medicine_id, po.supplier_id, it.id, batchNo, expDate, it.purchase_price, sellingPrice, it.quantity]
        );
        await client.query(
          `UPDATE purchase_order_items SET received_quantity = quantity WHERE id = $1`,
          [it.id]
        );
        await client.query(
          `INSERT INTO stock_movements (clinic_id, medicine_id, batch_id, movement_type, quantity, direction, reference_type, reference_id, reason, performed_by)
           VALUES ($1,$2,$3,'purchase',$4,'in','purchase_order',$5,'Goods received for PO',$6)`,
          [req.user.clinic_id, it.medicine_id, bIns.rows[0].id, it.quantity, po.id, req.user.id]
        );
      }

      const upd = await client.query(
        `UPDATE purchase_orders SET status = 'received' WHERE id = $1 RETURNING *`,
        [po.id]
      );
      return upd.rows[0];
    });
    emitEvent(`clinic:${req.user.clinic_id}`, "inventory:updated", { purchaseOrderId: result.id });
    res.json({ success: true, purchaseOrder: result });
  })
);

// TRANSACTIONAL FEFO DISPENSING
// Deducts unexpired batches sorted by earliest expiry, records stock movements,
// supports partial dispensing, updates prescription status, and creates UNPAID pharmacy invoice!
const dispenseSchema = z.object({
  prescription_id: z.string().uuid(),
  notes: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        prescription_item_id: z.string().uuid(),
        quantity: z.coerce.number().int().min(0),
      })
    )
    .min(1),
});

router.post(
  "/dispense",
  authorize("admin", "pharmacist"),
  asyncHandler(async (req, res) => {
    const body = dispenseSchema.parse(req.body);

    const outcome = await withTransaction(async (client) => {
      const prRes = await client.query(
        `SELECT pr.*, p.clinic_id, p.full_name AS patient_name
         FROM prescriptions pr
         JOIN patients p ON p.id = pr.patient_id
         WHERE pr.id = $1 AND p.clinic_id = $2
         FOR UPDATE`,
        [body.prescription_id, req.user.clinic_id]
      );
      if (prRes.rows.length === 0) throw new AppError(404, "Prescription not found");
      const rx = prRes.rows[0];
      if (rx.status === "dispensed" || rx.status === "cancelled") {
        throw new AppError(400, `Prescription is already '${rx.status}'`);
      }

      const rxItemsRes = await client.query(
        `SELECT * FROM prescription_items WHERE prescription_id = $1 FOR UPDATE`,
        [rx.id]
      );
      const rxItemsById = Object.fromEntries(rxItemsRes.rows.map((r) => [r.id, r]));

      const dispensedLines = [];
      let totalAmount = 0;

      // Create dispensing header first
      const dispIns = await client.query(
        `INSERT INTO dispensings (clinic_id, prescription_id, patient_id, dispensed_by, status, total_amount, notes)
         VALUES ($1,$2,$3,$4,'completed',0,$5) RETURNING *`,
        [req.user.clinic_id, rx.id, rx.patient_id, req.user.id, body.notes || null]
      );
      const dispensing = dispIns.rows[0];

      for (const reqItem of body.items) {
        if (reqItem.quantity <= 0) continue;
        const rxItem = rxItemsById[reqItem.prescription_item_id];
        if (!rxItem) throw new AppError(400, "Invalid prescription item");

        const remaining = rxItem.quantity_prescribed - rxItem.quantity_dispensed;
        if (reqItem.quantity > remaining) {
          throw new AppError(
            400,
            `Cannot dispense ${reqItem.quantity} of ${rxItem.medicine_name}; only ${remaining} remaining.`
          );
        }
        if (!rxItem.medicine_id) {
          throw new AppError(400, `${rxItem.medicine_name} is not linked to a catalogue medicine.`);
        }

        // FEFO: lock eligible unexpired batches sorted by earliest expiry date
        const batchesRes = await client.query(
          `SELECT * FROM medicine_batches
           WHERE clinic_id = $1 AND medicine_id = $2
             AND expiry_date >= CURRENT_DATE AND quantity_available > 0
           ORDER BY expiry_date ASC
           FOR UPDATE`,
          [req.user.clinic_id, rxItem.medicine_id]
        );

        const totalAvailable = batchesRes.rows.reduce((s, b) => s + Number(b.quantity_available), 0);
        if (totalAvailable < reqItem.quantity) {
          throw new AppError(
            409,
            `Insufficient unexpired stock for ${rxItem.medicine_name}. Available: ${totalAvailable}, requested: ${reqItem.quantity}. Use partial dispensing instead.`
          );
        }

        let need = reqItem.quantity;
        for (const batch of batchesRes.rows) {
          if (need <= 0) break;
          const take = Math.min(need, Number(batch.quantity_available));
          const unitPrice = Number(batch.selling_price);
          const lineTotal = Math.round(take * unitPrice * 100) / 100;

          await client.query(
            `UPDATE medicine_batches SET quantity_available = quantity_available - $1 WHERE id = $2`,
            [take, batch.id]
          );

          await client.query(
            `INSERT INTO dispensing_items (dispensing_id, prescription_item_id, medicine_id, batch_id, quantity, unit_price, total_price)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [dispensing.id, rxItem.id, rxItem.medicine_id, batch.id, take, unitPrice, lineTotal]
          );

          await client.query(
            `INSERT INTO stock_movements (clinic_id, medicine_id, batch_id, movement_type, quantity, direction, reference_type, reference_id, reason, performed_by)
             VALUES ($1,$2,$3,'dispensing',$4,'out','dispensing',$5,$6,$7)`,
            [req.user.clinic_id, rxItem.medicine_id, batch.id, take, dispensing.id, `Dispensed for ${rx.patient_name}`, req.user.id]
          );

          dispensedLines.push({
            description: `${rxItem.medicine_name} ${rxItem.strength || ""} (Batch ${batch.batch_number})`.trim(),
            quantity: take,
            unit_price: unitPrice,
            total_price: lineTotal,
          });
          totalAmount += lineTotal;
          need -= take;
        }

        await client.query(
          `UPDATE prescription_items SET quantity_dispensed = quantity_dispensed + $1 WHERE id = $2`,
          [reqItem.quantity, rxItem.id]
        );
      }

      if (dispensedLines.length === 0) {
        throw new AppError(400, "Specify at least one medicine with quantity > 0 to dispense");
      }

      totalAmount = Math.round(totalAmount * 100) / 100;
      await client.query(`UPDATE dispensings SET total_amount = $1 WHERE id = $2`, [totalAmount, dispensing.id]);

      // Determine new prescription status (dispensed vs partially_dispensed)
      const checkItems = await client.query(
        `SELECT quantity_prescribed, quantity_dispensed FROM prescription_items WHERE prescription_id = $1`,
        [rx.id]
      );
      const allDone = checkItems.rows.every((i) => i.quantity_dispensed >= i.quantity_prescribed);
      const newStatus = allDone ? "dispensed" : "partially_dispensed";
      await client.query(`UPDATE prescriptions SET status = $1 WHERE id = $2`, [newStatus, rx.id]);

      // Create UNPAID pharmacy invoice
      const invNum = await nextInvoiceNumber(client, req.user.clinic_id, "pharmacy");
      const invIns = await client.query(
        `INSERT INTO invoices
          (clinic_id, patient_id, invoice_number, invoice_type, dispensing_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,$3,'pharmacy',$4,$5,0,0,$5,'unpaid',CURRENT_DATE,$6) RETURNING *`,
        [req.user.clinic_id, rx.patient_id, invNum, dispensing.id, totalAmount, req.user.id]
      );
      const invoice = invIns.rows[0];
      for (const line of dispensedLines) {
        await client.query(
          `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price)
           VALUES ($1,$2,$3,$4,$5)`,
          [invoice.id, line.description, line.quantity, line.unit_price, line.total_price]
        );
      }

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "pharmacy.dispensed",
        entityType: "dispensing",
        entityId: dispensing.id,
        newValues: { prescription_id: rx.id, total_amount: totalAmount, prescription_status: newStatus, invoice_id: invoice.id },
      });

      return { dispensing: { ...dispensing, total_amount: totalAmount }, invoice, prescriptionStatus: newStatus };
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "pharmacy:dispensed", outcome);
    emitEvent(`clinic:${req.user.clinic_id}`, "inventory:updated", { dispensingId: outcome.dispensing.id });

    res.status(201).json({ success: true, ...outcome });
  })
);

export default router;
