# Clinic Bundal — Codebase & Architecture Guide

This document explains how **Clinic Bundal** is structured, what each file does, the tech stack and patterns used, and how data flows from the browser to PostgreSQL and back in real time.

---

## 1. High-Level Architecture

```text
Browser (React 19 + Vite + Tailwind v4 + TanStack Query)
   │
   ├── REST API (Axios + JWT Bearer token) ──► Express 5 Server (Node.js ES Modules)
   │                                              │
   └── Real-time WebSocket (Socket.IO Client) ◄── Socket.IO Server (authenticated rooms)
                                                  │
                                                  ▼
                                         PostgreSQL / Neon DB
                                         (35 tables, GiST overlap lock, transactions)
```

### Core Architectural Principles
- **PostgreSQL is the single source of truth.** Socket.IO never stores data — it only notifies connected clients to refetch fresh database state after a committed transaction.
- **Strict backend authorization.** Frontend role menus are for UX only. Every API route verifies JWT identity (`authenticate`), role (`authorize(...)`), doctor scoping (`doctor_id = req.user.id`), and billing department scope (`receptionist` → consultation, `pharmacist` → pharmacy, `lab_technician` → lab).
- **Transactional integrity.** Multi-table operations (check-in token generation, completing a consultation, FEFO pharmacy dispensing, receiving POs, recording payments/refunds) run inside `withTransaction(...)` so partial failures always roll back cleanly.

---

## 2. Backend (`/server`)

| File | Responsibility |
|---|---|
| `server/src/server.js` | Entry point. Creates HTTP server, attaches Socket.IO, tests Neon PostgreSQL connection, and listens on `PORT` (default `5000`). |
| `server/src/app.js` | Configures Express 5 app with `helmet`, `cors`, `cookie-parser`, JSON parsing, mounts all `/api/*` routers, 404 handler, and global `errorHandler`. |
| `server/src/config/db.js` | Creates the `pg` connection pool (auto-enables SSL for Neon DB) and exports `query()` and `withTransaction()`. |
| `server/src/database/schema.sql` | Full PostgreSQL schema (35 tables): clinics, staff, doctors, schedules, patients, appointments (with GiST `no_overlapping_doctor_appointments` constraint), queue entries, consultations, medicines, batches, stock movements, suppliers, purchase orders, prescriptions, dispensings, lab tests/orders/samples/reports, invoices, payments, refunds, expenses, attendance, notifications, and audit logs. |
| `server/src/database/initDb.js` | Reads and executes `schema.sql` against PostgreSQL safely (`IF NOT EXISTS`). |
| `server/src/database/seed.js` | Idempotent seed script creating 1 clinic, 8 demo staff users (bcrypt hashed), 3 doctors with schedules, 25 patients, 32 medicines with FEFO batches, suppliers, POs, lab tests, 21 appointments, queue entries, consultations, prescriptions, invoices, payments, expenses, notifications, and audit logs. |
| `server/src/middleware/auth.js` | `authenticate` validates JWT from `Authorization` header or cookie and loads active user from DB; `authorize(...roles)` enforces RBAC. |
| `server/src/middleware/errorHandler.js` | Converts `AppError`, `ZodError`, and PostgreSQL error codes (`23P01` slot conflict, `23505` duplicate, `23514` constraint) into clean JSON responses. |
| `server/src/sockets/index.js` | Initializes Socket.IO with JWT authentication. Joins clients to scoped rooms (`clinic:<id>`, `role:<id>:<role>`, `doctor:<id>`, `ops:<id>`, `user:<id>`). Exports `emitEvent()`. |
| `server/src/utils/errors.js` | `AppError` class and `asyncHandler` wrapper for Express routes. |
| `server/src/utils/helpers.js` | Token generation (`createTrackingToken`, `sha256`), invoice numbering (`nextInvoiceNumber`), queue token labels (`A-001`, `B-001`), and IST date helper (`todayISO`). |
| `server/src/utils/audit.js` | `logAudit()` inserts immutable records into `audit_logs`. |
| `server/src/utils/notify.js` | `createNotification()` saves in-app notifications and emits real-time `notification:created` events. |

### Backend API Routes (`server/src/routes/`)

