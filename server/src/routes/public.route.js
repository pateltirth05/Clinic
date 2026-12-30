import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { createTrackingToken, formatTokenLabel, sha256 } from "../utils/helpers.js";
import { emitEvent } from "../sockets/index.js";
import { createNotification } from "../utils/notify.js";

const router = Router();

function toMinutes(hhmm) {
  const [h, m] = String(hhmm).slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total) {
  const h = String(Math.floor(total / 60)).padStart(2, "0");
  const m = String(total % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export async function getDoctorAvailableSlots(doctorId, dateStr) {
  const dt = new Date(`${dateStr}T00:00:00+05:30`);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError(400, "Invalid date format. Use YYYY-MM-DD.");
  }
  const weekday = dt.getUTCDay(); // Wait: use IST weekday
  const istWeekday = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).getDay();

  // Check exceptions for this date
  const excRes = await query(
    `SELECT * FROM doctor_schedule_exceptions WHERE doctor_id = $1 AND exception_date = $2 ORDER BY created_at DESC LIMIT 1`,
    [doctorId, dateStr]
  );

  const schedRes = await query(
    `SELECT * FROM doctor_schedules WHERE doctor_id = $1 AND weekday = $2 LIMIT 1`,
    [doctorId, Number.isNaN(istWeekday) ? weekday : istWeekday]
  );

  let working = schedRes.rows[0];
  let exception = excRes.rows[0];

  if (exception && (exception.exception_type === "leave" || exception.exception_type === "unavailable")) {
    return { date: dateStr, isAvailable: false, reason: exception.reason || "Doctor is on leave", slots: [] };
  }

  let startTime = working?.start_time;
  let endTime = working?.end_time;
  let breakStart = working?.break_start;
  let breakEnd = working?.break_end;
  let duration = working?.slot_duration_minutes || 15;
  let isWorking = Boolean(working?.is_working);

  if (exception && exception.exception_type === "special_hours" && exception.start_time && exception.end_time) {
    startTime = exception.start_time;
    endTime = exception.end_time;
    breakStart = null;
    breakEnd = null;
    isWorking = true;
  }

  if (!isWorking || !startTime || !endTime) {
    return { date: dateStr, isAvailable: false, reason: "Doctor is off duty on this day", slots: [] };
  }

  // Get booked active appointments on this date for this doctor
  const dayStart = `${dateStr}T00:00:00+05:30`;
  const dayEnd = `${dateStr}T23:59:59+05:30`;
  const apptsRes = await query(
    `SELECT starts_at, ends_at FROM appointments
     WHERE doctor_id = $1
       AND starts_at >= $2::timestamptz AND starts_at <= $3::timestamptz
       AND status IN ('booked', 'confirmed', 'checked_in', 'in_consultation')`,
    [doctorId, dayStart, dayEnd]
  );

  const bookedRanges = apptsRes.rows.map((r) => ({
    start: new Date(r.starts_at).getTime(),
    end: new Date(r.ends_at).getTime(),
  }));

  const startMin = toMinutes(startTime);
  const endMin = toMinutes(endTime);
  const bStartMin = breakStart ? toMinutes(breakStart) : null;
  const bEndMin = breakEnd ? toMinutes(breakEnd) : null;

  const now = Date.now();
  const slots = [];

  for (let m = startMin; m + duration <= endMin; m += duration) {
    if (bStartMin !== null && bEndMin !== null && m < bEndMin && m + duration > bStartMin) {
      continue;
    }
    const startHHMM = fromMinutes(m);
    const endHHMM = fromMinutes(m + duration);
    const startsAt = `${dateStr}T${startHHMM}:00+05:30`;
    const endsAt = `${dateStr}T${endHHMM}:00+05:30`;
    const sMs = new Date(startsAt).getTime();
    const eMs = new Date(endsAt).getTime();

    const isBooked = bookedRanges.some((b) => sMs < b.end && eMs > b.start);
    const isPast = sMs < now - 5 * 60 * 1000;

    slots.push({
      startTime: startHHMM,
      endTime: endHHMM,
      startsAt,
      endsAt,
      available: !isBooked && !isPast,
      booked: isBooked,
      past: isPast,
    });
  }

  return {
    date: dateStr,
    isAvailable: true,
    slotDurationMinutes: duration,
    slots,
  };
}

// Public clinic summary
router.get(
  "/clinic",
  asyncHandler(async (req, res) => {
    const clinicRes = await query("SELECT id, name, email, phone, address, city, state, country, timezone FROM clinics LIMIT 1");
    res.json({ success: true, clinic: clinicRes.rows[0] || null });
  })
);

