import { Router } from "express";
import { query } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";

const router = Router();
router.use(authenticate);

// List prescriptions (doctors see only theirs; pharmacist/admin/reception see clinic prescriptions)
router.get(
  "/",
  authorize("admin", "doctor", "pharmacist", "receptionist"),
  asyncHandler(async (req, res) => {
    const params = [req.user.clinic_id];
    const clauses = ["p.clinic_id = $1"];

    if (req.user.role === "doctor") {
      params.push(req.user.id);
      clauses.push(`pr.doctor_id = $${params.length}`);
    }
    if (req.query.status && req.query.status !== "all") {
      params.push(req.query.status);
      clauses.push(`pr.status = $${params.length}`);
    }

    const result = await query(
      `SELECT pr.*,
              p.full_name AS patient_name, p.phone AS patient_phone, p.allergies AS patient_allergies,
              u.full_name AS doctor_name, dp.specialization,
              c.diagnosis, c.follow_up_date, c.treatment_plan,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', pi.id,
                    'medicine_id', pi.medicine_id,
                    'medicine_name', pi.medicine_name,
                    'strength', pi.strength,
                    'dosage_form', pi.dosage_form,
                    'morning', pi.morning,
                    'afternoon', pi.afternoon,
                    'night', pi.night,
                    'duration_days', pi.duration_days,
                    'quantity_prescribed', pi.quantity_prescribed,
                    'quantity_dispensed', pi.quantity_dispensed,
                    'instructions', pi.instructions,
                    'available_stock', COALESCE((
                      SELECT SUM(mb.quantity_available)::int
                      FROM medicine_batches mb
                      WHERE mb.medicine_id = pi.medicine_id AND mb.expiry_date >= CURRENT_DATE
                    ), 0)
                  )
                ) FILTER (WHERE pi.id IS NOT NULL),
                '[]'
              ) AS items
       FROM prescriptions pr
       JOIN patients p ON p.id = pr.patient_id
       JOIN staff_users u ON u.id = pr.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       LEFT JOIN consultations c ON c.id = pr.consultation_id
       LEFT JOIN prescription_items pi ON pi.prescription_id = pr.id
       WHERE ${clauses.join(" AND ")}
       GROUP BY pr.id, p.full_name, p.phone, p.allergies, u.full_name, dp.specialization, c.diagnosis, c.follow_up_date, c.treatment_plan
       ORDER BY pr.created_at DESC
       LIMIT 150`,
      params
    );

    res.json({ success: true, prescriptions: result.rows });
  })
);

router.get(
  "/:id",
  authorize("admin", "doctor", "pharmacist"),
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT pr.*, p.full_name AS patient_name, p.phone AS patient_phone, u.full_name AS doctor_name, c.diagnosis
       FROM prescriptions pr
       JOIN patients p ON p.id = pr.patient_id
       JOIN staff_users u ON u.id = pr.doctor_id
       LEFT JOIN consultations c ON c.id = pr.consultation_id
       WHERE pr.id = $1 AND p.clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    if (result.rows.length === 0) throw new AppError(404, "Prescription not found");
    if (req.user.role === "doctor" && result.rows[0].doctor_id !== req.user.id) {
      throw new AppError(403, "Unauthorized");
    }

    const items = await query(
      `SELECT pi.*,
              COALESCE((SELECT SUM(mb.quantity_available)::int FROM medicine_batches mb WHERE mb.medicine_id = pi.medicine_id AND mb.expiry_date >= CURRENT_DATE), 0) AS available_stock
       FROM prescription_items pi WHERE pi.prescription_id = $1`,
      [req.params.id]
    );
    res.json({ success: true, prescription: { ...result.rows[0], items: items.rows } });
  })
);

export default router;
