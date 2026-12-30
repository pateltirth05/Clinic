import { formatCurrency, formatDate, formatDateTime, statusLabel } from "./format";

function openPrintWindow(title, bodyHtml) {
  const win = window.open("", "_blank", "width=840,height=900");
  if (!win) {
    window.print();
    return;
  }
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 34px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 13px;
      line-height: 1.5;
    }
    .letterhead {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f766e;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 700; color: #0f766e; letter-spacing: -0.02em; }
    .sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .doc-meta { text-align: right; font-size: 11px; color: #475569; }
    .doc-title { font-size: 14px; font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: 0.04em; }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 24px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 12px;
    }
    .info-label { color: #64748b; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
    .info-val { font-weight: 600; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th {
      text-align: left;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #475569;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      padding: 8px 10px;
    }
    td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; vertical-align: top; font-size: 12px; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #0f172a;
    }
    .pill-paid { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
    .pill-unpaid { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
    .pill-partial { background: #fffbeb; border-color: #fde68a; color: #92400e; }
    .totals {
      margin-top: 14px;
      margin-left: auto;
      width: 260px;
      font-size: 12px;
    }
    .totals-row { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals-grand { border-top: 2px solid #0f172a; margin-top: 6px; padding-top: 6px; font-weight: 700; font-size: 14px; }
    .box {
      margin-top: 16px;
      border: 1px solid #ccfbf1;
      background: #f0fdfa;
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 12px;
      color: #115e59;
    }
    .footer {
      margin-top: 40px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    .sig { text-align: right; }
    .sig-line { margin-top: 26px; border-top: 1px solid #334155; padding-top: 4px; width: 170px; margin-left: auto; text-align: center; color: #0f172a; font-weight: 600; }
    .no-print { margin-bottom: 16px; text-align: right; }
    .btn-print {
      background: #0f766e; color: #fff; border: none; border-radius: 6px;
      padding: 8px 16px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    @media print {
      .no-print { display: none !important; }
      body { padding: 12px 18px; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
  </div>
  ${bodyHtml}
</body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // user can click button manually
    }
  }, 250);
}

function letterheadHtml(docTitle, refLabel, dateStr) {
  return `
  <div class="letterhead">
    <div style="display:flex;align-items:center;gap:12px;">
      <img src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3" alt="Clinic Bundal" style="height:44px;width:44px;object-fit:contain;border-radius:8px;border:1px solid #e2e8f0;padding:2px;" />
      <div>
        <div class="brand">Clinic Bundal</div>
        <div class="sub">Multi-Specialty Outpatient Clinic & Pharmacy</div>
        <div class="sub">SG Highway, Prahlad Nagar, Ahmedabad · +91 80 4567 8900</div>
      </div>
    </div>
    <div class="doc-meta">
      <div class="doc-title">${docTitle}</div>
      <div style="margin-top:4px;">${refLabel}</div>
      <div>${dateStr}</div>
    </div>
  </div>`;
}

export function printPrescription(pr) {
  const rows = (pr.items || [])
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${it.medicine_name}</strong> ${it.strength || ""}<br/><span style="color:#64748b;font-size:11px;">${it.dosage_form || ""}</span></td>
        <td class="mono"><strong>${it.morning}-${it.afternoon}-${it.night}</strong></td>
        <td>${it.duration_days} days</td>
        <td>${it.instructions || "As directed"}</td>
        <td class="right mono">${it.quantity_prescribed}</td>
      </tr>`
    )
    .join("");

  const html = `
    ${letterheadHtml("Prescription", `Rx Ref: ${String(pr.id || "").slice(0, 8).toUpperCase()}`, formatDateTime(pr.created_at))}
    <div class="info-grid">
      <div><div class="info-label">Patient</div><div class="info-val">${pr.patient_name}</div><div>${pr.patient_phone || ""}</div></div>
      <div><div class="info-label">Doctor</div><div class="info-val">${pr.doctor_name}</div><div>${pr.specialization || ""}</div></div>
      ${pr.diagnosis ? `<div style="grid-column: span 2;"><div class="info-label">Diagnosis</div><div class="info-val">${pr.diagnosis}</div></div>` : ""}
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Medicine</th>
          <th>Timing (M-A-N)</th>
          <th>Duration</th>
          <th>Instructions</th>
          <th class="right">Qty</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="6" style="text-align:center;color:#64748b;">No medicines listed.</td></tr>`}</tbody>
    </table>
    ${pr.treatment_plan ? `<div class="box"><strong>Advice / Treatment Plan:</strong> ${pr.treatment_plan}</div>` : ""}
    ${pr.follow_up_date ? `<div class="box"><strong>Next Follow-Up Visit:</strong> Please return on <strong>${formatDate(pr.follow_up_date)}</strong></div>` : ""}
    <div class="footer">
      <div>Printed from Clinic Bundal ERP · Wishing you a speedy recovery.</div>
      <div class="sig"><div class="sig-line">${pr.doctor_name}</div></div>
    </div>`;

  openPrintWindow(`Prescription - ${pr.patient_name}`, html);
}

export function printInvoice(inv, paidOverride = null) {
  const total = Number(inv.total_amount || 0);
  const paid = paidOverride !== null ? Number(paidOverride) : Number(inv.paid_amount || 0);
  const balance = Math.max(0, total - paid);
  const status = balance <= 0 ? "paid" : paid > 0 ? "partially_paid" : "unpaid";
  const pillClass = status === "paid" ? "pill-paid" : status === "partially_paid" ? "pill-partial" : "pill-unpaid";

  const rows = (inv.items || [])
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${it.description}</td>
        <td class="right mono">${it.quantity}</td>
        <td class="right mono">${formatCurrency(it.unit_price)}</td>
        <td class="right mono"><strong>${formatCurrency(it.total_price)}</strong></td>
      </tr>`
    )
    .join("");

  const html = `
    ${letterheadHtml(`${statusLabel(inv.invoice_type)} Receipt`, `Invoice: <strong class="mono">${inv.invoice_number}</strong>`, formatDateTime(inv.issued_at))}
    <div class="info-grid">
      <div><div class="info-label">Billed To</div><div class="info-val">${inv.patient_name}</div><div>${inv.patient_phone || ""}</div></div>
      <div style="text-align:right;"><div class="info-label">Payment Status</div><div style="margin-top:4px;"><span class="pill ${pillClass}">${statusLabel(status)}</span></div></div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:32px;">#</th>
          <th>Description</th>
          <th class="right">Qty</th>
          <th class="right">Unit Price</th>
          <th class="right">Amount</th>
        </tr>
      </thead>
      <tbody>${rows || `<tr><td colspan="5">${statusLabel(inv.invoice_type)} charges</td></tr>`}</tbody>
    </table>
    <div class="totals">
      <div class="totals-row"><span>Subtotal</span><span class="mono">${formatCurrency(inv.subtotal ?? total)}</span></div>
      ${Number(inv.discount || 0) > 0 ? `<div class="totals-row"><span>Discount</span><span class="mono">-${formatCurrency(inv.discount)}</span></div>` : ""}
      ${Number(inv.tax_amount || 0) > 0 ? `<div class="totals-row"><span>Tax</span><span class="mono">${formatCurrency(inv.tax_amount)}</span></div>` : ""}
      <div class="totals-row totals-grand"><span>Total</span><span class="mono">${formatCurrency(total)}</span></div>
      <div class="totals-row" style="color:#065f46;"><span>Amount Paid</span><span class="mono">${formatCurrency(paid)}</span></div>
      <div class="totals-row" style="color:${balance > 0 ? "#991b1b" : "#065f46"};font-weight:600;"><span>Balance Due</span><span class="mono">${formatCurrency(balance)}</span></div>
    </div>
    <div class="footer">
      <div>Thank you for choosing Clinic Bundal.</div>
      <div class="sig"><div class="sig-line">Authorized Signatory</div></div>
    </div>`;

  openPrintWindow(`Invoice ${inv.invoice_number}`, html);
}
