export function formatCurrency(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso) {
  if (!iso) return "—";
  return `${formatDate(iso)}, ${formatTime(iso)}`;
}

export function todayISO() {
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

export function addDaysISO(offsetDays = 1) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${day}`;
}

export function calcAge(dob) {
  if (!dob) return "—";
  const birth = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return `${age}y`;
}

export const ROLE_LABELS = {
  admin: "Administrator",
  receptionist: "Receptionist",
  doctor: "Doctor",
  pharmacist: "Pharmacist",
  lab_technician: "Lab Technician",
  accountant: "Accountant",
};

export const STATUS_STYLES = {
  booked: "bg-slate-100 text-slate-700 border-slate-200",
  confirmed: "bg-sky-50 text-sky-700 border-sky-200",
  checked_in: "bg-teal-50 text-teal-700 border-teal-200",
  waiting: "bg-amber-50 text-amber-800 border-amber-200",
  called: "bg-sky-50 text-sky-800 border-sky-200",
  in_consultation: "bg-teal-100 text-teal-800 border-teal-300",
  skipped: "bg-rose-50 text-rose-700 border-rose-200",
  on_hold: "bg-orange-50 text-orange-700 border-orange-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200 line-through",
  no_show: "bg-rose-50 text-rose-700 border-rose-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  partially_dispensed: "bg-sky-50 text-sky-700 border-sky-200",
  dispensed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ordered: "bg-amber-50 text-amber-800 border-amber-200",
  sample_collected: "bg-sky-50 text-sky-700 border-sky-200",
  processing: "bg-teal-50 text-teal-700 border-teal-200",
  pending_review: "bg-amber-50 text-amber-800 border-amber-200",
  reviewed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  unpaid: "bg-rose-50 text-rose-700 border-rose-200",
  partially_paid: "bg-amber-50 text-amber-800 border-amber-200",
  paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  refunded: "bg-slate-100 text-slate-600 border-slate-200",
  received: "bg-emerald-50 text-emerald-700 border-emerald-200",
  draft: "bg-slate-100 text-slate-600 border-slate-200",
  normal: "bg-slate-100 text-slate-700 border-slate-200",
  urgent: "bg-amber-50 text-amber-800 border-amber-200",
  emergency: "bg-rose-100 text-rose-800 border-rose-300",
  present: "bg-emerald-50 text-emerald-700 border-emerald-200",
  absent: "bg-rose-50 text-rose-700 border-rose-200",
  half_day: "bg-amber-50 text-amber-800 border-amber-200",
  leave: "bg-slate-100 text-slate-600 border-slate-200",
};

export function statusLabel(status = "") {
  return String(status)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function doseTimingLabel(it) {
  const parts = [];
  if (Number(it.morning) > 0) parts.push(`${it.morning} Morning`);
  if (Number(it.afternoon) > 0) parts.push(`${it.afternoon} Afternoon`);
  if (Number(it.night) > 0) parts.push(`${it.night} Night`);
  return parts.length > 0 ? parts.join(", ") : `${it.morning}-${it.afternoon}-${it.night}`;
}

export function buildPrescriptionWhatsAppLink(pr) {
  const digits = String(pr?.patient_phone || "").replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;

  const medLines = (pr?.items || []).map(
    (it, idx) =>
      `${idx + 1}. *${it.medicine_name}*${it.strength ? ` ${it.strength}` : ""}\n` +
      `   When: ${it.morning}-${it.afternoon}-${it.night} (${doseTimingLabel(it)})\n` +
      `   Duration: ${it.duration_days} days${it.instructions ? ` · ${it.instructions}` : ""}`
  );

  const followUpLine = pr?.follow_up_date
    ? `*Follow-up Visit:* Please come back on *${formatDate(pr.follow_up_date)}*`
    : `*Follow-up Visit:* As advised by doctor if symptoms persist`;

  const msg = [
    `*Clinic Bundal — Prescription & Care Plan*`,
    `Patient: ${pr?.patient_name}`,
    `Doctor: ${pr?.doctor_name}${pr?.specialization ? ` (${pr.specialization})` : ""}`,
    `Date: ${formatDate(pr?.created_at)}`,
    pr?.diagnosis ? `Diagnosis: ${pr.diagnosis}` : null,
    ``,
    `*Medicines & When to Take:*`,
    ...(medLines.length > 0 ? medLines : ["No medicines prescribed."]),
    pr?.treatment_plan ? `\n*Advice:* ${pr.treatment_plan}` : null,
    ``,
    followUpLine,
    ``,
    `Wishing you a speedy recovery — Clinic Bundal`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}
