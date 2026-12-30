import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { createTrackingToken, formatTokenLabel, todayISO } from "../utils/helpers.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";
import { createNotification } from "../utils/notify.js";

const router = Router();
router.use(authenticate);

// List appointments with doctor scoping!
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { doctorId, date, from, to, status, search } = req.query;
    const params = [req.user.clinic_id];
    const clauses = ["a.clinic_id = $1"];

    // STRICT ROLE SCOPING: Doctors can ONLY see their own appointments
    if (req.user.role === "doctor") {
      params.push(req.user.id);
      clauses.push(`a.doctor_id = $${params.length}`);
    } else if (doctorId && doctorId !== "all") {
      params.push(doctorId);
      clauses.push(`a.doctor_id = $${params.length}`);
    }

    if (date) {
      params.push(`${date}T00:00:00+05:30`);
      const sIdx = params.length;
      params.push(`${date}T23:59:59+05:30`);
      const eIdx = params.length;
      clauses.push(`a.starts_at >= $${sIdx}::timestamptz AND a.starts_at <= $${eIdx}::timestamptz`);
    } else if (from || to) {
      if (from) {
        params.push(`${from}T00:00:00+05:30`);
        clauses.push(`a.starts_at >= $${params.length}::timestamptz`);
      }
      if (to) {
        params.push(`${to}T23:59:59+05:30`);
        clauses.push(`a.starts_at <= $${params.length}::timestamptz`);
      }
    }

    if (status && status !== "all") {
      params.push(status);
      clauses.push(`a.status = $${params.length}`);
    }

    if (search) {
      params.push(`%${search.trim()}%`);
      clauses.push(`(p.full_name ILIKE $${params.length} OR p.phone ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`);
    }

    const resAppts = await query(
      `SELECT a.*,
              p.full_name AS patient_name, p.phone AS patient_phone, p.gender AS patient_gender,
              p.date_of_birth AS patient_dob, p.allergies AS patient_allergies,
              u.full_name AS doctor_name, u.email AS doctor_email,
              dp.specialization, dp.consultation_fee,
              q.token_number, q.status AS queue_status, q.priority AS queue_priority,
              c.id AS consultation_id, c.status AS consultation_status
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN staff_users u ON u.id = a.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       LEFT JOIN queue_entries q ON q.appointment_id = a.id
       LEFT JOIN consultations c ON c.appointment_id = a.id
       WHERE ${clauses.join(" AND ")}
       ORDER BY a.starts_at ASC
       LIMIT 300`,
      params
    );

    const appointments = resAppts.rows.map((r) => ({
      ...r,
      booking_reference: `CB-${r.id.slice(0, 8).toUpperCase()}`,
      token_label: r.token_number ? formatTokenLabel(r.doctor_email, r.token_number) : null,
    }));

    res.json({ success: true, appointments });
  })
);

const createApptSchema = z.object({
  patientId: z.string().uuid().optional(),
  patient: z
    .object({
      full_name: z.string().min(2),
      phone: z.string().min(8),
      gender: z.string().optional(),
      date_of_birth: z.string().optional(),
    })
    .optional(),
  doctorId: z.string().uuid("Doctor is required"),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  appointmentType: z.enum(["online", "walk_in"]).default("walk_in"),
  reason: z.string().optional(),
  bookingNotes: z.string().optional(),
  checkInImmediately: z.boolean().optional(),
});