| File | Base Path | Key Endpoints |
|---|---|---|
| `health.route.js` | `/api/health` | Health check endpoint |
| `auth.route.js` | `/api/auth` | `POST /login`, `GET /me`, `POST /logout` |
| `public.route.js` | `/api/public` | No-login clinic info, doctor directory, available slot calculator, `POST /appointments`, and secure `GET /track/:token` |
| `doctors.route.js` | `/api/doctors` | List doctors with schedules/exceptions, slots, toggle availability, update weekly schedules, create/delete leave exceptions |
| `patients.route.js` | `/api/patients` | Search/list patients, create (with duplicate phone check), update, full patient 360° record (visits, Rx, labs, invoices) |
| `appointments.route.js` | `/api/appointments` | Doctor-scoped appointment list, create walk-in/staff booking (optional instant check-in), atomic token check-in (`pg_advisory_xact_lock`), update/cancel |
| `queue.route.js` | `/api/queue` | Live doctor-wise queue, status transitions (call/skip/hold/recall/complete), clinical triage priority changes (doctor/admin only) |
| `consultations.route.js` | `/api/consultations` | List/start consultation, patient history detail, transactional `POST /:id/complete` (saves consultation + prescription + lab order + unpaid consultation invoice; uses `FOR UPDATE OF c` to lock only the consultation row) |
| `prescriptions.route.js` | `/api/prescriptions` | List/view prescriptions with immutable medicine snapshot, live unexpired stock count, diagnosis, `follow_up_date`, and `treatment_plan` |
| `pharmacy.route.js` | `/api/pharmacy` | Categories, medicines CRUD, FEFO batch inventory, stock movement ledger, suppliers, purchase orders, `POST /purchases/:id/receive`, and transactional FEFO `POST /dispense` |
| `lab.route.js` | `/api/lab` | Lab test catalogue, orders, sample collection with barcode code, report upload with informational AI range-flagging explanation, doctor review |
| `billing.route.js` | `/api/billing` | Role-scoped invoices (`ROLE_INVOICE_SCOPE`), partial/full payments with overpayment protection, refunds, clinic expenses, separated department revenue summary |
| `dashboard.route.js` | `/api/dashboard` | Live PostgreSQL KPIs, role-specific aggregates (including pharmacy today stats, low-stock items, expiring batches), Recharts series, recent audit activity |
| `management.route.js` | `/api/management` | Staff directory, `POST /staff` (admin-only; auto-assigns Mon–Sat default schedule when creating a doctor), attendance tracking, notifications, audit logs, clinic settings |

---

## 3. Frontend (`/client`)

| File | Responsibility |
|---|---|
| `client/index.html` | HTML entry point with title `Clinic Bundal — Connected Healthcare ERP`. |
| `client/src/index.css` | Tailwind CSS v4 theme tokens, Geist typography, subtle healthcare ERP palette (teal primary, slate neutrals), tabular numbers, scrollbar styling. |
| `client/src/main.jsx` | Mounts React root. |
| `client/src/App.jsx` | Configures `QueryClientProvider`, `AuthProvider`, `SocketProvider`, `BrowserRouter`, public vs protected routes, and `Toaster`. |
| `client/src/lib/api.js` | Axios instance with base URL, automatic JWT `Bearer` attachment, 401 redirect to `/login`, and `getErrorMessage()` helper. |
| `client/src/lib/format.js` | Currency (`INR`), IST date/time formatters, age calculator, role labels, status badge styles, weekdays, and `buildPrescriptionWhatsAppLink()` for WhatsApp `1-0-1` timing + follow-up messages. |
| `client/src/context/AuthContext.jsx` | Manages logged-in staff user, `login()`, `logout()`, and token restoration on page refresh. |
| `client/src/context/SocketContext.jsx` | Opens authenticated Socket.IO connection, tracks live/offline indicator, and invalidates relevant TanStack Query caches on real-time events. |
| `client/src/components/AppShell.jsx` | Collapsible grouped ERP sidebar (role-filtered), profile footer with direct **Sign Out** button, top breadcrumb bar, live indicator, notifications popover, and profile dropdown. |
| `client/src/components/ui-helpers.jsx` | Reusable `PageHeader`, `KpiCard`, `StatusPill`, `EmptyState`, and `SectionCard` components. |
| `client/src/components/ui/*` | Installed shadcn/ui primitives (Button, Dialog, Input, Tabs, Sheet, Popover, DropdownMenu, etc.). |

