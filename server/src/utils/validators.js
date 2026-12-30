import { z } from "zod";

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, "Enter a valid 10-digit mobile number");

export const optionalPhoneSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, "Enter a valid 10-digit mobile number")
  .optional()
  .or(z.literal(""))
  .nullable();

export const nameSchema = (label = "Name") =>
  z
    .string()
    .trim()
    .min(2, `${label} must be at least 2 characters`)
    .max(150, `${label} is too long`);
