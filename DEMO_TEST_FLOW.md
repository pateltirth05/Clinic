# Clinic Bundal — End-to-End Test Flow Guide

This guide walks you through testing the complete **Clinic Bundal** patient journey from public booking to billing, pharmacy dispensing, laboratory reports, and admin analytics using realistic sample data.

---

## Demo Accounts

All seeded staff accounts use the password: **`BundalDemo@123`**

| Role | Email | What They Can Do |
|---|---|---|
| **Admin** | `admin@clinicbundal.com` | Full clinic access, add doctors & staff, view all revenue, audit logs, settings |
| **Receptionist** | `reception@gmail.com` | Manage all doctors' appointments, check in patients, live queue, collect **consultation fees only** |
| **Doctor 1** (General Physician) | `doctor1@gmail.com` | Only own appointments/queue, consultations, prescriptions, lab orders |
| **Doctor 2** (Dermatologist) | `doctor2@gmail.com` | Only own appointments/queue, consultations, prescriptions, lab orders |
| **Doctor 3** (Cardiologist) | `doctor3@gmail.com` | Only own appointments/queue, consultations, prescriptions, lab orders |
| **Pharmacist** | `pharmacy@gmail.com` | Prescriptions, FEFO dispensing, inventory batches, POs, collect **pharmacy bills only** |
| **Lab Technician** | `lab@gmail.com` | Lab orders, sample collection, report upload + AI summary, collect **lab bills only** |
| **Accountant** | `accountant@gmail.com` | All invoices, payments, refunds, expenses, department revenue summary |

---

## Step 1: Public Patient Booking (No Login Required)

1. Open `http://localhost:5173/`
2. Filter doctors by specialty (e.g., **General Physician**, **Dermatologist**, **Cardiologist**).
3. Click **Book Appointment** on **Dr. Aarav Mehta**.
4. Click **Tomorrow** and select an available slot (e.g., `10:30`).
5. Fill in sample patient details:
   - **Full Name:** `Aarohi Deshpande`
   - **Mobile Number:** `9876543210`
   - **Age:** `29`
   - **Gender:** `Female`
   - **Reason:** `Fever and sore throat for 2 days`
6. Click **Confirm Appointment**.
7. **Expected result:**
   - You get a unique Booking Reference (`CB-XXXXXXXX`).
   - Status is `BOOKED` (no queue token yet — tokens are generated only at check-in).
   - Click **Track Appointment Live** (`/track/:token`) to verify the public tracking page works without login.

### Conflict Check Test
- Try booking **Dr. Aarav Mehta** at the **exact same date & time slot** again.
- **Expected result:** The slot is disabled/unavailable in the UI, and the PostgreSQL GiST exclusion constraint also rejects any overlapping booking with HTTP `409 SLOT_CONFLICT`.

---

## Step 2: Central Reception Check-In & Queue Management

1. Go to `http://localhost:5173/login` and sign in as **`reception@gmail.com`**.
2. Check the **Overview** dashboard:
   - Shows today's appointments, waiting queue, completed visits, registered patients, and **Consultation Billed / Collected / Pending** (no pharmacy stock warnings).
3. Open **Appointments**:
   - Switch between **Today**, **Tomorrow**, and **All Dates** — confirm `Aarohi Deshpande` appears under **Tomorrow**.
   - Filter by **Dr. Aarav Mehta**, **Dr. Priya Nair**, **Dr. Rohan Kulkarni**, or **All Doctors**.
4. Click **New / Walk-in Appointment** to test a walk-in patient for **Today**:
   - **Doctor:** Dr. Aarav Mehta
   - **Date:** Today, pick any available slot
   - **Patient Name:** `Vikramaditya Rao`
   - **Mobile:** `9876509999`
   - **Reason:** `Seasonal cold`
   - Check **"Check in immediately and generate queue token"** → Submit.
5. **Expected result:**
   - Token generated (e.g., `A-005`).
   - Open **Reception Queue** → `Vikramaditya Rao` appears in **Waiting**.
6. Test queue actions:
   - Click **Call** → moves to **Called**.
   - Click **Skip** → moves to **Skipped** (token is preserved, not deleted).
   - Click **Recall** → moves back to **Waiting** with the **same token** (no duplicate token!).

---

## Step 3: Doctor Scoping & Fast Consultation

1. Click **Sign Out** in the sidebar profile footer.
2. Log in as **Dr. Aarav Mehta** (`doctor1@gmail.com`).
3. Open **Appointments** → confirm you only see Dr. Aarav's appointments (never Dr. Priya's or Dr. Rohan's).
4. Open **Consultations** and click `Vikramaditya Rao` under **Today's Active Queue**.
5. Test the **1-Click Consultation Workflow**:
   - Tap **URTI / Cough** under **1-Click Fill** (auto-fills complaint, symptoms, diagnosis, treatment plan, medicines `Cetirizine` & `Paracetamol`, and follow-up date).
   - Optionally check a lab test like **Complete Blood Count (CBC)**.
   - Click **Complete Consultation & Send to Pharmacy**.
