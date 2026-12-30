import { Router } from "express";
import { z } from "zod";
import { query } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";
import { getDoctorAvailableSlots } from "./public.route.js";

const router = Router();
router.use(authenticate);

// List all doctors in clinic (used by reception, admin, doctor filters)
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const docsRes = await query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.is_active,
              dp.specialization, dp.qualification, dp.registration_number,
              dp.experience_years, dp.consultation_fee, dp.followup_fee,
              dp.bio, dp.profile_image_url, dp.is_available
       FROM staff_users u
       JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE u.clinic_id = $1 AND u.role = 'doctor'
       ORDER BY u.full_name ASC`,
      [req.user.clinic_id]
    );
    const schedRes = await query(
      `SELECT ds.* FROM doctor_schedules ds
       JOIN staff_users u ON u.id = ds.doctor_id
       WHERE u.clinic_id = $1
       ORDER BY ds.weekday ASC`,
      [req.user.clinic_id]
    );
    const excRes = await query(
      `SELECT dse.* FROM doctor_schedule_exceptions dse
       JOIN staff_users u ON u.id = dse.doctor_id
       WHERE u.clinic_id = $1 AND dse.exception_date >= CURRENT_DATE
       ORDER BY dse.exception_date ASC`,
      [req.user.clinic_id]
    );

    const byDocSched = {};
    for (const s of schedRes.rows) {
      if (!byDocSched[s.doctor_id]) byDocSched[s.doctor_id] = [];
      byDocSched[s.doctor_id].push(s);
    }
    const byDocExc = {};
    for (const e of excRes.rows) {
      if (!byDocExc[e.doctor_id]) byDocExc[e.doctor_id] = [];
      byDocExc[e.doctor_id].push(e);
    }

    res.json({
      success: true,
      doctors: docsRes.rows.map((d) => ({
        ...d,
        schedules: byDocSched[d.id] || [],
        exceptions: byDocExc[d.id] || [],
      })),
    });
  })
);

router.get(
  "/:id/slots",
  asyncHandler(async (req, res) => {
    const { date } = req.query;
    if (!date) throw new AppError(400, "date is required");
    const data = await getDoctorAvailableSlots(req.params.id, String(date));
    res.json({ success: true, ...data });
  })
);

router.patch(
  "/:id/availability",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const doctorId = req.params.id;
    if (req.user.role === "doctor" && req.user.id !== doctorId) {
      throw new AppError(403, "Doctors can only update their own availability");
    }
    const isAvailable = Boolean(req.body.is_available);
    const upd = await query(
      `UPDATE doctor_profiles SET is_available = $1 WHERE staff_id = $2 RETURNING *`,
      [isAvailable, doctorId]
    );
    if (upd.rows.length === 0) throw new AppError(404, "Doctor not found");

    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "doctor.availability_updated",
      entityType: "doctor_profile",
      entityId: doctorId,
      newValues: { is_available: isAvailable },
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "doctor:availability-updated", {
      doctorId,
      isAvailable,
    });

    res.json({ success: true, doctor: upd.rows[0] });
  })
);

const scheduleItemSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  start_time: z.string().min(4),
  end_time: z.string().min(4),
  break_start: z.string().nullable().optional(),
  break_end: z.string().nullable().optional(),
  slot_duration_minutes: z.number().int().min(5).max(120).default(15),
  is_working: z.boolean(),
});

router.put(
  "/:id/schedules",
  authorize("admin", "doctor"),
  asyncHandler(async (req, res) => {
    const doctorId = req.params.id;
    if (req.user.role === "doctor" && req.user.id !== doctorId) {
      throw new AppError(403, "You can only update your own schedule");
    }
    const items = z.array(scheduleItemSchema).parse(req.body.schedules);
    for (const item of items) {
      await query(
        `INSERT INTO doctor_schedules
          (doctor_id, weekday, start_time, end_time, break_start, break_end, slot_duration_minutes, is_working)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (doctor_id, weekday)
         DO UPDATE SET start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
                       break_start = EXCLUDED.break_start, break_end = EXCLUDED.break_end,
                       slot_duration_minutes = EXCLUDED.slot_duration_minutes, is_working = EXCLUDED.is_working`,
        [
          doctorId,
          item.weekday,
          item.start_time,
          item.end_time,
          item.break_start || null,
          item.break_end || null,
          item.slot_duration_minutes,
          item.is_working,
        ]
      );
    }

    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "doctor.schedule_updated",
      entityType: "doctor_schedule",
      entityId: doctorId,
    });

    emitEvent(`clinic:${req.user.clinic_id}`, "doctor:availability-updated", { doctorId });
    res.json({ success: true, message: "Doctor schedule updated" });
  })
);

const exceptionSchema = z.object({
  exception_date: z.string().min(8),
  exception_type: z.enum(["leave", "unavailable", "special_hours"]),
  start_time: z.string().nullable().optional(),
  end_time: z.string().nullable().optional(),
  reason: z.string().optional(),
});

router.post(
  "/:id/exceptions",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const doctorId = req.params.id;
    if (req.user.role === "doctor" && req.user.id !== doctorId) {
      throw new AppError(403, "Unauthorized");
    }
    const body = exceptionSchema.parse(req.body);
    const ins = await query(
      `INSERT INTO doctor_schedule_exceptions (doctor_id, exception_date, exception_type, start_time, end_time, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        doctorId,
        body.exception_date,
        body.exception_type,
        body.start_time || null,
        body.end_time || null,
        body.reason || null,
        req.user.id,
      ]
    );
    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "doctor.exception_created",
      entityType: "doctor_schedule_exception",
      entityId: ins.rows[0].id,
      newValues: body,
    });
    emitEvent(`clinic:${req.user.clinic_id}`, "doctor:availability-updated", { doctorId });
    res.status(201).json({ success: true, exception: ins.rows[0] });
  })
);

router.delete(
  "/:id/exceptions/:exceptionId",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    await query(
      `DELETE FROM doctor_schedule_exceptions WHERE id = $1 AND doctor_id = $2`,
      [req.params.exceptionId, req.params.id]
    );
    emitEvent(`clinic:${req.user.clinic_id}`, "doctor:availability-updated", { doctorId: req.params.id });
    res.json({ success: true, message: "Schedule exception removed" });
  })
);

export default router;
