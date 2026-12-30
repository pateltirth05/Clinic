import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";

const router = Router();
router.use(authenticate);

// List invoices with paid/balance computed & separate revenue types
router.get(
  "/invoices",
  authorize("admin", "accountant", "receptionist", "pharmacist", "lab_technician"),
  asyncHandler(async (req, res) => {
    const { type, status, search } = req.query;
    const params = [req.user.clinic_id];
    const clauses = ["i.clinic_id = $1"];

    if (type && type !== "all") {
      params.push(type);
      clauses.push(`i.invoice_type = $${params.length}`);
    }
    if (status && status !== "all") {
      params.push(status);
      clauses.push(`i.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      clauses.push(`(i.invoice_number ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.phone ILIKE $${params.length})`);
    }

    const resInv = await query(
      `SELECT i.*,
              p.full_name AS patient_name, p.phone AS patient_phone,
              COALESCE((
                SELECT SUM(pm.amount) FROM payments pm
                WHERE pm.invoice_id = i.id AND pm.status = 'completed'
              ), 0)::numeric AS paid_amount,
              COALESCE((
                SELECT SUM(rf.amount) FROM refunds rf
                JOIN payments pm ON pm.id = rf.payment_id
                WHERE pm.invoice_id = i.id AND rf.status = 'completed'
              ), 0)::numeric AS refunded_amount,
              COALESCE((
                SELECT json_agg(ii.*) FROM invoice_items ii WHERE ii.invoice_id = i.id
              ), '[]') AS items,
              COALESCE((
                SELECT json_agg(pm.* ORDER BY pm.paid_at DESC) FROM payments pm WHERE pm.invoice_id = i.id
              ), '[]') AS payments
       FROM invoices i
       JOIN patients p ON p.id = i.patient_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY i.issued_at DESC
       LIMIT 200`,
      params
    );

    const invoices = resInv.rows.map((inv) => {
      const total = Number(inv.total_amount);
      const paid = Number(inv.paid_amount);
      const refunded = Number(inv.refunded_amount);
      const netPaid = Math.max(0, paid - refunded);
      return {
        ...inv,
        total_amount: total,
        paid_amount: netPaid,
        balance: Math.max(0, Math.round((total - netPaid) * 100) / 100),
      };
    });

    res.json({ success: true, invoices });
  })
);

// Record a payment (supports partial payments; prevents overpayment beyond balance)
const paymentSchema = z.object({
  invoice_id: z.string().uuid(),
  amount: z.coerce.number().positive("Payment amount must be greater than zero"),
  payment_method: z.enum(["cash", "upi", "card", "bank_transfer", "other"]),
  transaction_reference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.post(
  "/payments",
  authorize("admin", "accountant", "receptionist", "pharmacist", "lab_technician"),
  asyncHandler(async (req, res) => {
    const b = paymentSchema.parse(req.body);

    const outcome = await withTransaction(async (client) => {
      const invRes = await client.query(
        `SELECT * FROM invoices WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
        [b.invoice_id, req.user.clinic_id]
      );
      if (invRes.rows.length === 0) throw new AppError(404, "Invoice not found");
      const inv = invRes.rows[0];
      if (inv.status === "cancelled") throw new AppError(400, "Cannot record payment on a cancelled invoice");

      const paidRes = await client.query(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS paid FROM payments WHERE invoice_id = $1 AND status = 'completed'`,
        [inv.id]
      );
      const refundRes = await client.query(
        `SELECT COALESCE(SUM(rf.amount), 0)::numeric AS refunded
         FROM refunds rf JOIN payments pm ON pm.id = rf.payment_id
         WHERE pm.invoice_id = $1 AND rf.status = 'completed'`,
        [inv.id]
      );
      const currentPaid = Number(paidRes.rows[0].paid) - Number(refundRes.rows[0].refunded);
      const balance = Math.round((Number(inv.total_amount) - currentPaid) * 100) / 100;

      if (b.amount > balance + 0.01) {
        throw new AppError(400, `Payment amount (${b.amount}) exceeds remaining balance (${balance}).`);
      }

      const payIns = await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, transaction_reference, status, received_by, notes)
         VALUES ($1,$2,$3,$4,'completed',$5,$6) RETURNING *`,
        [inv.id, b.amount, b.payment_method, b.transaction_reference || null, req.user.id, b.notes || null]
      );

      const newPaid = Math.round((currentPaid + b.amount) * 100) / 100;
      const newStatus = newPaid >= Number(inv.total_amount) - 0.01 ? "paid" : "partially_paid";

      await client.query(`UPDATE invoices SET status = $1 WHERE id = $2`, [newStatus, inv.id]);

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "payment.recorded",
        entityType: "payment",
        entityId: payIns.rows[0].id,
        newValues: { invoice_id: inv.id, amount: b.amount, method: b.payment_method, invoice_status: newStatus },
      });

      return { payment: payIns.rows[0], invoiceId: inv.id, invoiceStatus: newStatus, balance: Math.max(0, Number(inv.total_amount) - newPaid) };
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "payment:recorded", outcome);
    res.status(201).json({ success: true, ...outcome });
  })
);

