import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../config/db.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { formatTokenLabel, todayISO } from "../utils/helpers.js";
import { logAudit } from "../utils/audit.js";
import { emitEvent } from "../sockets/index.js";

const router = Router();
router.use(authenticate);

// Get live queue (doctors only see their own queue; reception/admin see all or filtered)
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const queueDate = req.query.date || todayISO();
    const { doctorId, status } = req.query;

    const params = [req.user.clinic_id, queueDate];
    const clauses = ["a.clinic_id = $1", "q.queue_date = $2"];

    if (req.user.role === "doctor") {
      params.push(req.user.id);
      clauses.push(`q.doctor_id = $${params.length}`);
    } else if (doctorId && doctorId !== "all") {
      params.push(doctorId);
      clauses.push(`q.doctor_id = $${params.length}`);
    }

    if (status && status !== "all") {
      params.push(status);
      clauses.push(`q.status = $${params.length}`);
    }

    const result = await query(
      `SELECT q.*,
              a.starts_at, a.ends_at, a.reason, a.appointment_type, a.status AS appointment_status,
              p.full_name AS patient_name, p.phone AS patient_phone, p.gender AS patient_gender,
              p.date_of_birth AS patient_dob, p.allergies AS patient_allergies,
              u.full_name AS doctor_name, u.email AS doctor_email,
              dp.specialization,
              c.id AS consultation_id, c.status AS consultation_status
       FROM queue_entries q
       JOIN appointments a ON a.id = q.appointment_id
       JOIN patients p ON p.id = q.patient_id
       JOIN staff_users u ON u.id = q.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.staff_id = u.id
       LEFT JOIN consultations c ON c.appointment_id = a.id
       WHERE ${clauses.join(" AND ")}
       ORDER BY
         CASE q.priority WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END,
         q.token_number ASC`,
      params
    );

    const entries = result.rows.map((r) => ({
      ...r,
      token_label: formatTokenLabel(r.doctor_email, r.token_number),
      wait_minutes: Math.max(
        0,
        Math.round((Date.now() - new Date(r.checked_in_at).getTime()) / 60000)
      ),
    }));

    res.json({ success: true, date: queueDate, entries });
  })
);

const statusActionSchema = z.object({
  status: z.enum([
    "waiting",
    "called",
    "in_consultation",
    "skipped",
    "on_hold",
    "completed",
    "no_show",
  ]),
  notes: z.string().optional(),
  reason: z.string().optional(),
});

// Update queue entry status (call, skip, hold, recall -> waiting, in_consultation, completed, no_show)
router.patch(
  "/:id/status",
  authorize("admin", "receptionist", "doctor"),
  asyncHandler(async (req, res) => {
    const body = statusActionSchema.parse(req.body);

    const result = await withTransaction(async (client) => {
      const qRes = await client.query(
        `SELECT q.*, u.email AS doctor_email, a.clinic_id
         FROM queue_entries q
         JOIN staff_users u ON u.id = q.doctor_id
         JOIN appointments a ON a.id = q.appointment_id
         WHERE q.id = $1 AND a.clinic_id = $2
         FOR UPDATE`,
        [req.params.id, req.user.clinic_id]
      );
      if (qRes.rows.length === 0) throw new AppError(404, "Queue entry not found");
      const entry = qRes.rows[0];

      if (req.user.role === "doctor" && entry.doctor_id !== req.user.id) {
        throw new AppError(403, "Doctors can only manage their own queue");
      }

      const updates = ["status = $1"];
      const params = [body.status];

      if (body.status === "called") {
        updates.push("called_at = NOW()");
      }
      if (body.status === "completed") {
        updates.push("completed_at = NOW()");
      }
      if (body.notes !== undefined) {
        params.push(body.notes);
        updates.push(`notes = $${params.length}`);
      }

      params.push(entry.id);
      const updQ = await client.query(
        `UPDATE queue_entries SET ${updates.join(", ")} WHERE id = $${params.length} RETURNING *`,
        params
      );

      // Sync appointment status appropriately
      if (body.status === "in_consultation") {
        await client.query(`UPDATE appointments SET status = 'in_consultation', updated_at = NOW() WHERE id = $1`, [entry.appointment_id]);
      } else if (body.status === "completed") {
        await client.query(`UPDATE appointments SET status = 'completed', updated_at = NOW() WHERE id = $1`, [entry.appointment_id]);
      } else if (body.status === "no_show") {
        await client.query(`UPDATE appointments SET status = 'no_show', updated_at = NOW() WHERE id = $1`, [entry.appointment_id]);
      }

      const tokenLabel = formatTokenLabel(entry.doctor_email, entry.token_number);
      const actionMap = {
        called: "queue.patient_called",
        skipped: "queue.patient_skipped",
        waiting: entry.status === "skipped" ? "queue.patient_recalled" : "queue.updated",
        on_hold: "queue.patient_on_hold",
        in_consultation: "consultation.started",
        completed: "queue.completed",
        no_show: "queue.no_show",
      };

      await logAudit(client, {
        clinicId: req.user.clinic_id,
        actorId: req.user.id,
        action: actionMap[body.status] || "queue.updated",
        entityType: "queue_entry",
        entityId: entry.id,
        oldValues: { status: entry.status },
        newValues: { status: body.status, token_label: tokenLabel },
        reason: body.reason,
      });

      return { updated: { ...updQ.rows[0], token_label: tokenLabel }, prevStatus: entry.status };
    });

    const { updated, prevStatus } = result;
    const rooms = [`ops:${req.user.clinic_id}`, `doctor:${updated.doctor_id}`];
    emitEvent(rooms, "queue:updated", updated);
    if (body.status === "called") emitEvent(rooms, "queue:patient-called", updated);
    if (body.status === "skipped") emitEvent(rooms, "queue:patient-skipped", updated);
    if (body.status === "waiting" && prevStatus === "skipped") emitEvent(rooms, "queue:patient-recalled", updated);
    if (body.status === "in_consultation") emitEvent(rooms, "consultation:started", updated);

    res.json({ success: true, entry: updated });
  })
);

// Clinical triage priority change (restricted to doctor or admin per spec!)
router.patch(
  "/:id/priority",
  authorize("doctor", "admin"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      priority: z.enum(["normal", "urgent", "emergency"]),
      reason: z.string().min(3, "Reason is required for priority change"),
    });
    const body = schema.parse(req.body);

    const existing = await query(
      `SELECT q.*, a.clinic_id FROM queue_entries q JOIN appointments a ON a.id = q.appointment_id WHERE q.id = $1 AND a.clinic_id = $2`,
      [req.params.id, req.user.clinic_id]
    );
    if (existing.rows.length === 0) throw new AppError(404, "Queue entry not found");
    const entry = existing.rows[0];
    if (req.user.role === "doctor" && entry.doctor_id !== req.user.id) {
      throw new AppError(403, "Unauthorized");
    }

    const upd = await query(
      `UPDATE queue_entries SET priority = $1 WHERE id = $2 RETURNING *`,
      [body.priority, entry.id]
    );

    await logAudit(null, {
      clinicId: req.user.clinic_id,
      actorId: req.user.id,
      action: "queue.priority_changed",
      entityType: "queue_entry",
      entityId: entry.id,
      oldValues: { priority: entry.priority },
      newValues: { priority: body.priority },
      reason: body.reason,
    });

    emitEvent([`ops:${req.user.clinic_id}`, `doctor:${entry.doctor_id}`], "queue:updated", upd.rows[0]);
    res.json({ success: true, entry: upd.rows[0] });
  })
);

export default router;
