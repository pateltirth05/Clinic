import jwt from "jsonwebtoken";
import { query } from "../config/db.js";
import { AppError } from "../utils/errors.js";

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : req.cookies?.access_token;

    if (!token) {
      throw new AppError(401, "Authentication required", "UNAUTHORIZED");
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userRes = await query(
      `SELECT u.id, u.clinic_id, u.full_name, u.email, u.phone, u.role, u.is_active,
              c.name AS clinic_name, c.timezone AS clinic_timezone,
              dp.specialization, dp.consultation_fee, dp.profile_image_url
       FROM staff_users u
       JOIN clinics c ON c.id = u.clinic_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE u.id = $1`,
      [decoded.id]
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].is_active) {
      throw new AppError(401, "Account is inactive or not found", "UNAUTHORIZED");
    }

    req.user = userRes.rows[0];
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return next(new AppError(401, "Session expired. Please sign in again.", "TOKEN_EXPIRED"));
    }
    if (err.name === "JsonWebTokenError") {
      return next(new AppError(401, "Invalid authentication token", "INVALID_TOKEN"));
    }
    next(err);
  }
}

export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, "Authentication required", "UNAUTHORIZED"));
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, "You do not have permission to perform this action", "FORBIDDEN")
      );
    }
    next();
  };
}
