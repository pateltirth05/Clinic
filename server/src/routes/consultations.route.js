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

// List consultations (scoped to doctor unless admin)
router.get(
  "/",
  authorize("admin", "doctor", "receptionist"),
  asyncHandler(async (req, res) => {
    const params = [req.user.clinic_id];
    const clauses = ["a.clinic_id = $1"];
    if (req.user.role === "doctor") {
      params.push(req.user.id);
      clauses.push(`c.doctor_id = $${params.length}`);
    } else if (req.query.doctorId && req.query.doctorId !== "all") {
      params.push(req.query.doctorId);
      clauses.push(`c.doctor_id = $${params.length}`);
    }

    const result = await query(
      `SELECT c.*,
              p.full_name AS patient_name, p.phone AS patient_phone, p.gender AS patient_gender, p.allergies AS patient_allergies,
              u.full_name AS doctor_name, dp.specialization,
              a.starts_at, a.status AS appointment_status,
              (SELECT COUNT(*)::int FROM prescriptions pr WHERE pr.consultation_id = c.id) AS prescription_count,
              (SELECT COUNT(*)::int FROM lab_orders lo WHERE lo.consultation_id = c.id) AS lab_order_count
       FROM consultations c
       JOIN appointments a ON a.id = c.appointment_id
       JOIN patients p ON p.id = c.patient_id
       JOIN staff_users u ON u.id = c.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE ${clauses.join(" AND ")}
       ORDER BY c.created_at DESC
       LIMIT 100`,
      params
    );
    res.json({ success: true, consultations: result.rows });
  })
);

// Start or fetch consultation by appointment ID
router.post(
  "/start",
  authorize("doctor", "admin"),
  asyncHandler(async (req, res) => {
    const { appointmentId } = z.object({ appointmentId: z.string().uuid() }).parse(req.body);

    const data = await withTransaction(async (client) => {
      const apptRes = await client.query(
        `SELECT * FROM appointments WHERE id = $1 AND clinic_id = $2`,
        [appointmentId, req.user.clinic_id]
      );
      if (apptRes.rows.length === 0) throw new AppError(404, "Appointment not found");
      const appt = apptRes.rows[0];
      if (req.user.role === "doctor" && appt.doctor_id !== req.user.id) {
        throw new AppError(403, "You can only consult your own appointments");
      }

      let consultRes = await client.query(
        `SELECT * FROM consultations WHERE appointment_id = $1`,
        [appointmentId]
      );
      if (consultRes.rows.length === 0) {
        consultRes = await client.query(
          `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, status)
           VALUES ($1,$2,$3,$4,'draft') RETURNING *`,
          [appointmentId, appt.patient_id, appt.doctor_id, appt.reason || null]
        );
      }

      await client.query(`UPDATE appointments SET status = 'in_consultation', updated_at = NOW() WHERE id = $1 AND status != 'completed'`, [appointmentId]);
      await client.query(`UPDATE queue_entries SET status = 'in_consultation' WHERE appointment_id = $1 AND status != 'completed'`, [appointmentId]);

      return { consultation: consultRes.rows[0], appt };
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${data.appt.doctor_id}`], "consultation:started", {
      consultationId: data.consultation.id,
      appointmentId,
      doctorId: data.appt.doctor_id,
    });
    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${data.appt.doctor_id}`], "queue:updated", {
      doctorId: data.appt.doctor_id,
    });

    res.json({ success: true, consultation: data.consultation });
  })
);