router.post(
  "/",
  authorize("admin", "receptionist"),
  asyncHandler(async (req, res) => {
    const body = createApptSchema.parse(req.body);
    if (!body.patientId && !body.patient) {
      throw new AppError(400, "Select an existing patient or provide new patient details");
    }

    const result = await withTransaction(async (client) => {
      let patientId = body.patientId;
      if (!patientId && body.patient) {
        const existing = await client.query(
          `SELECT id FROM patients WHERE clinic_id = $1 AND phone = $2 LIMIT 1`,
          [req.user.clinic_id, body.patient.phone.trim()]
        );
        if (existing.rows.length > 0) {
          patientId = existing.rows[0].id;
        } else {
          const patIns = await client.query(
            `INSERT INTO patients (clinic_id, full_name, phone, gender, date_of_birth)
             VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            [
              req.user.clinic_id,
              body.patient.full_name.trim(),
              body.patient.phone.trim(),
              body.patient.gender || null,
              body.patient.date_of_birth || null,
            ]
          );
          patientId = patIns.rows[0].id;
        }
      }

      const docRes = await client.query(
        `SELECT u.id, u.full_name, u.email FROM staff_users u WHERE u.id = $1 AND u.clinic_id = $2 AND u.role = 'doctor'`,
        [body.doctorId, req.user.clinic_id]
      );
      if (docRes.rows.length === 0) throw new AppError(404, "Doctor not found");
      const doctor = docRes.rows[0];

      const { raw, hash } = createTrackingToken();
      const status = body.checkInImmediately ? "checked_in" : "confirmed";
      const apptIns = await client.query(
        `INSERT INTO appointments
          (clinic_id, patient_id, doctor_id, appointment_type, starts_at, ends_at, status, reason, booking_notes, booked_by, tracking_token_hash, tracking_expires_at, checked_in_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW() + INTERVAL '14 days',$12)
         RETURNING *`,
        [
          req.user.clinic_id,
          patientId,
          doctor.id,
          body.appointmentType,
          body.startsAt,
          body.endsAt,
          status,
          body.reason || null,
          body.bookingNotes || null,
          req.user.id,
          hash,
          body.checkInImmediately ? new Date().toISOString() : null,
        ]
      );

      const appt = apptIns.rows[0];
      let queueEntry = null;

      if (body.checkInImmediately) {
        const qDate = todayISO();
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${doctor.id}:${qDate}`]);
        const maxRes = await client.query(
          `SELECT COALESCE(MAX(token_number), 0)::int AS max_tok FROM queue_entries WHERE doctor_id = $1 AND queue_date = $2`,
          [doctor.id, qDate]
        );
        const tokenNumber = (maxRes.rows[0]?.max_tok || 0) + 1;
        const qIns = await client.query(
          `INSERT INTO queue_entries (appointment_id, doctor_id, patient_id, queue_date, token_number, priority, status)
           VALUES ($1,$2,$3,$4,$5,'normal','waiting') RETURNING *`,
          [appt.id, doctor.id, patientId, qDate, tokenNumber]
        );
        queueEntry = {
          ...qIns.rows[0],
          token_label: formatTokenLabel(doctor.email, tokenNumber),
        };
      }

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "appointment.created",
        entityType: "appointment",
        entityId: appt.id,
        newValues: { doctor_id: doctor.id, starts_at: appt.starts_at, status: appt.status },
      });

      return { appt, doctor, trackingToken: raw, queueEntry };
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${result.doctor.id}`], "appointment:created", {
      appointmentId: result.appt.id,
      doctorId: result.doctor.id,
      queueEntry: result.queueEntry,
    });
    if (result.queueEntry) {
      emitEvent([`ops:${req.user.clinic_id}`, `doctor:${result.doctor.id}`], "queue:updated", {
        doctorId: result.doctor.id,
        tokenLabel: result.queueEntry.token_label,
      });
    }

    res.status(201).json({
      success: true,
      appointment: result.appt,
      queueEntry: result.queueEntry,
      trackingUrl: `/track/${result.trackingToken}`,
    });
  })
);

// Check in an appointment & generate doctor-specific queue token transactionally
router.post(
  "/:id/check-in",
  authorize("admin", "receptionist"),
  asyncHandler(async (req, res) => {
    const priority = ["normal", "urgent", "emergency"].includes(req.body?.priority)
      ? req.body.priority
      : "normal";

    const result = await withTransaction(async (client) => {
      const apptRes = await client.query(
        `SELECT a.*, u.email AS doctor_email, u.full_name AS doctor_name, p.full_name AS patient_name
         FROM appointments a
         JOIN staff_users u ON u.id = a.doctor_id
         JOIN patients p ON p.id = a.patient_id
         WHERE a.id = $1 AND a.clinic_id = $2
         FOR UPDATE`,
        [req.params.id, req.user.clinic_id]
      );
      if (apptRes.rows.length === 0) throw new AppError(404, "Appointment not found");
      const appt = apptRes.rows[0];

      if (["cancelled", "no_show", "completed"].includes(appt.status)) {
        throw new AppError(400, `Cannot check in an appointment with status '${appt.status}'`);
      }

      const existingQ = await client.query(`SELECT * FROM queue_entries WHERE appointment_id = $1`, [appt.id]);
      if (existingQ.rows.length > 0) {
        return {
          appt,
          queueEntry: {
            ...existingQ.rows[0],
            token_label: formatTokenLabel(appt.doctor_email, existingQ.rows[0].token_number),
          },
          alreadyCheckedIn: true,
        };
      }

      const qDate = todayISO();
      // Serialize token allocation per doctor + day using advisory lock
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${appt.doctor_id}:${qDate}`]);
      const maxRes = await client.query(
        `SELECT COALESCE(MAX(token_number), 0)::int AS max_tok FROM queue_entries WHERE doctor_id = $1 AND queue_date = $2`,
        [appt.doctor_id, qDate]
      );
      const tokenNumber = (maxRes.rows[0]?.max_tok || 0) + 1;

      const qIns = await client.query(
        `INSERT INTO queue_entries (appointment_id, doctor_id, patient_id, queue_date, token_number, priority, status)
         VALUES ($1,$2,$3,$4,$5,$6,'waiting') RETURNING *`,
        [appt.id, appt.doctor_id, appt.patient_id, qDate, tokenNumber, priority]
      );

      await client.query(
        `UPDATE appointments SET status = 'checked_in', checked_in_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [appt.id]
      );

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: "appointment.checked_in",
        entityType: "appointment",
        entityId: appt.id,
        newValues: { token_number: tokenNumber, queue_date: qDate },
      });

      return {
        appt,
        queueEntry: {
          ...qIns.rows[0],
          token_label: formatTokenLabel(appt.doctor_email, tokenNumber),
        },
        alreadyCheckedIn: false,
      };
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${result.appt.doctor_id}`], "appointment:checked-in", {
      appointmentId: result.appt.id,
      doctorId: result.appt.doctor_id,
      queueEntry: result.queueEntry,
    });
    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${result.appt.doctor_id}`], "queue:updated", {
      doctorId: result.appt.doctor_id,
      queueEntry: result.queueEntry,
    });

    if (!result.alreadyCheckedIn) {
      await createNotification({
        clinicId: req.user.clinic_id,
        recipientId: result.appt.doctor_id,
        patientId: result.appt.patient_id,
        title: `Patient checked in (${result.queueEntry.token_label})`,
        message: `${result.appt.patient_name} is now waiting in your queue.`,
        notificationType: "queue",
        referenceType: "appointment",
        referenceId: result.appt.id,
      });
    }

    res.json({ success: true, queueEntry: result.queueEntry, alreadyCheckedIn: result.alreadyCheckedIn });
  })
);

// Update appointment status / reschedule / cancel
router.patch(
  "/:id",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(["booked", "confirmed", "checked_in", "in_consultation", "completed", "cancelled", "no_show"]).optional(),
      startsAt: z.string().optional(),
      endsAt: z.string().optional(),
      cancellationReason: z.string().optional(),
      reason: z.string().optional(),
    });
    const body = schema.parse(req.body);

    const existingRes = await query(
      `SELECT * FROM appointments WHERE id = $1 AND clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    if (existingRes.rows.length === 0) throw new AppError(404, "Appointment not found");
    const existing = existingRes.rows[0];

    if (req.user.role === "doctor" && existing.doctor_id !== req.user.id) {
      throw new AppError(403, "You can only update your own appointments");
    }

    const updates = [];
    const params = [];

    if (body.status) {
      params.push(body.status);
      updates.push(`status = $${params.length}`);
      if (body.status === "cancelled") {
        updates.push(`cancelled_at = NOW()`);
      }
    }
    if (body.startsAt && body.endsAt) {
      params.push(body.startsAt);
      updates.push(`starts_at = $${params.length}`);
      params.push(body.endsAt);
      updates.push(`ends_at = $${params.length}`);
    }
    if (body.cancellationReason !== undefined) {
      params.push(body.cancellationReason);
      updates.push(`cancellation_reason = $${params.length}`);
    }
    if (body.reason !== undefined) {
      params.push(body.reason);
      updates.push(`reason = $${params.length}`);
    }

    if (updates.length === 0) throw new AppError(400, "No updates specified");

    params.push(req.params.id);
    const upd = await query(
      `UPDATE appointments SET ${updates.join(", ")}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
      params
    );

    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: body.status === "cancelled" ? "appointment.cancelled" : "appointment.updated",
      entityType: "appointment",
      entityId: req.params.id,
      oldValues: { status: existing.status, starts_at: existing.starts_at },
      newValues: body,
      reason: body.cancellationReason,
    });

    const eventName = body.status === "cancelled" ? "appointment:cancelled" : "appointment:updated";
    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${existing.doctor_id}`], eventName, {
      appointment: upd.rows[0],
    });

    res.json({ success: true, appointment: upd.rows[0] });
  })
);

export default router;