// Refund a payment
router.post(
  "/refunds",
  authorize("admin", "accountant"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      payment_id: z.string().uuid(),
      amount: z.coerce.number().positive(),
      reason: z.string().min(3),
    });
    const b = schema.parse(req.body);

    const result = await withTransaction(async (client) => {
      const pmRes = await client.query(
        `SELECT pm.*, i.clinic_id, i.total_amount FROM payments pm JOIN invoices i ON i.id = pm.invoice_id WHERE pm.id = $1 AND i.clinic_id = $2 FOR UPDATE`,
        [b.payment_id, req.user.clinic_id]
      );
      if (pmRes.rows.length === 0) throw new AppError(404, "Payment not found");
      const pm = pmRes.rows[0];
      if (b.amount > Number(pm.amount)) {
        throw new AppError(400, "Refund cannot exceed original payment amount");
      }

      const rfIns = await client.query(
        `INSERT INTO refunds (payment_id, amount, reason, refunded_by, status) VALUES ($1,$2,$3,$4,'completed') RETURNING *`,
        [pm.id, b.amount, b.reason, req.user.id]
      );

      await client.query(`UPDATE invoices SET status = 'refunded' WHERE id = $1`, [pm.invoice_id]);
      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "payment.refunded",
        entityType: "refund",
        entityId: rfIns.rows[0].id,
        newValues: { amount: b.amount, reason: b.reason },
      });
      return rfIns.rows[0];
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "payment:recorded", { refund: result });
    res.status(201).json({ success: true, refund: result });
  })
);

// Expenses CRUD
router.get(
  "/expenses",
  authorize("admin", "accountant"),
  asyncHandler(async (req, res) => {
    const resExp = await query(
      `SELECT e.*, u.full_name AS recorded_by_name
       FROM expenses e
       LEFT JOIN staff_users u ON u.id = e.recorded_by
       WHERE e.clinic_id = $1
       ORDER BY e.expense_date DESC, e.created_at DESC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, expenses: resExp.rows });
  })
);

router.post(
  "/expenses",
  authorize("admin", "accountant"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      category: z.string().min(2),
      description: z.string().min(2),
      amount: z.coerce.number().positive(),
      expense_date: z.string().optional(),
      payment_method: z.string().optional(),
    });
    const b = schema.parse(req.body);
    const ins = await query(
      `INSERT INTO expenses (clinic_id, category, description, amount, expense_date, payment_method, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.user.clinic_id, b.category, b.description, b.amount, b.expense_date || new Date().toISOString().slice(0, 10), b.payment_method || "bank_transfer", req.user.id]
    );
    res.status(201).json({ success: true, expense: ins.rows[0] });
  })
);

// Separated revenue summary
router.get(
  "/summary",
  authorize("admin", "accountant"),
  asyncHandler(async (req, res) => {
    const clinicId = req.user.clinic_id;
    const [byType, expRes, rfRes] = await Promise.all([
      query(
        `SELECT i.invoice_type,
                COALESCE(SUM(i.total_amount), 0)::numeric AS billed,
                COALESCE(SUM(
                  (SELECT COALESCE(SUM(pm.amount), 0) FROM payments pm WHERE pm.invoice_id = i.id AND pm.status = 'completed')
                ), 0)::numeric AS collected,
                COUNT(*)::int AS invoice_count
         FROM invoices i
         WHERE i.clinic_id = $1 AND i.status != 'cancelled'
         GROUP BY i.invoice_type`,
        [clinicId]
      ),
      query(`SELECT COALESCE(SUM(amount), 0)::numeric AS total_expenses FROM expenses WHERE clinic_id = $1`, [clinicId]),
      query(
        `SELECT COALESCE(SUM(rf.amount), 0)::numeric AS total_refunds
         FROM refunds rf JOIN payments pm ON pm.id = rf.payment_id JOIN invoices i ON i.id = pm.invoice_id
         WHERE i.clinic_id = $1 AND rf.status = 'completed'`,
        [clinicId]
      ),
    ]);

    const map = { consultation: { billed: 0, collected: 0, count: 0 }, pharmacy: { billed: 0, collected: 0, count: 0 }, lab: { billed: 0, collected: 0, count: 0 } };
    for (const r of byType.rows) {
      map[r.invoice_type] = { billed: Number(r.billed), collected: Number(r.collected), count: r.invoice_count };
    }
    const totalBilled = map.consultation.billed + map.pharmacy.billed + map.lab.billed;
    const totalCollected = map.consultation.collected + map.pharmacy.collected + map.lab.collected;
    const totalExpenses = Number(expRes.rows[0]?.total_expenses || 0);
    const totalRefunds = Number(rfRes.rows[0]?.total_refunds || 0);

    res.json({
      success: true,
      summary: {
        consultation: map.consultation,
        pharmacy: map.pharmacy,
        lab: map.lab,
        totalBilled,
        totalCollected,
        totalOutstanding: Math.max(0, totalBilled - totalCollected),
        totalExpenses,
        totalRefunds,
        netRevenue: totalCollected - totalRefunds - totalExpenses,
      },
    });
  })
);

export default router;
