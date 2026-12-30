import { query } from "../config/db.js";
import { asyncHandler } from "../utils/errors.js";
import { todayISO } from "../utils/helpers.js";

export const getDashboardStats = asyncHandler(async (req, res) => {
  const clinicId = req.user.clinic_id;
  const today = todayISO();
  const role = req.user.role;
  const doctorScope = role === "doctor" ? req.user.id : null;

  const dayStart = `${today}T00:00:00+05:30`;
  const dayEnd = `${today}T23:59:59+05:30`;

  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(tomorrowDate);
  const tomorrowISO = `${tomorrowParts.find((p) => p.type === "year")?.value}-${tomorrowParts.find((p) => p.type === "month")?.value}-${tomorrowParts.find((p) => p.type === "day")?.value}`;
  const tmrStart = `${tomorrowISO}T00:00:00+05:30`;
  const tmrEnd = `${tomorrowISO}T23:59:59+05:30`;

  const [
    patientsRes,
    todayApptsRes,
    queueStatsRes,
    doctorsRes,
    revenueRes,
    lowStockRes,
    expiringRes,
    rxPendingRes,
    labPendingRes,
    recentAuditRes,
    statusDistRes,
    dailyRevRes,
    apptTrendRes,
    pharmacyTodayRes,
    lowStockListRes,
    expiringListRes,
    doctorStatsRes,
    doctorUpcomingRes,
  ] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM patients WHERE clinic_id = $1`, [clinicId]),
    query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
              COUNT(*) FILTER (WHERE status = 'checked_in')::int AS checked_in,
              COUNT(*) FILTER (WHERE status = 'in_consultation')::int AS in_consultation,
              COUNT(*) FILTER (WHERE status IN ('booked','confirmed'))::int AS upcoming,
              COUNT(*) FILTER (WHERE status = 'no_show')::int AS no_show
       FROM appointments
       WHERE clinic_id = $1 AND starts_at >= $2::timestamptz AND starts_at <= $3::timestamptz
         ${doctorScope ? "AND doctor_id = $4" : ""}`,
      doctorScope ? [clinicId, dayStart, dayEnd, doctorScope] : [clinicId, dayStart, dayEnd]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE q.status = 'waiting')::int AS waiting,
              COUNT(*) FILTER (WHERE q.status = 'called')::int AS called,
              COUNT(*) FILTER (WHERE q.status = 'in_consultation')::int AS in_consultation,
              COUNT(*) FILTER (WHERE q.status = 'skipped')::int AS skipped,
              COUNT(*) FILTER (WHERE q.status = 'completed')::int AS completed
       FROM queue_entries q
       JOIN appointments a ON a.id = q.appointment_id
       WHERE a.clinic_id = $1 AND q.queue_date = $2
         ${doctorScope ? "AND q.doctor_id = $3" : ""}`,
      doctorScope ? [clinicId, today, doctorScope] : [clinicId, today]
    ),
    query(
      `SELECT u.id, u.full_name, dp.specialization, dp.is_available, dp.consultation_fee,
              (SELECT COUNT(*)::int FROM appointments a WHERE a.doctor_id = u.id AND a.starts_at >= $2::timestamptz AND a.starts_at <= $3::timestamptz) AS today_count,
              (SELECT COUNT(*)::int FROM queue_entries q WHERE q.doctor_id = u.id AND q.queue_date = $4 AND q.status = 'waiting') AS waiting_count
       FROM staff_users u
       JOIN doctor_profiles dp ON dp.staff_id = u.id
       WHERE u.clinic_id = $1 AND u.role = 'doctor' AND u.is_active = TRUE
       ORDER BY u.full_name ASC`,
      [clinicId, dayStart, dayEnd, today]
    ),
    query(
      `SELECT invoice_type,
              COALESCE(SUM(total_amount), 0)::numeric AS billed,
              COALESCE(SUM((SELECT COALESCE(SUM(pm.amount), 0) FROM payments pm WHERE pm.invoice_id = i.id AND pm.status = 'completed')), 0)::numeric AS collected
       FROM invoices i
       WHERE i.clinic_id = $1 AND i.status != 'cancelled'
       GROUP BY invoice_type`,
      [clinicId]
    ),
    query(
      `SELECT COUNT(*)::int AS cnt FROM (
         SELECT m.id, m.reorder_level,
                COALESCE(SUM(mb.quantity_available) FILTER (WHERE mb.expiry_date >= CURRENT_DATE), 0) AS qty
         FROM medicines m
         LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
         WHERE m.clinic_id = $1 AND m.is_active = TRUE
         GROUP BY m.id, m.reorder_level
       ) sub WHERE sub.qty <= sub.reorder_level`,
      [clinicId]
    ),
    query(
      `SELECT COUNT(*)::int AS cnt FROM medicine_batches
       WHERE clinic_id = $1 AND quantity_available > 0 AND expiry_date <= CURRENT_DATE + INTERVAL '45 days'`,
      [clinicId]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE pr.status = 'pending')::int AS pending,
              COUNT(*) FILTER (WHERE pr.status = 'partially_dispensed')::int AS partial,
              COUNT(*) FILTER (WHERE pr.status = 'dispensed')::int AS dispensed
       FROM prescriptions pr JOIN patients p ON p.id = pr.patient_id WHERE p.clinic_id = $1`,
      [clinicId]
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE status = 'ordered')::int AS ordered,
              COUNT(*) FILTER (WHERE status = 'sample_collected')::int AS sample_collected,
              COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
              COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
       FROM lab_orders WHERE clinic_id = $1`,
      [clinicId]
    ),
    query(
      `SELECT al.id, al.action, al.entity_type, al.reason, al.created_at, u.full_name AS actor_name, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN staff_users u ON u.id = al.actor_id
       WHERE al.clinic_id = $1
       ORDER BY al.created_at DESC LIMIT 8`,
      [clinicId]
    ),
    query(
      `SELECT status, COUNT(*)::int AS count FROM appointments WHERE clinic_id = $1 ${doctorScope ? "AND doctor_id = $2" : ""} GROUP BY status`,
      doctorScope ? [clinicId, doctorScope] : [clinicId]
    ),
    query(
      `SELECT TO_CHAR(i.issued_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
              i.invoice_type,
              COALESCE(SUM(i.total_amount), 0)::numeric AS amount
       FROM invoices i
       WHERE i.clinic_id = $1 AND i.issued_at >= NOW() - INTERVAL '7 days' AND i.status != 'cancelled'
       GROUP BY day, i.invoice_type
       ORDER BY day ASC`,
      [clinicId]
    ),
    query(
      `SELECT TO_CHAR(starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS count
       FROM appointments
       WHERE clinic_id = $1 AND starts_at >= NOW() - INTERVAL '7 days'
       GROUP BY day
       ORDER BY day ASC`,
      [clinicId]
    ),
    query(
      `SELECT COALESCE(SUM(i.total_amount), 0)::numeric AS today_billed,
              COALESCE(SUM((SELECT COALESCE(SUM(pm.amount), 0) FROM payments pm WHERE pm.invoice_id = i.id AND pm.status = 'completed')), 0)::numeric AS today_collected,
              COUNT(*) FILTER (WHERE i.status IN ('unpaid','partially_paid'))::int AS unpaid_invoices
       FROM invoices i
       WHERE i.clinic_id = $1 AND i.invoice_type = 'pharmacy' AND i.status != 'cancelled'
         AND i.issued_at >= $2::timestamptz AND i.issued_at <= $3::timestamptz`,
      [clinicId, dayStart, dayEnd]
    ),
    query(
      `SELECT m.id, m.name, m.strength, m.reorder_level,
              COALESCE(SUM(mb.quantity_available) FILTER (WHERE mb.expiry_date >= CURRENT_DATE), 0)::int AS available_stock
       FROM medicines m
       LEFT JOIN medicine_batches mb ON mb.medicine_id = m.id
       WHERE m.clinic_id = $1 AND m.is_active = TRUE
       GROUP BY m.id, m.name, m.strength, m.reorder_level
       HAVING COALESCE(SUM(mb.quantity_available) FILTER (WHERE mb.expiry_date >= CURRENT_DATE), 0) <= m.reorder_level
       ORDER BY available_stock ASC LIMIT 6`,
      [clinicId]
    ),
    query(
      `SELECT mb.id, mb.batch_number, mb.expiry_date, mb.quantity_available, m.name AS medicine_name, m.strength
       FROM medicine_batches mb
       JOIN medicines m ON m.id = mb.medicine_id
       WHERE mb.clinic_id = $1 AND mb.quantity_available > 0 AND mb.expiry_date <= CURRENT_DATE + INTERVAL '45 days'
       ORDER BY mb.expiry_date ASC LIMIT 6`,
      [clinicId]
    ),
    doctorScope
      ? query(
          `SELECT
             (SELECT COUNT(*)::int FROM appointments WHERE doctor_id = $1 AND starts_at >= $2::timestamptz AND starts_at <= $3::timestamptz AND status != 'cancelled') AS tomorrow_count,
             (SELECT COUNT(*)::int FROM consultations WHERE doctor_id = $1 AND status = 'completed') AS total_consultations,
             (SELECT COUNT(DISTINCT patient_id)::int FROM appointments WHERE doctor_id = $1) AS unique_patients,
             (SELECT COUNT(*)::int FROM prescriptions WHERE doctor_id = $1) AS total_prescriptions,
             (SELECT COUNT(*)::int FROM lab_reports lr JOIN lab_order_items loi ON loi.id = lr.lab_order_item_id JOIN lab_orders lo ON lo.id = loi.lab_order_id WHERE lo.doctor_id = $1 AND lr.status = 'pending_review') AS pending_lab_reviews,
             (SELECT COALESCE(SUM(i.total_amount), 0)::numeric FROM invoices i JOIN consultations c ON c.id = i.consultation_id WHERE c.doctor_id = $1 AND i.invoice_type = 'consultation' AND i.status != 'cancelled') AS total_billed,
             (SELECT COALESCE(SUM(pm.amount), 0)::numeric FROM payments pm JOIN invoices i ON i.id = pm.invoice_id JOIN consultations c ON c.id = i.consultation_id WHERE c.doctor_id = $1 AND i.invoice_type = 'consultation' AND pm.status = 'completed') AS total_collected`,
          [doctorScope, tmrStart, tmrEnd]
        )
      : Promise.resolve({ rows: [null] }),
    doctorScope
      ? query(
          `SELECT a.id, a.starts_at, a.status, a.reason, a.appointment_type, p.full_name AS patient_name, p.phone AS patient_phone
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
           WHERE a.doctor_id = $1
             AND a.starts_at >= $2::timestamptz
             AND a.status IN ('booked', 'confirmed', 'checked_in', 'in_consultation')
           ORDER BY a.starts_at ASC
           LIMIT 6`,
          [doctorScope, dayStart]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const revMap = {
    consultation: { billed: 0, collected: 0 },
    pharmacy: { billed: 0, collected: 0 },
    lab: { billed: 0, collected: 0 },
  };
  for (const r of revenueRes.rows) {
    revMap[r.invoice_type] = { billed: Number(r.billed), collected: Number(r.collected) };
  }
  const totalBilled = revMap.consultation.billed + revMap.pharmacy.billed + revMap.lab.billed;
  const totalCollected = revMap.consultation.collected + revMap.pharmacy.collected + revMap.lab.collected;

  const revByDayObj = {};
  for (const r of dailyRevRes.rows) {
    if (!revByDayObj[r.day]) revByDayObj[r.day] = { day: r.day.slice(5), consultation: 0, pharmacy: 0, lab: 0 };
    revByDayObj[r.day][r.invoice_type] = Number(r.amount);
  }

  res.json({
    success: true,
    stats: {
      totalPatients: patientsRes.rows[0]?.total || 0,
      todayAppointments: todayApptsRes.rows[0],
      queue: queueStatsRes.rows[0],
      doctors: doctorsRes.rows,
      revenue: {
        consultation: revMap.consultation,
        pharmacy: revMap.pharmacy,
        lab: revMap.lab,
        totalBilled,
        totalCollected,
        outstanding: Math.max(0, totalBilled - totalCollected),
      },
      lowStockCount: lowStockRes.rows[0]?.cnt || 0,
      expiringSoonCount: expiringRes.rows[0]?.cnt || 0,
      prescriptions: rxPendingRes.rows[0],
      labOrders: labPendingRes.rows[0],
      pharmacyToday: {
        billed: Number(pharmacyTodayRes.rows[0]?.today_billed || 0),
        collected: Number(pharmacyTodayRes.rows[0]?.today_collected || 0),
        unpaidInvoices: pharmacyTodayRes.rows[0]?.unpaid_invoices || 0,
      },
      lowStockItems: lowStockListRes.rows,
      expiringBatches: expiringListRes.rows,
      doctorStats: doctorStatsRes.rows[0]
        ? {
            tomorrowCount: doctorStatsRes.rows[0].tomorrow_count || 0,
            totalConsultations: doctorStatsRes.rows[0].total_consultations || 0,
            uniquePatients: doctorStatsRes.rows[0].unique_patients || 0,
            totalPrescriptions: doctorStatsRes.rows[0].total_prescriptions || 0,
            pendingLabReviews: doctorStatsRes.rows[0].pending_lab_reviews || 0,
            billed: Number(doctorStatsRes.rows[0].total_billed || 0),
            collected: Number(doctorStatsRes.rows[0].total_collected || 0),
            upcomingAppointments: doctorUpcomingRes.rows,
          }
        : null,
      recentActivity: recentAuditRes.rows,
      charts: {
        statusDistribution: statusDistRes.rows,
        dailyRevenue: Object.values(revByDayObj),
        appointmentTrend: apptTrendRes.rows.map((r) => ({ day: r.day.slice(5), count: r.count })),
      },
    },
  });
});
