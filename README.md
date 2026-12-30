# Clinic Bundal — Connected Healthcare ERP

**Clinic Bundal** is a full-stack clinic management ERP that connects patients, receptionists, doctors, pharmacists, laboratory technicians, accountants, and administrators on a single real-time platform.

## Patient Journey

`Discover Doctor → Book Appointment (no login) → Reception Check-In → Queue Token → Doctor Consultation → Prescription → Pharmacy Dispensing (FEFO) → Invoice & Payment → WhatsApp Receipt / Rx Care Plan → Follow-up`

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, shadcn/ui, Lucide Icons, React Router, Axios, TanStack Query, Recharts, Socket.IO Client, Sonner
- **Backend:** Node.js, Express 5 (ES Modules), PostgreSQL (`pg`), Socket.IO, JWT Authentication, bcrypt, Zod
- **Database:** PostgreSQL / Neon DB (35 relational tables with foreign keys, transactional locking, and GiST overlap prevention)

---

## Key Features

- **Public Patient Booking Portal (`/`)** — Browse specialists, view real-time available slots, book without creating an account, and receive a secure live tracking link (`/track/:token`).
- **Central Reception & Live Queue** — Manage all doctors from one dashboard, filter by date/doctor, prevent overlapping bookings at the database level, check patients in with atomic token numbers (`A-001`, `B-001`, `C-001`), and manage Waiting / Called / On Hold / Skipped / In Consultation / Completed stages.
- **Doctor Consultation Workspace** — Strictly scoped to each doctor’s own appointments and queue. Includes **1-click clinical templates**, quick diagnosis chips, common medicine quick-add, `1-0-1` dosage & duration pills, lab test orders, and quick follow-up scheduling.
- **Pharmacy & Batch Inventory (FEFO)** — Medicine catalogue, batch-based stock with First-Expiry-First-Out deduction, low-stock & near-expiry alerts, stock movement ledger, supplier & purchase order management, partial dispensing, and automatic unpaid pharmacy invoice generation.
- **Laboratory Module** — Test catalogue, sample collection with barcode IDs, report uploads with informational AI-assisted explanations, and doctor review workflow.
- **Billing & Department Finance** — Separate revenue tracking for **Consultation**, **Pharmacy**, and **Laboratory**, partial payments, refunds, clinic expenses, and net revenue summary.
- **WhatsApp Sharing** — One-click formatted **Payment Receipt** sharing after collecting payment, plus **Prescription & Follow-up** sharing with `1-0-1` timings, meal instructions, and next visit date.
- **Admin Management** — Add new doctors (with default Mon–Sat schedules), staff directory, daily attendance, audit logs, clinic settings, notifications, and live Socket.IO sync.

---

## Project Structure

```text
ClinicERP/
├── client/                 # React + Vite frontend
│   ├── src/
│   │   ├── components/     # AppShell, UI helpers, shadcn/ui components
│   │   ├── context/        # AuthContext & SocketContext
│   │   ├── lib/            # Axios API client, formatting & WhatsApp helpers
│   │   └── pages/          # Public booking portal & ERP workspace pages
│   └── .env.example
├── server/                 # Node.js + Express backend
│   ├── src/
│   │   ├── config/         # PostgreSQL Pool & transaction helper
│   │   ├── database/       # schema.sql, initDb.js, seed.js
│   │   ├── middleware/     # JWT auth, RBAC, error handler
│   │   ├── routes/         # Modular REST API routes
│   │   ├── sockets/        # Authenticated Socket.IO setup
│   │   └── utils/          # Audit logger, notifications, helpers
│   └── .env.example
└── .gitignore
```

---

## Getting Started

### 1. Clone & install dependencies

```bash
cd server
npm install

cd ../client
npm install
```

### 2. Configure environment variables

Copy the example files and fill in your PostgreSQL (or Neon DB) connection string and a strong `JWT_SECRET`:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

> **Security:** Never commit `.env` files to GitHub. They are already ignored in `.gitignore`.

### 3. Initialize database schema & seed demo data

```bash
cd server
node src/database/initDb.js
node src/database/seed.js
```

Both scripts are safe to run again without duplicating existing data.

### 4. Start the application

Open two terminals:

```bash
# Terminal 1 — Backend (http://localhost:5000)
cd server
npm run dev
```

```bash
# Terminal 2 — Frontend (http://localhost:5173)
cd client
npm run dev
```

---

## Demo Staff Accounts

All seeded demo accounts use the password: **`BundalDemo@123`**

| Role | Email |
|---|---|
| Admin | `admin@clinicbundal.com` |
| Receptionist | `reception@gmail.com` |
| Doctor 1 (General Physician) | `doctor1@gmail.com` |
| Doctor 2 (Dermatologist) | `doctor2@gmail.com` |
| Doctor 3 (Cardiologist) | `doctor3@gmail.com` |
| Pharmacist | `pharmacy@gmail.com` |
| Lab Technician | `lab@gmail.com` |
| Accountant | `accountant@gmail.com` |

---

## License

Built for demonstration and clinic ERP workflow evaluation.
