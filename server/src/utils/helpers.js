import crypto from "node:crypto";

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

export function createTrackingToken() {
  const raw = crypto.randomBytes(24).toString("hex");
  return { raw, hash: sha256(raw) };
}

export async function nextInvoiceNumber(client, clinicId, type) {
  const prefixMap = {
    consultation: "INV-CONS",
    pharmacy: "INV-PHAR",
    lab: "INV-LAB",
  };
  const prefix = prefixMap[type] || "INV-GEN";
  const res = await client.query(
    `SELECT COUNT(*)::int AS cnt FROM invoices WHERE clinic_id = $1 AND invoice_type = $2`,
    [clinicId, type]
  );
  const seq = (res.rows[0]?.cnt || 0) + 1;
  const suffix = String(seq).padStart(4, "0");
  // Add short random segment if collision could occur under concurrency
  const exists = await client.query(
    `SELECT 1 FROM invoices WHERE clinic_id = $1 AND invoice_number = $2`,
    [clinicId, `${prefix}-${suffix}`]
  );
  if (exists.rows.length > 0) {
    return `${prefix}-${suffix}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  }
  return `${prefix}-${suffix}`;
}

export function doctorPrefix(doctorEmailOrName = "") {
  const s = String(doctorEmailOrName).toLowerCase();
  if (s.includes("doctor1") || s.includes("aarav")) return "A";
  if (s.includes("doctor2") || s.includes("priya")) return "B";
  if (s.includes("doctor3") || s.includes("rohan")) return "C";
  const clean = doctorEmailOrName.replace(/^Dr\.\s*/i, "").trim();
  return (clean[0] || "T").toUpperCase();
}

export function formatTokenLabel(doctorNameOrEmail, tokenNumber) {
  return `${doctorPrefix(doctorNameOrEmail)}-${String(tokenNumber).padStart(3, "0")}`;
}

export function todayISO() {
  // Clinic default timezone Asia/Kolkata
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}
