import { ZodError } from "zod";
import { AppError } from "../utils/errors.js";

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      details: err.details || undefined,
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: err.issues?.[0]?.message || "Invalid request payload",
      details: err.issues,
    });
  }

  // PostgreSQL error codes
  if (err?.code === "23P01") {
    return res.status(409).json({
      success: false,
      code: "SLOT_CONFLICT",
      message: "This doctor already has an appointment overlapping the selected time slot. Please choose another time.",
    });
  }
  if (err?.code === "23505") {
    return res.status(409).json({
      success: false,
      code: "DUPLICATE_RECORD",
      message: "A record with the same unique value already exists.",
      detail: err.detail,
    });
  }
  if (err?.code === "23503") {
    return res.status(400).json({
      success: false,
      code: "INVALID_REFERENCE",
      message: "Referenced record does not exist.",
    });
  }
  if (err?.code === "23514") {
    return res.status(400).json({
      success: false,
      code: "CONSTRAINT_VIOLATION",
      message: "Operation violates a database constraint (e.g., negative stock or invalid range).",
    });
  }
  if (err?.code === "22P02") {
    return res.status(400).json({
      success: false,
      code: "INVALID_ID",
      message: "Invalid identifier or value format.",
    });
  }

  console.error("Unhandled server error:", err);
  return res.status(500).json({
    success: false,
    code: "INTERNAL_ERROR",
    message: process.env.NODE_ENV === "production" ? "Something went wrong" : err.message,
  });
}
