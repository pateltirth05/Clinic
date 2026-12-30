import { Router } from "express";
import { z } from "zod";
import { query } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { logAudit } from "../utils/audit.js";

const router = Router();
router.use(authenticate);

const patientSchema = z.object({
  full_name: z.string().min(2, "Patient name is required"),
  phone: z.string().min(8, "Valid phone number is required"),
  email: z.string().email().optional().or(z.literal("")),
  date_of_birth: z.string().optional().or(z.literal("")),
  gender: z.string().optional(),
  blood_group: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  emergency_contact_name: z.string().optional(),
  emergency_contact_phone: z.string().optional(),
  allergies: z.string().optional(),
  medical_history: z.string().optional(),
  notes: z.string().optional(),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { search, limit = 100 } = req.query;
    const params = [req.user.clinic_id];
    let where = "p.clinic_id = $1";

    if (search) {
      params.push(`%${search.trim()}%`);
      where += ` AND (p.full_name ILIKE $${params.length} OR p.phone ILIKE $${params.length} OR COALESCE(p.email,'') ILIKE $${params.length})`;
    }

    params.push(Math.min(Number(limit) || 100, 200));
    const result = await query(
      `SELECT p.*,
              (SELECT COUNT(*)::int FROM appointments a WHERE a.patient_id = p.id) AS visit_count,
              (SELECT MAX(a.starts_at) FROM appointments a WHERE a.patient_id = p.id) AS last_visit_at
       FROM patients p
       WHERE ${where}
       ORDER BY p.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    res.json({ success: true, patients: result.rows });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const patRes = await query(
      `SELECT * FROM patients WHERE id = $1 AND clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    if (patRes.rows.length === 0) throw new AppError(404, "Patient not found");

    const [appts, consults, rxs, labs, invs] = await Promise.all([
      query(
        `SELECT a.*, u.full_name AS doctor_name, dp.specialization
         FROM appointments a
         JOIN staff_users u ON u.id = a.doctor_id
         LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
         WHERE a.patient_id = $1 ORDER BY a.starts_at DESC LIMIT 30`,
        [req.params.id]
      ),
      query(
        `SELECT c.*, u.full_name AS doctor_name
         FROM consultations c
         JOIN staff_users u ON u.id = c.doctor_id
         WHERE c.patient_id = $1 ORDER BY c.created_at DESC LIMIT 20`,
        [req.params.id]
      ),
      query(
        `SELECT p.*, u.full_name AS doctor_name,
                COALESCE(json_agg(pi.*) FILTER (WHERE pi.id IS NOT NULL), '[]') AS items
         FROM prescriptions p
         JOIN staff_users u ON u.id = p.doctor_id
         LEFT JOIN prescription_items pi ON pi.prescription_id = p.id
         WHERE p.patient_id = $1
         GROUP BY p.id, u.full_name
         ORDER BY p.created_at DESC LIMIT 20`,
        [req.params.id]
      ),
      query(
        `SELECT lo.*, u.full_name AS doctor_name,
                COALESCE(json_agg(
                  json_build_object(
                    'id', loi.id,
                    'test_name', loi.test_name_snapshot,
                    'status', loi.status,
                    'price', loi.price,
                    'report_summary', lr.report_summary,
                    'ai_explanation', lr.ai_explanation,
                    'extracted_values', lr.extracted_values,
                    'report_status', lr.status
                  )
                ) FILTER (WHERE loi.id IS NOT NULL), '[]') AS items
         FROM lab_orders lo
         JOIN staff_users u ON u.id = lo.doctor_id
         LEFT JOIN lab_order_items loi ON loi.lab_order_id = lo.id
         LEFT JOIN lab_reports lr ON lr.lab_order_item_id = loi.id
         WHERE lo.patient_id = $1
         GROUP BY lo.id, u.full_name
         ORDER BY lo.ordered_at DESC LIMIT 20`,
        [req.params.id]
      ),
      query(
        `SELECT i.*, COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.invoice_id = i.id AND pm.status='completed'),0)::numeric AS paid_amount
         FROM invoices i WHERE i.patient_id = $1 ORDER BY i.issued_at DESC LIMIT 20`,
        [req.params.id]
      ),
    ]);

    res.json({
      success: true,
      patient: patRes.rows[0],
      appointments: appts.rows,
      consultations: consults.rows,
      prescriptions: rxs.rows,
      labOrders: labs.rows,
      invoices: invs.rows,
    });
  })
);

router.post(
  "/",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const body = patientSchema.parse(req.body);
    // Check duplicate mobile number
    const dup = await query(
      `SELECT id, full_name, phone FROM patients WHERE clinic_id = $1 AND phone = $2 LIMIT 1`,
      [req.user.clinic_id, body.phone.trim()]
    );
    if (dup.rows.length > 0) {
      throw new AppError(
        409,
        `A patient with phone ${body.phone.trim()} already exists (${dup.rows[0].full_name}).`,
        "DUPLICATE_PATIENT",
        { existingPatient: dup.rows[0] }
      );
    }

    const ins = await query(
      `INSERT INTO patients
        (clinic_id, full_name, phone, email, date_of_birth, gender, blood_group, address, city,
         emergency_contact_name, emergency_contact_phone, allergies, medical_history, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        req.user.clinic_id,
        body.full_name.trim(),
        body.phone.trim(),
        body.email || null,
        body.date_of_birth || null,
        body.gender || null,
        body.blood_group || null,
        body.address || null,
        body.city || null,
        body.emergency_contact_name || null,
        body.emergency_contact_phone || null,
        body.allergies || null,
        body.medical_history || null,
        body.notes || null,
      ]
    );

    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "patient.created",
      entityType: "patient",
      entityId: ins.rows[0].id,
      newValues: { full_name: body.full_name, phone: body.phone },
    });

    res.status(201).json({ success: true, patient: ins.rows[0] });
  })
);

router.patch(
  "/:id",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const body = patientSchema.partial().parse(req.body);
    const fields = [];
    const params = [];
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined) {
        params.push(v === "" ? null : v);
        fields.push(`${k} = $${params.length}`);
      }
    }
    if (fields.length === 0) throw new AppError(400, "No fields to update");
    params.push(req.params.id, req.user.clinic_id);
    const upd = await query(
      `UPDATE patients SET ${fields.join(", ")}, updated_at = NOW()
       WHERE id = $${params.length - 1} AND clinic_id = $${params.length}
       RETURNING *`,
      params
    );
    if (upd.rows.length === 0) throw new AppError(404, "Patient not found");
    res.json({ success: true, patient: upd.rows[0] });
  })
);

export default router;