// Public doctor directory
router.get(
  "/doctors",
  asyncHandler(async (req, res) => {
    const { specialization, search } = req.query;
    const params = [];
    const clauses = ["u.role = 'doctor'", "u.is_active = TRUE"];

    if (specialization && specialization !== "all") {
      params.push(specialization);
      clauses.push(`LOWER(dp.specialization) = LOWER($${params.length})`);
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      clauses.push(`(u.full_name ILIKE $${params.length} OR dp.specialization ILIKE $${params.length})`);
    }

    const docsRes = await query(
      `SELECT u.id, u.full_name, u.clinic_id,
              dp.specialization, dp.qualification, dp.registration_number,
              dp.experience_years, dp.consultation_fee, dp.followup_fee,
              dp.bio, dp.profile_image_url, dp.is_available
       FROM staff_users u
       JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE ${clauses.join(" AND ")}
       ORDER BY u.full_name ASC`,
      params
    );

    const schedulesRes = await query(
      `SELECT doctor_id, weekday, start_time, end_time, break_start, break_end, slot_duration_minutes, is_working
       FROM doctor_schedules
       ORDER BY weekday ASC`
    );

    const byDoc = {};
    for (const s of schedulesRes.rows) {
      if (!byDoc[s.doctor_id]) byDoc[s.doctor_id] = [];
      byDoc[s.doctor_id].push(s);
    }

    const doctors = docsRes.rows.map((d) => ({
      ...d,
      schedules: byDoc[d.id] || [],
    }));

    res.json({ success: true, doctors });
  })
);

// Public doctor detail + slots
router.get(
  "/doctors/:id",
  asyncHandler(async (req, res) => {
    const docRes = await query(
      `SELECT u.id, u.full_name, u.clinic_id,
              dp.specialization, dp.qualification, dp.registration_number,
              dp.experience_years, dp.consultation_fee, dp.followup_fee,
              dp.bio, dp.profile_image_url, dp.is_available
       FROM staff_users u
       JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE u.id = $1 AND u.role = 'doctor' AND u.is_active = TRUE`,
      [req.params.id]
    );
    if (docRes.rows.length === 0) {
      throw new AppError(404, "Doctor not found");
    }
    const schedules = await query(
      `SELECT weekday, start_time, end_time, break_start, break_end, slot_duration_minutes, is_working
       FROM doctor_schedules WHERE doctor_id = $1 ORDER BY weekday ASC`,
      [req.params.id]
    );
    res.json({
      success: true,
      doctor: { ...docRes.rows[0], schedules: schedules.rows },
    });
  })
);

router.get(
  "/doctors/:id/slots",
  asyncHandler(async (req, res) => {
    const { date } = req.query;
    if (!date) throw new AppError(400, "date query parameter (YYYY-MM-DD) is required");
    const data = await getDoctorAvailableSlots(req.params.id, String(date));
    res.json({ success: true, ...data });
  })
);

// Public booking (no account required)
const publicBookingSchema = z.object({
  doctorId: z.string().uuid("Valid doctor is required"),
  startsAt: z.string().min(1, "Start time is required"),
  endsAt: z.string().min(1, "End time is required"),
  fullName: z.string().min(2, "Full name is required"),
  phone: z.string().min(8, "Valid mobile number is required"),
  email: z.string().email().optional().or(z.literal("")),
  dateOfBirth: z.string().optional().or(z.literal("")),
  age: z.coerce.number().int().min(0).max(125).optional(),
  gender: z.string().optional(),
  reason: z.string().optional(),
});