// Get consultation detail with patient history, prescription, lab orders
router.get(
  "/:id",
  authorize("admin", "doctor"),
  asyncHandler(async (req, res) => {
    const cRes = await query(
      `SELECT c.*,
              p.full_name AS patient_name, p.phone AS patient_phone, p.email AS patient_email,
              p.date_of_birth AS patient_dob, p.gender AS patient_gender, p.blood_group AS patient_blood_group,
              p.allergies AS patient_allergies, p.medical_history AS patient_medical_history,
              u.full_name AS doctor_name, dp.specialization, dp.consultation_fee
       FROM consultations c
       JOIN appointments a ON a.id = c.appointment_id
       JOIN patients p ON p.id = c.patient_id
       JOIN staff_users u ON u.id = c.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE c.id = $1 AND a.clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    if (cRes.rows.length === 0) throw new AppError(404, "Consultation not found");
    const consultation = cRes.rows[0];
    if (req.user.role === "doctor" && consultation.doctor_id !== req.user.id) {
      throw new AppError(403, "Access denied to another doctor's consultation");
    }

    const [prevConsults, rxRes, labRes, prevLabs] = await Promise.all([
      query(
        `SELECT id, diagnosis, chief_complaint, treatment_plan, created_at, doctor_id
         FROM consultations WHERE patient_id = $1 AND id != $2 ORDER BY created_at DESC LIMIT 10`,
        [consultation.patient_id, consultation.id]
      ),
      query(
        `SELECT pr.*, COALESCE(json_agg(pi.*) FILTER (WHERE pi.id IS NOT NULL), '[]') AS items
         FROM prescriptions pr
         LEFT JOIN prescription_items pi ON pi.prescription_id = pr.id
         WHERE pr.consultation_id = $1
         GROUP BY pr.id`,
        [consultation.id]
      ),
      query(
        `SELECT lo.*, COALESCE(json_agg(loi.*) FILTER (WHERE loi.id IS NOT NULL), '[]') AS items
         FROM lab_orders lo
         LEFT JOIN lab_order_items loi ON loi.lab_order_id = lo.id
         WHERE lo.consultation_id = $1
         GROUP BY lo.id`,
        [consultation.id]
      ),
      query(
        `SELECT loi.test_name_snapshot, lr.report_summary, lr.ai_explanation, lr.extracted_values, lr.status, lr.uploaded_at
         FROM lab_orders lo
         JOIN lab_order_items loi ON loi.lab_order_id = lo.id
         JOIN lab_reports lr ON lr.lab_order_item_id = loi.id
         WHERE lo.patient_id = $1
         ORDER BY lr.uploaded_at DESC LIMIT 10`,
        [consultation.patient_id]
      ),
    ]);

    res.json({
      success: true,
      consultation,
      previousConsultations: prevConsults.rows,
      prescriptions: rxRes.rows,
      labOrders: labRes.rows,
      previousLabReports: prevLabs.rows,
    });
  })
);

const completeSchema = z.object({
  chief_complaint: z.string().optional().nullable(),
  symptoms: z.string().optional().nullable(),
  examination_notes: z.string().optional().nullable(),
  diagnosis: z.string().optional().nullable(),
  treatment_plan: z.string().optional().nullable(),
  doctor_notes: z.string().optional().nullable(),
  blood_pressure: z.string().optional().nullable(),
  temperature: z.coerce.number().optional().nullable(),
  pulse: z.coerce.number().int().optional().nullable(),
  weight: z.coerce.number().optional().nullable(),
  height: z.coerce.number().optional().nullable(),
  oxygen_saturation: z.coerce.number().optional().nullable(),
  follow_up_date: z.string().optional().nullable(),
  prescription_instructions: z.string().optional().nullable(),
  prescription_items: z
    .array(
      z.object({
        medicine_id: z.string().uuid().optional().nullable(),
        medicine_name: z.string().min(1),
        strength: z.string().optional().nullable(),
        dosage_form: z.string().optional().nullable(),
        morning: z.coerce.number().int().min(0).max(2).default(0),
        afternoon: z.coerce.number().int().min(0).max(2).default(0),
        night: z.coerce.number().int().min(0).max(2).default(0),
        duration_days: z.coerce.number().int().min(1).default(5),
        quantity_prescribed: z.coerce.number().int().min(1).optional(),
        instructions: z.string().optional().nullable(),
      })
    )
    .optional(),
  lab_test_ids: z.array(z.string().uuid()).optional(),
  lab_notes: z.string().optional().nullable(),
  create_invoice: z.boolean().optional().default(true),
});

// Complete consultation transactionally:
// 1. Update consultation
// 2. Create prescription (NO stock deduction here!)
// 3. Create lab orders if selected
// 4. Create UNPAID consultation invoice (never marked paid automatically!)
// 5. Complete appointment & queue entry
// 6. Emit Socket.IO events + notifications
router.post(
  "/:id/complete",
  authorize("doctor", "admin"),
  asyncHandler(async (req, res) => {
    const body = completeSchema.parse(req.body);

    const outcome = await withTransaction(async (client) => {
      const cRes = await client.query(
        `SELECT c.*, a.clinic_id, dp.consultation_fee, u.full_name AS doctor_name, p.full_name AS patient_name
         FROM consultations c
         JOIN appointments a ON a.id = c.appointment_id
         JOIN patients p ON p.id = c.patient_id
         JOIN staff_users u ON u.id = c.doctor_id
         LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
         WHERE c.id = $1 AND a.clinic_id = $2
         FOR UPDATE OF c`,
        [req.params.id, req.user.clinic_id]
      );
      if (cRes.rows.length === 0) throw new AppError(404, "Consultation not found");
      const consult = cRes.rows[0];
      if (req.user.role === "doctor" && consult.doctor_id !== req.user.id) {
        throw new AppError(403, "Unauthorized");
      }

      const updC = await client.query(
        `UPDATE consultations SET
          chief_complaint = $1, symptoms = $2, examination_notes = $3,
          diagnosis = $4, treatment_plan = $5, doctor_notes = $6,
          blood_pressure = $7, temperature = $8, pulse = $9, weight = $10, height = $11, oxygen_saturation = $12,
          follow_up_date = $13, status = 'completed', completed_at = NOW(), updated_at = NOW()
         WHERE id = $14 RETURNING *`,
        [
          body.chief_complaint || null,
          body.symptoms || null,
          body.examination_notes || null,
          body.diagnosis || null,
          body.treatment_plan || null,
          body.doctor_notes || null,
          body.blood_pressure || null,
          body.temperature ?? null,
          body.pulse ?? null,
          body.weight ?? null,
          body.height ?? null,
          body.oxygen_saturation ?? null,
          body.follow_up_date || null,
          consult.id,
        ]
      );

      let prescription = null;
      if (body.prescription_items && body.prescription_items.length > 0) {
        const prIns = await client.query(
          `INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, status, instructions)
           VALUES ($1,$2,$3,'pending',$4) RETURNING *`,
          [consult.id, consult.patient_id, consult.doctor_id, body.prescription_instructions || null]
        );
        prescription = prIns.rows[0];
        for (const item of body.prescription_items) {
          const dailyDose = (item.morning || 0) + (item.afternoon || 0) + (item.night || 0);
          const qty = item.quantity_prescribed || Math.max(1, (dailyDose || 1) * (item.duration_days || 1));
          await client.query(
            `INSERT INTO prescription_items
              (prescription_id, medicine_id, medicine_name, strength, dosage_form, morning, afternoon, night, duration_days, quantity_prescribed, quantity_dispensed, instructions)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11)`,
            [
              prescription.id,
              item.medicine_id || null,
              item.medicine_name,
              item.strength || null,
              item.dosage_form || null,
              item.morning || 0,
              item.afternoon || 0,
              item.night || 0,
              item.duration_days || 5,
              qty,
              item.instructions || null,
            ]
          );
        }
      }

      let labOrder = null;
      if (body.lab_test_ids && body.lab_test_ids.length > 0) {
        const loIns = await client.query(
          `INSERT INTO lab_orders (clinic_id, consultation_id, patient_id, doctor_id, status, notes)
           VALUES ($1,$2,$3,$4,'ordered',$5) RETURNING *`,
          [req.user.clinic_id, consult.id, consult.patient_id, consult.doctor_id, body.lab_notes || null]
        );
        labOrder = loIns.rows[0];
        const testsRes = await client.query(
          `SELECT id, name, price FROM lab_tests WHERE clinic_id = $1 AND id = ANY($2::uuid[])`,
          [req.user.clinic_id, body.lab_test_ids]
        );
        for (const t of testsRes.rows) {
          await client.query(
            `INSERT INTO lab_order_items (lab_order_id, lab_test_id, test_name_snapshot, price, status)
             VALUES ($1,$2,$3,$4,'ordered')`,
            [labOrder.id, t.id, t.name, t.price]
          );
        }
      }

      // Update appointment & queue status to completed
      await client.query(`UPDATE appointments SET status = 'completed', updated_at = NOW() WHERE id = $1`, [consult.appointment_id]);
      await client.query(`UPDATE queue_entries SET status = 'completed', completed_at = NOW() WHERE appointment_id = $1`, [consult.appointment_id]);

      // Create UNPAID consultation invoice if one doesn't already exist
      let invoice = null;
      if (body.create_invoice) {
        const invExists = await client.query(
          `SELECT id FROM invoices WHERE consultation_id = $1 AND invoice_type = 'consultation' LIMIT 1`,
          [consult.id]
        );
        if (invExists.rows.length === 0) {
          const fee = Number(consult.consultation_fee || 0);
          const invNum = await nextInvoiceNumber(client, req.user.clinic_id, "consultation");
          const invIns = await client.query(
            `INSERT INTO invoices
              (clinic_id, patient_id, invoice_number, invoice_type, consultation_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
             VALUES ($1,$2,$3,'consultation',$4,$5,0,0,$5,'unpaid',CURRENT_DATE,$6) RETURNING *`,
            [req.user.clinic_id, consult.patient_id, invNum, consult.id, fee, req.user.id]
          );
          invoice = invIns.rows[0];
          await client.query(
            `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price)
             VALUES ($1,$2,1,$3,$3)`,
            [invoice.id, `Consultation — ${consult.doctor_name}`, fee]
          );
        }
      }

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "consultation.completed",
        entityType: "consultation",
        entityId: consult.id,
        newValues: {
          diagnosis: body.diagnosis,
          prescription_id: prescription?.id || null,
          lab_order_id: labOrder?.id || null,
          invoice_id: invoice?.id || null,
        },
      });

      return { consultation: updC.rows[0], prescription, labOrder, invoice, patientName: consult.patient_name, doctorId: consult.doctor_id, patientId: consult.patient_id };
    });

    const clinicId = req.user.clinic_id;
    emitEvent([`ops:${clinicId}`, `doctor:${outcome.doctorId}`], "consultation:completed", {
      consultationId: outcome.consultation.id,
      doctorId: outcome.doctorId,
    });
    emitEvent([`ops:${clinicId}`, `doctor:${outcome.doctorId}`], "queue:updated", {
      doctorId: outcome.doctorId,
    });

    if (outcome.prescription) {
      emitEvent([`role:${clinicId}:pharmacist`, `role:${clinicId}:admin`], "prescription:created", {
        prescriptionId: outcome.prescription.id,
        patientName: outcome.patientName,
      });
      await createNotification({
        clinicId,
        patientId: outcome.patientId,
        title: "New prescription received",
        message: `Prescription for ${outcome.patientName} is ready for stock check & dispensing.`,
        notificationType: "prescription",
        referenceType: "prescription",
        referenceId: outcome.prescription.id,
        emitRoles: ["pharmacist", "admin"],
      });
    }

    if (outcome.labOrder) {
      emitEvent([`role:${clinicId}:lab_technician`, `role:${clinicId}:admin`], "lab:order-created", {
        labOrderId: outcome.labOrder.id,
        patientName: outcome.patientName,
      });
      await createNotification({
        clinicId,
        patientId: outcome.patientId,
        title: "New lab order received",
        message: `Lab tests ordered for ${outcome.patientName} awaiting sample collection.`,
        notificationType: "lab_order",
        referenceType: "lab_order",
        referenceId: outcome.labOrder.id,
        emitRoles: ["lab_technician", "admin"],
      });
    }

    res.json({
      success: true,
      consultation: outcome.consultation,
      prescription: outcome.prescription,
      labOrder: outcome.labOrder,
      invoice: outcome.invoice,
    });
  })
);

export default router;
