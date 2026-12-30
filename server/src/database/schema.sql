-- =========================================================
-- CLINIC BUNDAL
-- PostgreSQL database schema
-- =========================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- =========================================================
-- 1. CLINIC AND STAFF
-- =========================================================

CREATE TABLE IF NOT EXISTS clinics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(20),
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(100),
    country VARCHAR(100) DEFAULT 'India',
    timezone VARCHAR(80) DEFAULT 'Asia/Kolkata',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staff_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    password_hash TEXT NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (
        role IN (
            'admin',
            'receptionist',
            'doctor',
            'pharmacist',
            'lab_technician',
            'accountant'
        )
    ),
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (clinic_id, email),
    UNIQUE (clinic_id, phone)
);

CREATE TABLE IF NOT EXISTS doctor_profiles (
    staff_id UUID PRIMARY KEY REFERENCES staff_users(id) ON DELETE CASCADE,
    specialization VARCHAR(150),
    qualification TEXT,
    registration_number VARCHAR(100),
    experience_years INTEGER DEFAULT 0,
    consultation_fee NUMERIC(12,2) DEFAULT 0,
    followup_fee NUMERIC(12,2) DEFAULT 0,
    bio TEXT,
    profile_image_url TEXT,
    is_available BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 2. PATIENTS
-- =========================================================

CREATE TABLE IF NOT EXISTS patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    full_name VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255),
    date_of_birth DATE,
    gender VARCHAR(20),
    blood_group VARCHAR(5),
    address TEXT,
    city VARCHAR(100),
    emergency_contact_name VARCHAR(150),
    emergency_contact_phone VARCHAR(20),
    allergies TEXT,
    medical_history TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(clinic_id, phone);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(clinic_id, full_name);

-- =========================================================
-- 3. DOCTOR SCHEDULES AND LEAVE
-- =========================================================

CREATE TABLE IF NOT EXISTS doctor_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    break_start TIME,
    break_end TIME,
    slot_duration_minutes INTEGER DEFAULT 15,
    is_working BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CHECK (end_time > start_time),
    CHECK (
        (break_start IS NULL AND break_end IS NULL)
        OR
        (break_start IS NOT NULL AND break_end IS NOT NULL
         AND break_end > break_start)
    ),
    UNIQUE (doctor_id, weekday)
);

CREATE TABLE IF NOT EXISTS doctor_schedule_exceptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),
    exception_date DATE NOT NULL,
    exception_type VARCHAR(20) NOT NULL CHECK (
        exception_type IN ('leave', 'unavailable', 'special_hours')
    ),
    start_time TIME,
    end_time TIME,
    reason TEXT,
    created_by UUID REFERENCES staff_users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CHECK (
        (start_time IS NULL AND end_time IS NULL)
        OR
        (start_time IS NOT NULL AND end_time IS NOT NULL
         AND end_time > start_time)
    )
);

CREATE INDEX IF NOT EXISTS idx_doctor_exceptions
ON doctor_schedule_exceptions(doctor_id, exception_date);

-- =========================================================
-- 4. APPOINTMENTS
-- =========================================================

CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),

    appointment_type VARCHAR(20) DEFAULT 'online'
        CHECK (appointment_type IN ('online', 'walk_in')),

    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,

    status VARCHAR(30) DEFAULT 'booked' CHECK (
        status IN (
            'booked',
            'confirmed',
            'checked_in',
            'in_consultation',
            'completed',
            'cancelled',
            'no_show'
        )
    ),

    reason TEXT,
    booking_notes TEXT,

    booked_by UUID REFERENCES staff_users(id),

    tracking_token_hash TEXT UNIQUE,
    tracking_expires_at TIMESTAMPTZ,
    tracking_revoked_at TIMESTAMPTZ,

    checked_in_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    CHECK (ends_at > starts_at)
);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_doctor_appointments'
    ) THEN
        ALTER TABLE appointments
        ADD CONSTRAINT no_overlapping_doctor_appointments
        EXCLUDE USING gist (
            doctor_id WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        )
        WHERE (
            status IN (
                'booked',
                'confirmed',
                'checked_in',
                'in_consultation'
            )
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date
ON appointments(doctor_id, starts_at);

CREATE INDEX IF NOT EXISTS idx_appointments_patient
ON appointments(patient_id, starts_at DESC);

CREATE INDEX IF NOT EXISTS idx_appointments_clinic_date
ON appointments(clinic_id, starts_at);

-- =========================================================
-- 5. QUEUE MANAGEMENT
-- =========================================================

CREATE TABLE IF NOT EXISTS queue_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    queue_date DATE NOT NULL,
    token_number INTEGER NOT NULL,
    priority VARCHAR(20) DEFAULT 'normal'
        CHECK (priority IN ('normal', 'urgent', 'emergency')),
    status VARCHAR(30) DEFAULT 'waiting' CHECK (
        status IN (
            'waiting',
            'called',
            'in_consultation',
            'skipped',
            'on_hold',
            'completed',
            'no_show'
        )
    ),
    checked_in_at TIMESTAMPTZ DEFAULT NOW(),
    called_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    notes TEXT,
    UNIQUE (doctor_id, queue_date, token_number)
);

