import { query } from "../config/db.js";
import { emitEvent } from "../sockets/index.js";

export async function createNotification({
  clinicId,
  recipientId = null,
  patientId = null,
  title,
  message,
  notificationType = "system",
  channel = "in_app",
  referenceType = null,
  referenceId = null,
  emitRoles = [],
}) {
  try {
    const res = await query(
      `INSERT INTO notifications
        (clinic_id, recipient_id, patient_id, title, message, notification_type, channel, status, reference_type, reference_id, sent_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'sent',$8,$9,NOW())
       RETURNING *`,
      [clinicId, recipientId, patientId, title, message, notificationType, channel, referenceType, referenceId]
    );
    const notif = res.rows[0];
    if (recipientId) {
      emitEvent(`user:${recipientId}`, "notification:created", notif);
    }
    if (emitRoles.length > 0) {
      emitEvent(
        emitRoles.map((r) => `role:${clinicId}:${r}`),
        "notification:created",
        notif
      );
    }
    return notif;
  } catch (err) {
    console.error("Notification error:", err.message);
    return null;
  }
}
