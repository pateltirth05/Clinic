import { Router } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { query } from "../config/db.js";
import { authenticate } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { logAudit } from "../utils/audit.js";

const router = Router();

const loginSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const normalizedEmail = email.trim().toLowerCase();

    const result = await query(
      `SELECT u.id, u.clinic_id, u.full_name, u.email, u.phone, u.password_hash, u.role, u.is_active,
              c.name AS clinic_name, c.timezone AS clinic_timezone,
              dp.specialization, dp.qualification, dp.consultation_fee, dp.followup_fee, dp.profile_image_url, dp.is_available
       FROM staff_users u
       JOIN clinics c ON c.id = u.clinic_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE LOWER(u.email) = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const user = result.rows[0];
    if (!user.is_active) {
      throw new AppError(403, "Account is deactivated. Contact administrator.", "ACCOUNT_DISABLED");
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const payload = {
      id: user.id,
      clinicId: user.clinic_id,
      role: user.role,
      email: user.email,
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    });

    await query("UPDATE staff_users SET last_login_at = NOW() WHERE id = $1", [user.id]);

    await logAudit(null, {
      clinicId: user.clinic_id,
      actorId: user.id,
      action: "auth.login",
      entityType: "staff_user",
      entityId: user.id,
      ipAddress: req.ip,
    });

    const { password_hash: _, ...safeUser } = user;

    res.cookie("access_token", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      token,
      user: safeUser,
    });
  })
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      user: req.user,
    });
  })
);

router.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    res.clearCookie("access_token");
    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "auth.logout",
      entityType: "staff_user",
      entityId: req.user.id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "Signed out successfully" });
  })
);

export default router;