6. **Expected result:**
   - Consultation saved as `completed`.
   - Prescription created as `pending` (**stock is NOT deducted yet**).
   - Unpaid **consultation invoice** generated automatically.
   - Lab order created (if selected).

### Privacy Check
- Sign out and log in as **Dr. Priya Nair** (`doctor2@gmail.com`).
- Confirm Dr. Priya **cannot** see `Vikramaditya Rao` or any of Dr. Aarav's appointments.

---

## Step 4: Pharmacy Inventory, POs, FEFO Dispensing & WhatsApp Rx

1. Sign out and log in as **`pharmacy@gmail.com`**.
2. Check **Overview** dashboard:
   - Shows Pending Prescriptions, Completed Dispensings, Low-Stock Medicines, Expiring Within 45d, **Total Pharmacy Sales**, **Total Paid (Collected)**, **Remaining / Pending**, plus low-stock and near-expiry lists.
3. Open **Pharmacy**:
   - Confirm `Vikramaditya Rao`'s prescription appears under **New Prescription**.
   - Click **WA** to preview the formatted **Prescription & Follow-up WhatsApp message** (`1-0-1`, meal timing, duration, and next visit date).
   - Click **Dispense** → review unexpired available stock → click **Confirm Dispense & Create Invoice**.
4. **Expected result:**
   - Prescription moves to **Dispensed** (or **Partially Dispensed** if you entered a smaller quantity).
   - Stock is deducted from the **earliest-expiring unexpired batch (FEFO)**.
   - A new **unpaid pharmacy invoice** is created.
5. Open **Inventory (FEFO)**:
   - Check the **Stock Movements** tab — confirm the `-qty` dispensing movement is logged.
   - Try **Add Medicine** with an optional opening stock batch, or click **Add Stock** on any existing medicine.
6. Open **Purchases**:
   - Click **New Purchase Order**, create a PO, then click **Receive Goods** to auto-create medicine batches and `+qty` stock movements.

---

## Step 5: Role-Scoped Billing & WhatsApp Payment Receipt

### Pharmacy Billing Test
1. While logged in as **`pharmacy@gmail.com`**, open **Billing & Payments**.
2. **Expected result:**
   - Page title is **Pharmacy Billing**.
   - **Only pharmacy invoices** are visible (no consultation or lab invoices).
   - KPI cards show Total Billed, Total Collected, and Remaining Balance for **Pharmacy only**.
3. Click **Collect** on `Vikramaditya Rao`'s invoice:
   - First test a **partial payment** (e.g., half the amount via `UPI`) → status becomes `partially_paid`.
   - Click **Collect** again for the remaining balance → status becomes `paid`.
   - Click **Send Receipt to Patient WhatsApp** to verify the formatted receipt link.

### Reception Billing Test
1. Sign out and log in as **`reception@gmail.com`**.
2. Open **Billing & Payments**.
3. **Expected result:**
   - Page title is **Consultation Billing**.
   - **Only consultation invoices** are visible (no pharmacy or lab invoices).
   - Collect a consultation fee → verify the **WhatsApp** receipt button appears.

---

## Step 6: Laboratory Workflow

1. Sign out and log in as **`lab@gmail.com`**.
2. Open **Laboratory** → find a pending order (`ordered`).
3. Click **Collect Sample** → sample barcode ID (`SMP-2026-...`) is assigned.
4. Click **Upload Report** → enter a summary and parameters (format: `test|value|unit|range|flag`), e.g.:
   ```text
   WBC|12.8|x10^3/uL|4.5-11.0|high
   Hemoglobin|13.4|g/dL|12.0-16.0|normal
   ```
5. Click **Save Report & Generate AI Summary**.
6. **Expected result:**
   - Informational AI summary highlights the `HIGH` WBC value without diagnosing.
   - An **unpaid lab invoice** is generated automatically.
   - Open **Billing & Payments** as `lab@gmail.com` → confirm **only lab invoices** appear.

---

## Step 7: Admin Management & Final Verification

1. Sign out and log in as **`admin@clinicbundal.com`**.
2. Check **Overview**:
   - All department revenues (**Consultation**, **Pharmacy**, **Laboratory**) are displayed separately.
   - Charts reflect your new appointments and invoices.
3. Open **Doctors & Schedules** → test **Add New Doctor** (gets a default Mon–Sat 09:00–17:00 schedule automatically).
4. Open **Employees** → test **Add Staff Member** (can add Receptionist, Pharmacist, Doctor, Lab Technician, Accountant, or Admin).
5. Open **Audit Logs** → confirm all actions (login, booking, check-in, skip, recall, consultation, dispensing, payment, report upload) were recorded chronologically.