CREATE INDEX IF NOT EXISTS idx_queue_doctor_date
ON queue_entries(doctor_id, queue_date, status);

-- =========================================================
-- 6. CONSULTATIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS consultations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),

    chief_complaint TEXT,
    symptoms TEXT,
    examination_notes TEXT,
    diagnosis TEXT,
    treatment_plan TEXT,
    doctor_notes TEXT,

    blood_pressure VARCHAR(30),
    temperature NUMERIC(5,2),
    pulse INTEGER,
    weight NUMERIC(6,2),
    height NUMERIC(6,2),
    oxygen_saturation NUMERIC(5,2),

    status VARCHAR(20) DEFAULT 'draft'
        CHECK (status IN ('draft', 'completed')),

    follow_up_date DATE,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_consultations_patient
ON consultations(patient_id, created_at DESC);

-- =========================================================
-- 7. PHARMACY MEDICINE CATALOGUE
-- =========================================================

CREATE TABLE IF NOT EXISTS medicine_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    UNIQUE (clinic_id, name)
);

CREATE TABLE IF NOT EXISTS medicines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    category_id UUID REFERENCES medicine_categories(id),
    name VARCHAR(200) NOT NULL,
    generic_name VARCHAR(200),
    brand_name VARCHAR(150),
    strength VARCHAR(100),
    dosage_form VARCHAR(50),
    unit VARCHAR(30) DEFAULT 'piece',
    barcode VARCHAR(100),
    description TEXT,
    reorder_level INTEGER DEFAULT 10,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_medicines_name
ON medicines(clinic_id, name);

-- =========================================================
-- 8. SUPPLIERS AND PURCHASE ORDERS
-- =========================================================

CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    name VARCHAR(200) NOT NULL,
    contact_person VARCHAR(150),
    phone VARCHAR(20),
    email VARCHAR(255),
    address TEXT,
    gst_number VARCHAR(30),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    order_number VARCHAR(50) NOT NULL,
    status VARCHAR(20) DEFAULT 'draft' CHECK (
        status IN ('draft', 'ordered', 'received', 'cancelled')
    ),
    order_date DATE DEFAULT CURRENT_DATE,
    expected_date DATE,
    total_amount NUMERIC(12,2) DEFAULT 0,
    notes TEXT,
    created_by UUID REFERENCES staff_users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (clinic_id, order_number)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id)
        ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES medicines(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    purchase_price NUMERIC(12,2) NOT NULL CHECK (purchase_price >= 0),
    received_quantity INTEGER DEFAULT 0 CHECK (received_quantity >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 9. MEDICINE BATCH INVENTORY
-- =========================================================

CREATE TABLE IF NOT EXISTS medicine_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    medicine_id UUID NOT NULL REFERENCES medicines(id),
    supplier_id UUID REFERENCES suppliers(id),
    purchase_order_item_id UUID REFERENCES purchase_order_items(id),

    batch_number VARCHAR(100) NOT NULL,
    manufacture_date DATE,
    expiry_date DATE NOT NULL,

    purchase_price NUMERIC(12,2) NOT NULL CHECK (purchase_price >= 0),
    selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),

    quantity_received INTEGER NOT NULL CHECK (quantity_received >= 0),
    quantity_available INTEGER NOT NULL CHECK (quantity_available >= 0),

    created_at TIMESTAMPTZ DEFAULT NOW(),

    CHECK (quantity_available <= quantity_received),
    UNIQUE (clinic_id, medicine_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_batches_expiry
ON medicine_batches(clinic_id, medicine_id, expiry_date);

CREATE TABLE IF NOT EXISTS stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    medicine_id UUID NOT NULL REFERENCES medicines(id),
    batch_id UUID NOT NULL REFERENCES medicine_batches(id),

    movement_type VARCHAR(30) NOT NULL CHECK (
        movement_type IN (
            'purchase',
            'dispensing',
            'return',
            'adjustment',
            'expired',
            'damaged'
        )
    ),

    quantity INTEGER NOT NULL CHECK (quantity > 0),
    direction VARCHAR(10) NOT NULL CHECK (
        direction IN ('in', 'out')
    ),

    reference_type VARCHAR(50),
    reference_id UUID,
    reason TEXT,
    performed_by UUID REFERENCES staff_users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_medicine
ON stock_movements(medicine_id, created_at DESC);

-- =========================================================
-- 10. PRESCRIPTIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS prescriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    consultation_id UUID NOT NULL REFERENCES consultations(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),

    status VARCHAR(20) DEFAULT 'pending' CHECK (
        status IN ('pending', 'partially_dispensed', 'dispensed', 'cancelled')
    ),

    instructions TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prescription_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prescription_id UUID NOT NULL REFERENCES prescriptions(id)
        ON DELETE CASCADE,

    medicine_id UUID REFERENCES medicines(id),

    medicine_name VARCHAR(200) NOT NULL,
    strength VARCHAR(100),
    dosage_form VARCHAR(50),

    morning SMALLINT DEFAULT 0 CHECK (morning IN (0, 1, 2)),
    afternoon SMALLINT DEFAULT 0 CHECK (afternoon IN (0, 1, 2)),
    night SMALLINT DEFAULT 0 CHECK (night IN (0, 1, 2)),

    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    quantity_prescribed INTEGER NOT NULL CHECK (quantity_prescribed > 0),
    quantity_dispensed INTEGER DEFAULT 0 CHECK (quantity_dispensed >= 0),

    instructions TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    CHECK (quantity_dispensed <= quantity_prescribed)
);

-- =========================================================
-- 11. PHARMACY DISPENSING
-- =========================================================

CREATE TABLE IF NOT EXISTS dispensings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    prescription_id UUID NOT NULL REFERENCES prescriptions(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    dispensed_by UUID NOT NULL REFERENCES staff_users(id),

    status VARCHAR(20) DEFAULT 'completed' CHECK (
        status IN ('completed', 'cancelled')
    ),

    total_amount NUMERIC(12,2) DEFAULT 0,
    notes TEXT,
    dispensed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dispensing_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dispensing_id UUID NOT NULL REFERENCES dispensings(id)
        ON DELETE CASCADE,
    prescription_item_id UUID NOT NULL REFERENCES prescription_items(id),
    medicine_id UUID NOT NULL REFERENCES medicines(id),
    batch_id UUID NOT NULL REFERENCES medicine_batches(id),

    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0)
);

