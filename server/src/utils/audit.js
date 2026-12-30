import { query } from "../config/db.js";

export async function logAudit(db, {
  clinicId,
  actorId = null,
  action,
  entityType,
  entityId = null,
  oldValues = null,
  newValues = null,
  reason = null,
  ipAddress = null,
}) {
  try {
    const runner = db?.query ? db : { query };
    await runner.query(
      `INSERT INTO audit_logs
        (clinic_id, actor_id, action, entity_type, entity_id, old_values, new_values, reason, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        clinicId,
        actorId,
        action,
        entityType,
        entityId,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        reason,
        ipAddress,
      ]
    );
  } catch (err) {
    console.error("Audit log warning:", err.message);
  }
}
