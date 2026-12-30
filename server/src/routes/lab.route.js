import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { nextInvoiceNumber } from "../utils/helpers.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";
import { createNotification } from "../utils/notify.js";

const router = Router();
router.use(authenticate);

// Lab test catalogue
router.get(
  "/tests",
  asyncHandler(async (req, res) => {
    const resTests = await query(
      `SELECT * FROM lab_tests WHERE clinic_id = $1 ORDER BY category ASC, name ASC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, tests: resTests.rows });
  })
);

router.post(
  "/tests",
  authorize("admin", "lab_technician"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      category: z.string().optional().nullable(),
      description: z.string().optional().nullable(),
      price: z.coerce.number().min(0),
      sample_type: z.string().optional().nullable(),
      preparation_instructions: z.string().optional().nullable(),
    });
    const b = schema.parse(req.body);
    const ins = await query(
      `INSERT INTO lab_tests (clinic_id, name, category, description, price, sample_type, preparation_instructions, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING *`,
      [req.user.clinic_id, b.name, b.category || null, b.description || null, b.price, b.sample_type || null, b.preparation_instructions || null]
    );
    res.status(201).json({ success: true, test: ins.rows[0] });
  })
);

// Lab orders list
router.get(
  "/orders",
  authorize("admin", "doctor", "lab_technician", "receptionist"),
  asyncHandler(async (req, res) => {
    const params = [req.user.clinic_id];
    const clauses = ["lo.clinic_id = $1"];
    if (req.user.role === "doctor") {
      params.push(req.user.id);
      clauses.push(`lo.doctor_id = $${params.length}`);
    }
    if (req.query.status && req.query.status !== "all") {
      params.push(req.query.status);
      clauses.push(`lo.status = $${params.length}`);
    }

    const resOrders = await query(
      `SELECT lo.*,
              p.full_name AS patient_name, p.phone AS patient_phone,
              u.full_name AS doctor_name, dp.specialization,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', loi.id,
                    'lab_test_id', loi.lab_test_id,
                    'test_name', loi.test_name_snapshot,
                    'price', loi.price,
                    'status', loi.status,
                    'sample_code', ls.sample_code,
                    'sample_type', ls.sample_type,
                    'sample_status', ls.status,
                    'collected_at', ls.collected_at,
                    'report_id', lr.id,
                    'report_summary', lr.report_summary,
                    'ai_explanation', lr.ai_explanation,
                    'ai_generated', lr.ai_generated,
                    'extracted_values', lr.extracted_values,
                    'report_status', lr.status,
                    'file_url', lr.file_url
                  )
                ) FILTER (WHERE loi.id IS NOT NULL),
                '[]'
              ) AS items
       FROM lab_orders lo
       JOIN patients p ON p.id = lo.patient_id
       JOIN staff_users u ON u.id = lo.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       LEFT JOIN lab_order_items loi ON loi.lab_order_id = lo.id
       LEFT JOIN lab_samples ls ON ls.lab_order_item_id = loi.id
       LEFT JOIN lab_reports lr ON lr.lab_order_item_id = loi.id
       WHERE ${clauses.join(" AND ")}
       GROUP BY lo.id, p.full_name, p.phone, u.full_name, dp.specialization
       ORDER BY lo.ordered_at DESC
       LIMIT 100`,
      params
    );

    res.json({ success: true, orders: resOrders.rows });
  })
);

// Collect sample for lab order
router.post(
  "/orders/:id/collect-sample",
  authorize("admin", "lab_technician"),
  asyncHandler(async (req, res) => {
    const result = await withTransaction(async (client) => {
      const loRes = await client.query(
        `SELECT * FROM lab_orders WHERE id = $1 AND clinic_id = $2 FOR UPDATE`,
        [req.params.id, req.user.clinic_id]
      );
      if (loRes.rows.length === 0) throw new AppError(404, "Lab order not found");
      const items = await client.query(
        `SELECT loi.*, lt.sample_type FROM lab_order_items loi JOIN lab_tests lt ON lt.id = loi.lab_test_id WHERE loi.lab_order_id = $1`,
        [req.params.id]
      );

      for (const it of items.rows) {
        const existingSample = await client.query(
          `SELECT id FROM lab_samples WHERE lab_order_item_id = $1`,
          [it.id]
        );
        if (existingSample.rows.length === 0) {
          const code = `SMP-${new Date().getFullYear()}-${it.id.slice(0, 6).toUpperCase()}`;
          await client.query(
            `INSERT INTO lab_samples (lab_order_item_id, sample_code, sample_type, collected_by, collected_at, status)
             VALUES ($1,$2,$3,$4,NOW(),'collected')`,
            [it.id, code, it.sample_type || "Standard", req.user.id]
          );
        }
        await client.query(`UPDATE lab_order_items SET status = 'sample_collected' WHERE id = $1`, [it.id]);
      }

      const upd = await client.query(
        `UPDATE lab_orders SET status = 'sample_collected' WHERE id = $1 RETURNING *`,
        [req.params.id]
      );
      return upd.rows[0];
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${result.doctor_id}`, `role:${req.user.clinic_id}:lab_technician`], "lab:sample-collected", {
      labOrderId: result.id,
    });
    res.json({ success: true, order: result });
  })
);