-- =========================================================
-- 12. LABORATORY
-- =========================================================

CREATE TABLE IF NOT EXISTS lab_tests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100),
    description TEXT,
    price NUMERIC(12,2) DEFAULT 0,
    sample_type VARCHAR(100),
    preparation_instructions TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    consultation_id UUID NOT NULL REFERENCES consultations(id),
    patient_id UUID NOT NULL REFERENCES patients(id),
    doctor_id UUID NOT NULL REFERENCES doctor_profiles(staff_id),

    status VARCHAR(25) DEFAULT 'ordered' CHECK (
        status IN (
            'ordered',
            'sample_collected',
            'processing',
            'completed',
            'cancelled'
        )
    ),

    notes TEXT,
    ordered_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS lab_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_order_id UUID NOT NULL REFERENCES lab_orders(id)
        ON DELETE CASCADE,
    lab_test_id UUID NOT NULL REFERENCES lab_tests(id),
    test_name_snapshot VARCHAR(200) NOT NULL,
    price NUMERIC(12,2) NOT NULL DEFAULT 0,
    status VARCHAR(25) DEFAULT 'ordered' CHECK (
        status IN (
            'ordered',
            'sample_collected',
            'processing',
            'completed',
            'cancelled'
        )
    )
);

CREATE TABLE IF NOT EXISTS lab_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_order_item_id UUID NOT NULL REFERENCES lab_order_items(id),
    sample_code VARCHAR(100) UNIQUE NOT NULL,
    sample_type VARCHAR(100),
    collected_by UUID REFERENCES staff_users(id),
    collected_at TIMESTAMPTZ,
    status VARCHAR(20) DEFAULT 'pending' CHECK (
        status IN ('pending', 'collected', 'rejected')
    ),
    notes TEXT
);

CREATE TABLE IF NOT EXISTS lab_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lab_order_item_id UUID NOT NULL UNIQUE REFERENCES lab_order_items(id),
    uploaded_by UUID REFERENCES staff_users(id),
    file_url TEXT,
    extracted_values JSONB,
    report_summary TEXT,
    ai_explanation TEXT,
    ai_generated BOOLEAN DEFAULT FALSE,
    reviewed_by UUID REFERENCES staff_users(id),
    reviewed_at TIMESTAMPTZ,
    status VARCHAR(20) DEFAULT 'pending_review' CHECK (
        status IN ('pending_review', 'reviewed', 'rejected')
    ),
    uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 13. BILLING AND INVOICES
-- =========================================================

CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    patient_id UUID NOT NULL REFERENCES patients(id),

    invoice_number VARCHAR(50) NOT NULL,

    invoice_type VARCHAR(20) NOT NULL CHECK (
        invoice_type IN ('consultation', 'pharmacy', 'lab')
    ),

    consultation_id UUID REFERENCES consultations(id),
    dispensing_id UUID REFERENCES dispensings(id),
    lab_order_id UUID REFERENCES lab_orders(id),

    subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
    discount NUMERIC(12,2) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,

    status VARCHAR(20) DEFAULT 'unpaid' CHECK (
        status IN ('unpaid', 'partially_paid', 'paid', 'cancelled', 'refunded')
    ),

    issued_at TIMESTAMPTZ DEFAULT NOW(),
    due_date DATE,
    created_by UUID REFERENCES staff_users(id),

    UNIQUE (clinic_id, invoice_number),

    CHECK (num_nonnulls(consultation_id, dispensing_id, lab_order_id) = 1),
    CHECK (subtotal >= 0 AND discount >= 0 AND tax_amount >= 0),
    CHECK (total_amount >= 0)
);

CREATE TABLE IF NOT EXISTS invoice_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity NUMERIC(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_invoices_patient
ON invoices(patient_id, issued_at DESC);

-- =========================================================
-- 14. PAYMENTS AND REFUNDS
-- =========================================================

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),

    payment_method VARCHAR(20) NOT NULL CHECK (
        payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'other')
    ),

    transaction_reference VARCHAR(200),
    status VARCHAR(20) DEFAULT 'completed' CHECK (
        status IN ('pending', 'completed', 'failed', 'refunded')
    ),

    received_by UUID REFERENCES staff_users(id),
    paid_at TIMESTAMPTZ DEFAULT NOW(),
    notes TEXT
);

CREATE TABLE IF NOT EXISTS refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    reason TEXT NOT NULL,
    refunded_by UUID REFERENCES staff_users(id),
    status VARCHAR(20) DEFAULT 'completed' CHECK (
        status IN ('pending', 'completed', 'rejected')
    ),
    refunded_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 15. EXPENSES
-- =========================================================

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    category VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    expense_date DATE DEFAULT CURRENT_DATE,
    payment_method VARCHAR(30),
    receipt_url TEXT,
    recorded_by UUID REFERENCES staff_users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================
-- 16. EMPLOYEE ATTENDANCE AND LEAVE
-- =========================================================

CREATE TABLE IF NOT EXISTS employee_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES staff_users(id),
    attendance_date DATE NOT NULL,
    check_in TIMESTAMPTZ,
    check_out TIMESTAMPTZ,
    status VARCHAR(20) DEFAULT 'present' CHECK (
        status IN ('present', 'absent', 'half_day', 'leave')
    ),
    notes TEXT,
    UNIQUE (staff_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS employee_leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id UUID NOT NULL REFERENCES staff_users(id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    status VARCHAR(20) DEFAULT 'pending' CHECK (
        status IN ('pending', 'approved', 'rejected')
    ),
    reviewed_by UUID REFERENCES staff_users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CHECK (end_date >= start_date)
);

-- =========================================================
-- 17. NOTIFICATIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    recipient_id UUID REFERENCES staff_users(id),
    patient_id UUID REFERENCES patients(id),

    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,

    notification_type VARCHAR(50),
    channel VARCHAR(20) DEFAULT 'in_app' CHECK (
        channel IN ('in_app', 'sms', 'whatsapp', 'email')
    ),

    status VARCHAR(20) DEFAULT 'pending' CHECK (
        status IN ('pending', 'sent', 'failed', 'read')
    ),

    reference_type VARCHAR(50),
    reference_id UUID,

    read_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
ON notifications(recipient_id, status, created_at DESC);

-- =========================================================
-- 18. AUDIT LOGS
-- =========================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clinic_id UUID NOT NULL REFERENCES clinics(id),
    actor_id UUID REFERENCES staff_users(id),

    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID,

    old_values JSONB,
    new_values JSONB,
    reason TEXT,

    ip_address INET,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
ON audit_logs(actor_id, created_at DESC);

-- =========================================================
-- 19. USEFUL INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_staff_clinic_role
ON staff_users(clinic_id, role, is_active);

CREATE INDEX IF NOT EXISTS idx_queue_patient
ON queue_entries(patient_id, queue_date DESC);

CREATE INDEX IF NOT EXISTS idx_prescriptions_patient
ON prescriptions(patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lab_orders_patient
ON lab_orders(patient_id, ordered_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_invoice
ON payments(invoice_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_dispensings_patient
ON dispensings(patient_id, dispensed_at DESC);
