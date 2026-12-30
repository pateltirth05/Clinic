import { Router } from "express";
import bcrypt from "bcrypt";
import { z } from "zod";
import { query } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { todayISO } from "../utils/helpers.js";
import { logAudit } from "../utils/audit.js";

const router = Router();
router.use(authenticate);

// Staff directory
router.get(
  "/staff",
  authorize("admin", "accountant", "receptionist"),
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.last_login_at, u.created_at,
              dp.specialization, dp.consultation_fee, dp.experience_years, dp.is_available
       FROM staff_users u
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE u.clinic_id = $1
       ORDER BY u.role ASC, u.full_name ASC`,
      [req.user.clinic_id]
    );
    res.json({ success: true, staff: result.rows });
  })
);

router.post(
  "/staff",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      full_name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().min(8),
      password: z.string().min(6),
      role: z.enum(["admin", "receptionist", "doctor", "pharmacist", "lab_technician", "accountant"]),
      specialization: z.string().optional(),
      consultation_fee: z.coerce.number().optional(),
    });
    const b = schema.parse(req.body);
    const hash = await bcrypt.hash(b.password, 10);
    const ins = await query(
      `INSERT INTO staff_users (clinic_id, full_name, email, phone, password_hash, role, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE)
       RETURNING id, full_name, email, phone, role, is_active, created_at`,
      [req.user.clinic_id, b.full_name, b.email.toLowerCase(), b.phone, hash, b.role]
    );
    if (b.role === "doctor") {
      await query(
        `INSERT INTO doctor_profiles (staff_id, specialization, consultation_fee, is_available)
         VALUES ($1,$2,$3,TRUE)`,
        [ins.rows[0].id, b.specialization || "General Physician", b.consultation_fee || 500]
      );
      // Seed default Mon–Sat working schedule (09:00–17:00, 15m slots, lunch 13:00–14:00) so booking works immediately
      for (let weekday = 0; weekday <= 6; weekday++) {
        await query(
          `INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time, break_start, break_end, slot_duration_minutes, is_working)
           VALUES ($1,$2,'09:00','17:00','13:00','14:00',15,$3)
           ON CONFLICT (doctor_id, weekday) DO NOTHING`,
          [ins.rows[0].id, weekday, weekday !== 0]
        );
      }
    }
    res.status(201).json({ success: true, staff: ins.rows[0] });
  })
);

router.patch(
  "/staff/:id/status",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const isActive = Boolean(req.body.is_active);
    const upd = await query(
      `UPDATE staff_users SET is_active = $1 WHERE id = $2 AND clinic_id = $3 RETURNING id, full_name, is_active`,
      [isActive, req.params.id, req.user.clinic_id]
    );
    if (upd.rows.length === 0) throw new AppError(404, "Staff user not found");
    res.json({ success: true, staff: upd.rows[0] });
  })
);

// Attendance
router.get(
  "/attendance",
  authorize("admin", "accountant"),
  asyncHandler(async (req, res) => {
    const date = req.query.date || todayISO();
    const resAtt = await query(
      `SELECT u.id AS staff_id, u.full_name, u.role, u.email,
              ea.id AS attendance_id, ea.attendance_date, ea.check_in, ea.check_out,
              COALESCE(ea.status, 'absent') AS status, ea.notes
       FROM staff_users u
       LEFT JOIN employee_attendance ea ON ea.staff_id = u.id AND ea.attendance_date = $2
       WHERE u.clinic_id = $1 AND u.is_active = TRUE
       ORDER BY u.role, u.full_name`,
      [req.user.clinic_id, date]
    );
    res.json({ success: true, date, attendance: resAtt.rows });
  })
);

router.post(
  "/attendance",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      staff_id: z.string().uuid(),
      attendance_date: z.string().optional(),
      status: z.enum(["present", "absent", "half_day", "leave"]),
      notes: z.string().optional(),
    });
    const b = schema.parse(req.body);
    const date = b.attendance_date || todayISO();
    const ins = await query(
      `INSERT INTO employee_attendance (staff_id, attendance_date, check_in, status, notes)
       VALUES ($1,$2,NOW(),$3,$4)
       ON CONFLICT (staff_id, attendance_date)
       DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes
       RETURNING *`,
      [b.staff_id, date, b.status, b.notes || null]
    );
    res.json({ success: true, record: ins.rows[0] });
  })
);

// Notifications
router.get(
  "/notifications",
  asyncHandler(async (req, res) => {
    const resNotifs = await query(
      `SELECT * FROM notifications
       WHERE clinic_id = $1 AND (recipient_id = $2 OR recipient_id IS NULL)
       ORDER BY created_at DESC LIMIT 30`,
      [req.user.clinic_id, req.user.id]
    );
    res.json({ success: true, notifications: resNotifs.rows });
  })
);

router.post(
  "/notifications/:id/read",
  asyncHandler(async (req, res) => {
    await query(
      `UPDATE notifications SET status = 'read', read_at = NOW() WHERE id = $1 AND clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    res.json({ success: true });
  })
);

// Audit Logs (Admin only)
router.get(
  "/audit-logs",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const resLogs = await query(
      `SELECT al.*, u.full_name AS actor_name, u.role AS actor_role, u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN staff_users u ON u.id = al.actor_id
       WHERE al.clinic_id = $1
       ORDER BY al.created_at DESC LIMIT 150`,
      [req.user.clinic_id]
    );
    res.json({ success: true, logs: resLogs.rows });
  })
);

// Clinic Settings
router.get(
  "/settings",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const resClinic = await query(`SELECT * FROM clinics WHERE id = $1`, [req.user.clinic_id]);
    res.json({ success: true, clinic: resClinic.rows[0] });
  })
);

router.patch(
  "/settings",
  authorize("admin"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
    });
    const b = schema.parse(req.body);
    const fields = [];
    const params = [];
    for (const [k, v] of Object.entries(b)) {
      if (v !== undefined) {
        params.push(v);
        fields.push(`${k} = $${params.length}`);
      }
    }
    if (fields.length === 0) throw new AppError(400, "No fields to update");
    params.push(req.user.clinic_id);
    const upd = await query(
      `UPDATE clinics SET ${fields.join(", ")}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
      params
    );
    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "clinic.settings_updated",
      entityType: "clinic",
      entityId: req.user.clinic_id,
      newValues: b,
    });
    res.json({ success: true, clinic: upd.rows[0] });
  })
);

export default router;