### Frontend Pages (`client/src/pages/`)

| File | Route | Purpose |
|---|---|---|
| `public/LandingPage.jsx` | `/` | Patient-facing clinic website, doctor discovery by specialty, real-time slot picker, no-login booking dialog, confirmation with tracking link. |
| `public/TrackAppointmentPage.jsx` | `/track/:token` | Secure patient tracking view showing booking status, live queue token, position, and estimated wait time. |
| `LoginPage.jsx` | `/login` | Staff login page with quick-fill role email chips. |
| `DashboardPage.jsx` | `/app/dashboard` | Role-tailored live dashboards: Admin/Accountant (department revenue + Recharts graphs), Receptionist (appointments + consultation billing KPIs), Pharmacist (sales/paid/remaining + low-stock & expiry lists), Lab Tech (order pipeline), Doctor (personal load). |
| `AppointmentsPage.jsx` | `/app/appointments` | Multi-doctor appointment management, Today/Tomorrow/Custom date filters, doctor & status filters, walk-in booking modal, one-click check-in. |
| `QueuePage.jsx` | `/app/queue` | Live column-based queue board (Waiting, Called, On Hold, Skipped, In Consultation, Completed) with Call/Hold/Skip/Recall/Consult actions. |
| `PatientsPage.jsx` | `/app/patients` | Unified patient registry, registration modal, slide-over 360° patient history sheet (Consultations, Rx, Labs, Bills). |
| `DoctorsPage.jsx` | `/app/doctors` | Doctor profile cards, weekly duty schedules, delayed/available toggle, leave exceptions, and **Admin-only Add New Doctor** modal. |
| `ConsultationsPage.jsx` | `/app/consultations` | Doctor consultation workspace with **1-Click Clinical Templates**, diagnosis chips, quick-add medicines, `1-0-1` dosage & duration pills, lab order checkboxes, and quick follow-up chips. |
| `PrescriptionsPage.jsx` | `/app/prescriptions` | Prescription history cards with follow-up banner and **Send Rx & Follow-up to WhatsApp** button. |
| `PharmacyPage.jsx` | `/app/pharmacy` | Prescription order board (New / Partially Dispensed / Dispensed) with FEFO dispense modal and **WA** prescription sharing button. |
| `InventoryPage.jsx` | `/app/inventory` | 3-tab view: Catalogue (with optional opening stock on Add Medicine + per-row Add Stock button), Batches FEFO (with 45-day expiry highlight), and Stock Movements ledger. |
| `PurchasesPage.jsx` | `/app/purchases` | Supplier directory, **Add Supplier** modal, **New Purchase Order** modal, and **Receive Goods** action that auto-creates medicine batches. |
| `LaboratoryPage.jsx` | `/app/laboratory` | Lab orders queue, sample collection, report upload modal with AI range-flagging summary, doctor review action, and test catalogue. |
| `BillingPage.jsx` | `/app/billing` | Role-scoped invoices (Reception → Consultation, Pharmacist → Pharmacy, Lab Tech → Lab, Admin/Accountant → All), partial/full payment collection, clinic expenses, and **Send Receipt to Patient WhatsApp** button. |
| `ManagementPages.jsx` | `/app/employees`, `/app/audit-logs`, `/app/settings` | Staff directory with **Admin-only Add Staff Member** modal, daily attendance marking, immutable audit log viewer, and clinic profile settings. |

---

## 4. Key Libraries Used

- **Backend:** `express` (v5), `pg`, `socket.io`, `jsonwebtoken`, `bcrypt`, `zod`, `dotenv`, `cors`, `helmet`, `cookie-parser`, `nodemon`.
- **Frontend:** `react` (v19), `vite`, `tailwindcss` (v4), `shadcn/ui` (`@base-ui/react`), `lucide-react`, `react-router-dom`, `axios`, `@tanstack/react-query`, `recharts`, `socket.io-client`, `sonner`.