function generateSafeLabExplanation(extractedValues = [], summary = "") {
  if (!Array.isArray(extractedValues) || extractedValues.length === 0) {
    return summary
      ? `Summary note: ${summary}. Please review the complete report with your doctor. This assistant provides educational explanations only and is not a medical diagnosis.`
      : "Report uploaded. Please consult your doctor for a detailed interpretation. This assistant is informational only and not a diagnosis.";
  }
  const flagged = extractedValues.filter((v) => v.flag && v.flag !== "normal");
  if (flagged.length === 0) {
    return "All extracted values fall within the supplied reference ranges. Please confirm the full report with your doctor during follow-up. (AI-assisted summary, not a diagnosis.)";
  }
  const parts = flagged.map(
    (v) => `${v.test} is ${v.value}${v.unit ? " " + v.unit : ""} (${v.flag.toUpperCase()} vs supplied range ${v.range || "not provided"})`
  );
  return `The following parameters are outside their supplied reference ranges: ${parts.join("; ")}. Please discuss these findings with your doctor for proper clinical evaluation. (AI-assisted explanation only — not a medical diagnosis.)`;
}

// Save/upload lab report for a lab order item (also marks order completed & generates unpaid lab invoice if all items done)
router.post(
  "/order-items/:itemId/report",
  authorize("admin", "lab_technician"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      report_summary: z.string().min(2),
      file_url: z.string().optional().nullable(),
      extracted_values: z
        .array(
          z.object({
            test: z.string(),
            value: z.union([z.string(), z.number()]),
            unit: z.string().optional(),
            range: z.string().optional(),
            flag: z.enum(["normal", "high", "low"]).optional().default("normal"),
          })
        )
        .optional()
        .default([]),
      generate_ai_explanation: z.boolean().optional().default(true),
    });
    const b = schema.parse(req.body);

    const aiExplanation = b.generate_ai_explanation
      ? generateSafeLabExplanation(b.extracted_values, b.report_summary)
      : null;

    const outcome = await withTransaction(async (client) => {
      const itemRes = await client.query(
        `SELECT loi.*, lo.clinic_id, lo.patient_id, lo.doctor_id, p.full_name AS patient_name
         FROM lab_order_items loi
         JOIN lab_orders lo ON lo.id = loi.lab_order_id
         JOIN patients p ON p.id = lo.patient_id
         WHERE loi.id = $1 AND lo.clinic_id = $2`,
        [req.params.itemId, req.user.clinic_id]
      );
      if (itemRes.rows.length === 0) throw new AppError(404, "Lab order item not found");
      const item = itemRes.rows[0];

      const repIns = await client.query(
        `INSERT INTO lab_reports
          (lab_order_item_id, uploaded_by, file_url, extracted_values, report_summary, ai_explanation, ai_generated, status, uploaded_at)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,'pending_review',NOW())
         ON CONFLICT (lab_order_item_id) DO UPDATE SET
           uploaded_by = EXCLUDED.uploaded_by,
           file_url = EXCLUDED.file_url,
           extracted_values = EXCLUDED.extracted_values,
           report_summary = EXCLUDED.report_summary,
           ai_explanation = EXCLUDED.ai_explanation,
           ai_generated = EXCLUDED.ai_generated,
           status = 'pending_review',
           uploaded_at = NOW()
         RETURNING *`,
        [item.id, req.user.id, b.file_url || null, JSON.stringify(b.extracted_values), b.report_summary, aiExplanation, Boolean(b.generate_ai_explanation)]
      );

      await client.query(`UPDATE lab_order_items SET status = 'completed' WHERE id = $1`, [item.id]);

      const remaining = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM lab_order_items WHERE lab_order_id = $1 AND status != 'completed'`,
        [item.lab_order_id]
      );

      let invoice = null;
      if ((remaining.rows[0]?.cnt || 0) === 0) {
        await client.query(
          `UPDATE lab_orders SET status = 'completed', completed_at = NOW() WHERE id = $1`,
          [item.lab_order_id]
        );
        // Generate UNPAID lab invoice if not yet created
        const invExists = await client.query(
          `SELECT id FROM invoices WHERE lab_order_id = $1 AND invoice_type = 'lab' LIMIT 1`,
          [item.lab_order_id]
        );
        if (invExists.rows.length === 0) {
          const allItems = await client.query(
            `SELECT test_name_snapshot, price FROM lab_order_items WHERE lab_order_id = $1`,
            [item.lab_order_id]
          );
          const total = allItems.rows.reduce((s, r) => s + Number(r.price), 0);
          const invNum = await nextInvoiceNumber(client, req.user.clinic_id, "lab");
          const invIns = await client.query(
            `INSERT INTO invoices
              (clinic_id, patient_id, invoice_number, invoice_type, lab_order_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
             VALUES ($1,$2,$3,'lab',$4,$5,0,0,$5,'unpaid',CURRENT_DATE,$6) RETURNING *`,
            [req.user.clinic_id, item.patient_id, invNum, item.lab_order_id, total, req.user.id]
          );
          invoice = invIns.rows[0];
          for (const li of allItems.rows) {
            await client.query(
              `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,$2,1,$3,$3)`,
              [invoice.id, li.test_name_snapshot, li.price]
            );
          }
        }
      } else {
        await client.query(`UPDATE lab_orders SET status = 'processing' WHERE id = $1`, [item.lab_order_id]);
      }

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "lab.report_uploaded",
        entityType: "lab_report",
        entityId: repIns.rows[0].id,
      });

      return { report: repIns.rows[0], item, invoice };
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${outcome.item.doctor_id}`], "lab:report-ready", {
      labOrderId: outcome.item.lab_order_id,
      reportId: outcome.report.id,
    });

    await createNotification({
      clinicId: req.user.clinic_id,
      recipientId: outcome.item.doctor_id,
      patientId: outcome.item.patient_id,
      title: "Lab report ready for review",
      message: `${outcome.item.test_name_snapshot} report for ${outcome.item.patient_name} is ready.`,
      notificationType: "lab_report",
      referenceType: "lab_order",
      referenceId: outcome.item.lab_order_id,
    });

    res.status(201).json({ success: true, report: outcome.report, invoice: outcome.invoice });
  })
);

router.post(
  "/reports/:reportId/review",
  authorize("admin", "doctor"),
  asyncHandler(async (req, res) => {
    const upd = await query(
      `UPDATE lab_reports SET status = 'reviewed', reviewed_by = $1, reviewed_at = NOW() WHERE id = $2 RETURNING *`,
      [req.user.id, req.params.reportId]
    );
    if (upd.rows.length === 0) throw new AppError(404, "Lab report not found");
    res.json({ success: true, report: upd.rows[0] });
  })
);

export default router;