router.post(
  "/appointments",
  asyncHandler(async (req, res) => {
    const body = publicBookingSchema.parse(req.body);
    const startDt = new Date(body.startsAt);
    const endDt = new Date(body.endsAt);
    if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime()) || endDt <= startDt) {
      throw new AppError(400, "Invalid appointment slot times");
    }

    const booking = await withTransaction(async (client) => {
      const docRes = await client.query(
        `SELECT u.id, u.clinic_id, u.full_name, dp.specialization, dp.consultation_fee
         FROM staff_users u
         JOIN doctor_profiles dp ON dp.staff_id = u.id
         WHERE u.id = $1 AND u.role = 'doctor' AND u.is_active = TRUE`,
        [body.doctorId]
      );
      if (docRes.rows.length === 0) {
        throw new AppError(404, "Selected doctor is not available");
      }
      const doctor = docRes.rows[0];
      const clinicId = doctor.clinic_id;

      // Search existing patient by phone in same clinic to avoid unnecessary duplicates
      let patientId;
      const existingPat = await client.query(
        `SELECT id FROM patients WHERE clinic_id = $1 AND phone = $2 LIMIT 1`,
        [clinicId, body.phone.trim()]
      );

      let dob = body.dateOfBirth || null;
      if (!dob && typeof body.age === "number") {
        const yr = new Date().getFullYear() - body.age;
        dob = `${yr}-01-01`;
      }

      if (existingPat.rows.length > 0) {
        patientId = existingPat.rows[0].id;
      } else {
        const patIns = await client.query(
          `INSERT INTO patients (clinic_id, full_name, phone, email, date_of_birth, gender)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [
            clinicId,
            body.fullName.trim(),
            body.phone.trim(),
            body.email || null,
            dob,
            body.gender || null,
          ]
        );
        patientId = patIns.rows[0].id;
      }

      const { raw: trackingToken, hash: trackingTokenHash } = createTrackingToken();
      const expiresAt = new Date(endDt.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();

      // Insert appointment (PostgreSQL GiST exclusion constraint prevents overlapping active slots!)
      const apptIns = await client.query(
        `INSERT INTO appointments
          (clinic_id, patient_id, doctor_id, appointment_type, starts_at, ends_at, status, reason, tracking_token_hash, tracking_expires_at)
         VALUES ($1,$2,$3,'online',$4,$5,'booked',$6,$7,$8)
         RETURNING id, clinic_id, patient_id, doctor_id, appointment_type, starts_at, ends_at, status, reason, created_at`,
        [clinicId, patientId, doctor.id, body.startsAt, body.endsAt, body.reason || null, trackingTokenHash, expiresAt]
      );

      const appt = apptIns.rows[0];
      return { appt, doctor, trackingToken, bookingRef: `CB-${appt.id.slice(0, 8).toUpperCase()}` };
    });

    const { appt, doctor, trackingToken, bookingRef } = booking;

    emitEvent([`ops:${appt.clinic_id}`, `doctor:${doctor.id}`], "appointment:created", {
      appointmentId: appt.id,
      doctorId: doctor.id,
      startsAt: appt.starts_at,
      status: appt.status,
    });

    await createNotification({
      clinicId: appt.clinic_id,
      recipientId: doctor.id,
      patientId: appt.patient_id,
      title: "New appointment booked",
      message: `${body.fullName.trim()} booked an appointment for ${new Date(appt.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.`,
      notificationType: "appointment",
      referenceType: "appointment",
      referenceId: appt.id,
      emitRoles: ["admin", "receptionist"],
    });

    res.status(201).json({
      success: true,
      bookingReference: bookingRef,
      trackingToken,
      trackingUrl: `/track/${trackingToken}`,
      appointment: {
        ...appt,
        doctor_name: doctor.full_name,
        specialization: doctor.specialization,
        consultation_fee: doctor.consultation_fee,
        patient_name: body.fullName.trim(),
      },
    });
  })
);

// Public appointment tracking via secure unguessable token (never exposes internal UUIDs or private notes)
router.get(
  "/track/:token",
  asyncHandler(async (req, res) => {
    const tokenHash = sha256(req.params.token);
    const apptRes = await query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, a.reason, a.checked_in_at,
              a.tracking_expires_at, a.tracking_revoked_at,
              p.full_name AS patient_name,
              u.full_name AS doctor_name, u.email AS doctor_email,
              dp.specialization, dp.qualification, dp.consultation_fee,
              c.name AS clinic_name, c.address AS clinic_address, c.phone AS clinic_phone,
              q.token_number, q.status AS queue_status, q.queue_date, q.doctor_id
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN staff_users u ON u.id = a.doctor_id
       JOIN doctor_profiles dp ON dp.staff_id = u.id
       JOIN clinics c ON c.id = a.clinic_id
       LEFT JOIN queue_entries q ON q.appointment_id = a.id
       WHERE a.tracking_token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );

    if (apptRes.rows.length === 0) {
      throw new AppError(404, "Appointment tracking link not found or invalid");
    }
    const row = apptRes.rows[0];
    if (row.tracking_revoked_at || (row.tracking_expires_at && new Date(row.tracking_expires_at) < new Date())) {
      throw new AppError(410, "This tracking link has expired");
    }

    let queuePosition = null;
    let estimatedWaitMinutes = null;
    if (row.token_number && row.queue_status === "waiting") {
      const aheadRes = await query(
        `SELECT COUNT(*)::int AS ahead
         FROM queue_entries
         WHERE doctor_id = $1 AND queue_date = $2
           AND status IN ('waiting', 'called', 'in_consultation')
           AND token_number < $3`,
        [row.doctor_id, row.queue_date, row.token_number]
      );
      queuePosition = (aheadRes.rows[0]?.ahead || 0) + 1;
      estimatedWaitMinutes = (aheadRes.rows[0]?.ahead || 0) * 15;
    }

    res.json({
      success: true,
      tracking: {
        bookingReference: `CB-${row.id.slice(0, 8).toUpperCase()}`,
        clinicName: row.clinic_name,
        clinicAddress: row.clinic_address,
        clinicPhone: row.clinic_phone,
        patientName: row.patient_name,
        doctorName: row.doctor_name,
        specialization: row.specialization,
        consultationFee: row.consultation_fee,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        status: row.status,
        reason: row.reason,
        checkedInAt: row.checked_in_at,
        tokenLabel: row.token_number ? formatTokenLabel(row.doctor_email, row.token_number) : null,
        queueStatus: row.queue_status,
        queuePosition,
        estimatedWaitMinutes,
      },
    });
  })
);

export default router;
