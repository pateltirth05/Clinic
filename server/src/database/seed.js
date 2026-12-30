import bcrypt from "bcrypt";
import crypto from "node:crypto";
import { pool } from "../config/db.js";

const DEMO_PASSWORD = "BundalDemo@123";

function sha256(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function makeTimestamptz(dateStr, hhmm) {
  // India Standard Time +05:30
  return `${dateStr}T${hhmm}:00+05:30`;
}

function addMinutes(hhmm, minutes) {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}`;
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1. Clinic
    let clinicRes = await client.query(
      "SELECT id FROM clinics WHERE name = $1 LIMIT 1",
      ["Clinic Bundal"]
    );
    let clinicId;
    if (clinicRes.rows.length === 0) {
      clinicRes = await client.query(
        `INSERT INTO clinics (name, email, phone, address, city, state, country, timezone)
         VALUES ($1, $2, $3, $4, $5, $6, 'India', 'Asia/Kolkata')
         RETURNING id`,
        [
          "Clinic Bundal",
          "care@clinicbundal.com",
          "+91 80 4567 8900",
          "42 Indiranagar 100 Feet Road",
          "Bengaluru",
          "Karnataka",
        ]
      );
    }
    clinicId = clinicRes.rows[0].id;

    // 2. Staff users
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const staffDefs = [
      { full_name: "Ananya Deshmukh", email: "admin@clinicbundal.com", phone: "9800000001", role: "admin" },
      { full_name: "Kavya Sharma", email: "reception@gmail.com", phone: "9800000002", role: "receptionist" },
      { full_name: "Dr. Aarav Mehta", email: "doctor1@gmail.com", phone: "9800000003", role: "doctor" },
      { full_name: "Dr. Priya Nair", email: "doctor2@gmail.com", phone: "9800000004", role: "doctor" },
      { full_name: "Dr. Rohan Kulkarni", email: "doctor3@gmail.com", phone: "9800000005", role: "doctor" },
      { full_name: "Siddharth Verma", email: "pharmacy@gmail.com", phone: "9800000006", role: "pharmacist" },
      { full_name: "Meera Krishnan", email: "lab@gmail.com", phone: "9800000007", role: "lab_technician" },
      { full_name: "Vikram Joshi", email: "accountant@gmail.com", phone: "9800000008", role: "accountant" },
    ];

    const staffMap = {};
    for (const s of staffDefs) {
      const existing = await client.query(
        "SELECT id FROM staff_users WHERE clinic_id = $1 AND email = $2",
        [clinicId, s.email]
      );
      if (existing.rows.length > 0) {
        staffMap[s.email] = existing.rows[0].id;
      } else {
        const ins = await client.query(
          `INSERT INTO staff_users (clinic_id, full_name, email, phone, password_hash, role, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)
           RETURNING id`,
          [clinicId, s.full_name, s.email, s.phone, passwordHash, s.role]
        );
        staffMap[s.email] = ins.rows[0].id;
      }
    }

    const adminId = staffMap["admin@clinicbundal.com"];
    const receptionId = staffMap["reception@gmail.com"];
    const doc1Id = staffMap["doctor1@gmail.com"];
    const doc2Id = staffMap["doctor2@gmail.com"];
    const doc3Id = staffMap["doctor3@gmail.com"];
    const pharmaId = staffMap["pharmacy@gmail.com"];
    const labId = staffMap["lab@gmail.com"];
    const acctId = staffMap["accountant@gmail.com"];

    // 3. Doctor Profiles
    const doctorProfiles = [
      {
        staff_id: doc1Id,
        specialization: "General Physician",
        qualification: "MBBS, MD (Internal Medicine)",
        registration_number: "KMC-2016-44102",
        experience_years: 10,
        consultation_fee: 600,
        followup_fee: 300,
        bio: "Experienced internal medicine physician specializing in preventive care, metabolic disorders, and acute infections.",
        profile_image_url: "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=400&h=400&fit=crop&crop=face",
      },
      {
        staff_id: doc2Id,
        specialization: "Dermatologist",
        qualification: "MBBS, MD (Dermatology & Venereology)",
        registration_number: "KMC-2018-55821",
        experience_years: 8,
        consultation_fee: 800,
        followup_fee: 400,
        bio: "Board-certified dermatologist focused on clinical skin conditions, acne management, eczema, and hair disorders.",
        profile_image_url: "https://images.unsplash.com/photo-1594824476967-48c8b964273f?w=400&h=400&fit=crop&crop=face",
      },
      {
        staff_id: doc3Id,
        specialization: "Cardiologist",
        qualification: "MBBS, MD, DM (Cardiology)",
        registration_number: "KMC-2013-29410",
        experience_years: 14,
        consultation_fee: 1200,
        followup_fee: 600,
        bio: "Senior interventional cardiologist specializing in hypertension, preventive heart health, arrhythmias, and ECG diagnostics.",
        profile_image_url: "https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=400&h=400&fit=crop&crop=face",
      },
    ];

    for (const dp of doctorProfiles) {
      await client.query(
        `INSERT INTO doctor_profiles
          (staff_id, specialization, qualification, registration_number, experience_years, consultation_fee, followup_fee, bio, profile_image_url, is_available)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
         ON CONFLICT (staff_id) DO NOTHING`,
        [
          dp.staff_id,
          dp.specialization,
          dp.qualification,
          dp.registration_number,
          dp.experience_years,
          dp.consultation_fee,
          dp.followup_fee,
          dp.bio,
          dp.profile_image_url,
        ]
      );
    }

    // 4. Doctor Schedules (0=Sun .. 6=Sat)
    const scheduleDefs = [
      // Dr. Aarav (Mon-Sat 09:00-17:00)
      ...([1, 2, 3, 4, 5, 6].map((w) => ({
        doctor_id: doc1Id, weekday: w, start_time: "09:00", end_time: "17:00", break_start: "13:00", break_end: "14:00", slot_duration_minutes: 15, is_working: true,
      }))),
      { doctor_id: doc1Id, weekday: 0, start_time: "09:00", end_time: "13:00", break_start: null, break_end: null, slot_duration_minutes: 15, is_working: false },
      // Dr. Priya (Mon-Sat 10:00-18:00)
      ...([1, 2, 3, 4, 5, 6].map((w) => ({
        doctor_id: doc2Id, weekday: w, start_time: "10:00", end_time: "18:00", break_start: "13:30", break_end: "14:30", slot_duration_minutes: 20, is_working: true,
      }))),
      { doctor_id: doc2Id, weekday: 0, start_time: "10:00", end_time: "14:00", break_start: null, break_end: null, slot_duration_minutes: 20, is_working: false },
      // Dr. Rohan (Mon-Fri 11:00-19:00, Sat off or short)
      ...([1, 2, 3, 4, 5].map((w) => ({
        doctor_id: doc3Id, weekday: w, start_time: "11:00", end_time: "19:00", break_start: "14:00", break_end: "15:00", slot_duration_minutes: 30, is_working: true,
      }))),
      { doctor_id: doc3Id, weekday: 6, start_time: "11:00", end_time: "14:00", break_start: null, break_end: null, slot_duration_minutes: 30, is_working: true },
      { doctor_id: doc3Id, weekday: 0, start_time: "11:00", end_time: "14:00", break_start: null, break_end: null, slot_duration_minutes: 30, is_working: false },
    ];

    for (const sc of scheduleDefs) {
      await client.query(
        `INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time, break_start, break_end, slot_duration_minutes, is_working)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (doctor_id, weekday) DO NOTHING`,
        [sc.doctor_id, sc.weekday, sc.start_time, sc.end_time, sc.break_start, sc.break_end, sc.slot_duration_minutes, sc.is_working]
      );
    }

    // 5. Patients (25 synthetic patients)
    const patientData = [
      ["Rahul Sharma", "9876501001", "1992-04-12", "Male", "B+", "Penicillin", "Mild hypertension"],
      ["Priya Patel", "9876501002", "1995-08-22", "Female", "O+", "None", "Seasonal allergic rhinitis"],
      ["Amit Verma", "9876501003", "1984-11-05", "Male", "A+", "Sulfa drugs", "Type 2 Diabetes"],
      ["Neha Reddy", "9876501004", "1998-01-19", "Female", "AB+", "None", "None"],
      ["Karan Malhotra", "9876501005", "1979-06-30", "Male", "O-", "Aspirin", "Coronary artery disease"],
      ["Sneha Iyer", "9876501006", "1991-09-14", "Female", "A-", "None", "Eczema"],
      ["Arjun Nair", "9876501007", "1988-03-07", "Male", "B-", "Ibuprofen", "Asthma"],
      ["Divya Kapoor", "9876501008", "1996-12-03", "Female", "O+", "None", "Hypothyroidism"],
      ["Rohan Gupta", "9876501009", "1982-07-18", "Male", "A+", "None", "Dyslipidemia"],
      ["Anjali Menon", "9876501010", "2001-05-25", "Female", "B+", "None", "Acne vulgaris"],
      ["Suresh Pillai", "9876501011", "1972-10-09", "Male", "O+", "None", "Hypertension, GERD"],
      ["Pooja Bansal", "9876501012", "1990-02-11", "Female", "AB-", "Latex", "Migraine"],
      ["Manish Tiwari", "9876501013", "1986-04-28", "Male", "A+", "None", "Vitamin D deficiency"],
      ["Ritika Jain", "9876501014", "1994-11-16", "Female", "O+", "None", "PCOS"],
      ["Deepak Rao", "9876501015", "1975-08-02", "Male", "B+", "Codeine", "Hypertension"],
      ["Shruti Kulkarni", "9876501016", "1999-03-20", "Female", "A+", "None", "None"],
      ["Nikhil Joshi", "9876501017", "1987-09-04", "Male", "O+", "None", "Allergic dermatitis"],
      ["Aisha Khan", "9876501018", "1993-07-15", "Female", "B+", "None", "Iron deficiency anemia"],
      ["Harshvardhan Singh", "9876501019", "1968-12-27", "Male", "AB+", "None", "Atrial fibrillation"],
      ["Tanvi Desai", "9876501020", "1997-06-08", "Female", "O+", "None", "Urticaria"],
      ["Varun Choudhary", "9876501021", "1985-01-31", "Male", "A-", "None", "GERD"],
      ["Meghna Bose", "9876501022", "1992-10-12", "Female", "B+", "None", "Sinusitis"],
      ["Rajesh Agarwal", "9876501023", "1970-05-03", "Male", "O-", "Penicillin", "Diabetes, Hypertension"],
      ["Ishita Sen", "9876501024", "2000-08-19", "Female", "A+", "None", "None"],
      ["Gaurav Mishra", "9876501025", "1983-02-24", "Male", "B+", "None", "Back pain"],
    ];

    const patientIds = [];
    for (const p of patientData) {
      const existing = await client.query(
        "SELECT id FROM patients WHERE clinic_id = $1 AND phone = $2 LIMIT 1",
        [clinicId, p[1]]
      );
      if (existing.rows.length > 0) {
        patientIds.push(existing.rows[0].id);
      } else {
        const ins = await client.query(
          `INSERT INTO patients (clinic_id, full_name, phone, email, date_of_birth, gender, blood_group, address, city, allergies, medical_history)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'Bengaluru','Bengaluru',$8,$9)
           RETURNING id`,
          [
            clinicId,
            p[0],
            p[1],
            `${p[0].toLowerCase().replace(/\s+/g, ".")}@example.com`,
            p[2],
            p[3],
            p[4],
            p[5],
            p[6],
          ]
        );
        patientIds.push(ins.rows[0].id);
      }
    }

    // 6. Medicine Categories & 32 Medicines
    const categories = [
      "Analgesics & Antipyretics",
      "Antibiotics",
      "Cardiovascular",
      "Dermatology",
      "Gastrointestinal",
      "Vitamins & Supplements",
    ];
    const catMap = {};
    for (const c of categories) {
      const ex = await client.query(
        "SELECT id FROM medicine_categories WHERE clinic_id = $1 AND name = $2",
        [clinicId, c]
      );
      if (ex.rows.length > 0) {
        catMap[c] = ex.rows[0].id;
      } else {
        const ins = await client.query(
          "INSERT INTO medicine_categories (clinic_id, name, description) VALUES ($1,$2,$3) RETURNING id",
          [clinicId, c, `${c} formulations`]
        );
        catMap[c] = ins.rows[0].id;
      }
    }

    const meds = [
      ["Paracetamol", "Acetaminophen", "Dolo 650", "650mg", "Tablet", "strip", 20, "Analgesics & Antipyretics", 2.5, 4.0, 240, 220],
      ["Ibuprofen", "Ibuprofen", "Brufen", "400mg", "Tablet", "strip", 15, "Analgesics & Antipyretics", 3.0, 5.0, 150, 140],
      ["Diclofenac", "Diclofenac Sodium", "Voveran", "50mg", "Tablet", "strip", 15, "Analgesics & Antipyretics", 4.0, 6.5, 100, 90],
      ["Amoxicillin", "Amoxicillin Trihydrate", "Mox 500", "500mg", "Capsule", "strip", 20, "Antibiotics", 6.0, 9.5, 120, 100],
      ["Azithromycin", "Azithromycin", "Azee 500", "500mg", "Tablet", "strip", 15, "Antibiotics", 18.0, 26.0, 90, 85],
      ["Cefixime", "Cefixime", "Taxim-O", "200mg", "Tablet", "strip", 15, "Antibiotics", 12.0, 19.0, 60, 12], // low stock!
      ["Ciprofloxacin", "Ciprofloxacin", "Ciplox 500", "500mg", "Tablet", "strip", 15, "Antibiotics", 5.0, 8.5, 80, 75],
      ["Amoxicillin-Clavulanate", "Co-Amoxiclav", "Augmentin 625", "625mg", "Tablet", "strip", 20, "Antibiotics", 16.0, 24.0, 100, 80],
      ["Amlodipine", "Amlodipine Besylate", "Amlong 5", "5mg", "Tablet", "strip", 25, "Cardiovascular", 3.5, 6.0, 180, 165],
      ["Telmisartan", "Telmisartan", "Telma 40", "40mg", "Tablet", "strip", 25, "Cardiovascular", 8.0, 13.0, 150, 130],
      ["Atorvastatin", "Atorvastatin", "Atorva 10", "10mg", "Tablet", "strip", 20, "Cardiovascular", 7.0, 11.5, 160, 145],
      ["Metoprolol", "Metoprolol Succinate", "Betaloc 25", "25mg", "Tablet", "strip", 20, "Cardiovascular", 6.0, 10.0, 100, 9], // low stock!
      ["Aspirin", "Acetylsalicylic Acid", "Ecosprin 75", "75mg", "Tablet", "strip", 30, "Cardiovascular", 1.2, 2.5, 300, 280],
      ["Clopidogrel", "Clopidogrel", "Plavix 75", "75mg", "Tablet", "strip", 20, "Cardiovascular", 11.0, 18.0, 90, 82],
      ["Hydrocortisone Cream", "Hydrocortisone", "Cortil", "1%", "Cream", "tube", 10, "Dermatology", 32.0, 52.0, 40, 34],
      ["Adapalene Gel", "Adapalene", "Differin", "0.1%", "Gel", "tube", 10, "Dermatology", 110.0, 165.0, 35, 28],
      ["Clindamycin Gel", "Clindamycin", "Clindac-A", "1%", "Gel", "tube", 10, "Dermatology", 85.0, 130.0, 40, 30],
      ["Ketoconazole Shampoo", "Ketoconazole", "Nizoral", "2%", "Shampoo", "bottle", 8, "Dermatology", 140.0, 210.0, 25, 20],
      ["Cetirizine", "Cetirizine HCl", "Zyrtec", "10mg", "Tablet", "strip", 20, "Dermatology", 2.0, 3.8, 200, 185],
      ["Fexofenadine", "Fexofenadine", "Allegra 120", "120mg", "Tablet", "strip", 15, "Dermatology", 14.0, 22.0, 80, 68],
      ["Mupirocin Ointment", "Mupirocin", "Bactroban", "2%", "Ointment", "tube", 10, "Dermatology", 95.0, 145.0, 20, 6], // low stock!
      ["Pantoprazole", "Pantoprazole", "Pan 40", "40mg", "Tablet", "strip", 25, "Gastrointestinal", 5.5, 9.5, 200, 180],
      ["Omeprazole", "Omeprazole", "Omez 20", "20mg", "Capsule", "strip", 20, "Gastrointestinal", 4.0, 7.0, 150, 140],
      ["Ondansetron", "Ondansetron", "Emeset 4", "4mg", "Tablet", "strip", 15, "Gastrointestinal", 6.0, 10.0, 100, 90],
      ["Domperidone", "Domperidone", "Domstal", "10mg", "Tablet", "strip", 15, "Gastrointestinal", 3.5, 6.0, 90, 84],
      ["ORS Sachet", "Oral Rehydration Salts", "Electral", "21.8g", "Powder", "sachet", 30, "Gastrointestinal", 12.0, 22.0, 120, 100],
      ["Vitamin D3", "Cholecalciferol", "Uprise-D3", "60000 IU", "Capsule", "strip", 20, "Vitamins & Supplements", 22.0, 35.0, 100, 88],
      ["Vitamin B12", "Methylcobalamin", "Neurobion", "1500mcg", "Tablet", "strip", 15, "Vitamins & Supplements", 12.0, 20.0, 120, 110],
      ["Iron + Folic Acid", "Ferrous Ascorbate", "Orofer-XT", "100mg", "Tablet", "strip", 20, "Vitamins & Supplements", 11.0, 18.0, 100, 92],
      ["Calcium + D3", "Calcium Carbonate", "Shelcal 500", "500mg", "Tablet", "strip", 20, "Vitamins & Supplements", 8.5, 14.0, 150, 140],
      ["Zincovit Multivitamin", "Multivitamin", "Zincovit", "Standard", "Tablet", "strip", 20, "Vitamins & Supplements", 9.0, 15.0, 130, 115],
      ["Metformin", "Metformin HCl", "Glycomet 500", "500mg", "Tablet", "strip", 25, "Vitamins & Supplements", 2.8, 4.8, 220, 200],
    ];

    // 7. Suppliers
    const supplierDefs = [
      ["MedCore Distributors Pvt Ltd", "Ramesh Iyer", "9900112201", "orders@medcore.in", "Peenya Industrial Area, Bengaluru", "29ABCDE1234F1Z5"],
      ["Apex Pharma Wholesale", "Sonia Kapur", "9900112202", "supply@apexpharma.in", "Okhla Phase II, New Delhi", "07BCDEF2345G2Z6"],
      ["HealthBridge Lifesciences", "Vikash Rao", "9900112203", "b2b@healthbridge.in", "Andheri East, Mumbai", "27CDEFG3456H3Z7"],
    ];
    const supplierIds = [];
    for (const s of supplierDefs) {
      const ex = await client.query(
        "SELECT id FROM suppliers WHERE clinic_id = $1 AND name = $2",
        [clinicId, s[0]]
      );
      if (ex.rows.length > 0) {
        supplierIds.push(ex.rows[0].id);
      } else {
        const ins = await client.query(
          `INSERT INTO suppliers (clinic_id, name, contact_person, phone, email, address, gst_number)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [clinicId, ...s]
        );
        supplierIds.push(ins.rows[0].id);
      }
    }

    const medMap = {};
    const batchMap = {};
    for (let i = 0; i < meds.length; i++) {
      const m = meds[i];
      const ex = await client.query(
        "SELECT id FROM medicines WHERE clinic_id = $1 AND name = $2 LIMIT 1",
        [clinicId, m[0]]
      );
      let medId;
      if (ex.rows.length > 0) {
        medId = ex.rows[0].id;
      } else {
        const ins = await client.query(
          `INSERT INTO medicines (clinic_id, category_id, name, generic_name, brand_name, strength, dosage_form, unit, reorder_level, description, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE) RETURNING id`,
          [clinicId, catMap[m[7]], m[0], m[1], m[2], m[3], m[4], m[5], m[6], `${m[0]} ${m[3]} ${m[4]}`]
        );
        medId = ins.rows[0].id;
      }
      medMap[m[0]] = medId;

      // Batch 1 (primary; make 3 batches expire soon for alert demo)
      const batchNo = `B-2026-${String(i + 1).padStart(3, "0")}`;
      const expiryOffset = i === 1 || i === 4 || i === 14 ? 22 : 240 + (i % 6) * 45;
      const exBatch = await client.query(
        "SELECT id FROM medicine_batches WHERE clinic_id = $1 AND medicine_id = $2 AND batch_number = $3",
        [clinicId, medId, batchNo]
      );
      if (exBatch.rows.length > 0) {
        batchMap[m[0]] = exBatch.rows[0].id;
      } else {
        const insB = await client.query(
          `INSERT INTO medicine_batches (clinic_id, medicine_id, supplier_id, batch_number, manufacture_date, expiry_date, purchase_price, selling_price, quantity_received, quantity_available)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          [
            clinicId,
            medId,
            supplierIds[i % supplierIds.length],
            batchNo,
            isoDate(-90),
            isoDate(expiryOffset),
            m[8],
            m[9],
            m[10],
            m[11],
          ]
        );
        batchMap[m[0]] = insB.rows[0].id;

        await client.query(
          `INSERT INTO stock_movements (clinic_id, medicine_id, batch_id, movement_type, quantity, direction, reference_type, reason, performed_by)
           VALUES ($1,$2,$3,'purchase',$4,'in','initial_seed','Initial opening stock',$5)`,
          [clinicId, medId, insB.rows[0].id, m[10], pharmaId]
        );
      }
    }

    // 8. Purchase Orders (seed if empty)
    const poCheck = await client.query("SELECT id FROM purchase_orders WHERE clinic_id = $1 LIMIT 1", [clinicId]);
    if (poCheck.rows.length === 0) {
      const po1 = await client.query(
        `INSERT INTO purchase_orders (clinic_id, supplier_id, order_number, status, order_date, expected_date, total_amount, notes, created_by)
         VALUES ($1,$2,'PO-2026-001','received',$3,$4,14200,'Monthly replenishment',$5) RETURNING id`,
        [clinicId, supplierIds[0], isoDate(-12), isoDate(-9), pharmaId]
      );
      await client.query(
        `INSERT INTO purchase_order_items (purchase_order_id, medicine_id, quantity, purchase_price, received_quantity)
         VALUES ($1,$2,200,2.5,200), ($1,$3,100,18,100)`,
        [po1.rows[0].id, medMap["Paracetamol"], medMap["Azithromycin"]]
      );
      const po2 = await client.query(
        `INSERT INTO purchase_orders (clinic_id, supplier_id, order_number, status, order_date, expected_date, total_amount, notes, created_by)
         VALUES ($1,$2,'PO-2026-002','ordered',$3,$4,5800,'Low stock restock for Cefixime & Metoprolol',$5) RETURNING id`,
        [clinicId, supplierIds[1], isoDate(-1), isoDate(3), pharmaId]
      );
      await client.query(
        `INSERT INTO purchase_order_items (purchase_order_id, medicine_id, quantity, purchase_price, received_quantity)
         VALUES ($1,$2,100,12,0), ($1,$3,80,6,0)`,
        [po2.rows[0].id, medMap["Cefixime"], medMap["Metoprolol"]]
      );
    }

    // 9. Lab Tests
    const labTestDefs = [
      ["Complete Blood Count (CBC)", "Hematology", 450, "Whole Blood (EDTA)", "No fasting required"],
      ["Lipid Profile", "Biochemistry", 850, "Serum", "10-12 hours fasting required"],
      ["HbA1c", "Diabetes", 600, "Whole Blood (EDTA)", "No fasting required"],
      ["Thyroid Profile (T3, T4, TSH)", "Endocrinology", 750, "Serum", "Morning sample preferred"],
      ["Liver Function Test (LFT)", "Biochemistry", 900, "Serum", "8-10 hours fasting preferred"],
      ["Kidney Function Test (KFT)", "Biochemistry", 800, "Serum", "No fasting required"],
      ["Urine Routine & Microscopy", "Pathology", 300, "Urine", "Midstream morning sample"],
      ["Vitamin D (25-OH)", "Vitamins", 1400, "Serum", "No fasting required"],
      ["12-Lead ECG", "Cardiology", 500, "Diagnostic", "Wear loose clothing"],
      ["C-Reactive Protein (CRP)", "Immunology", 550, "Serum", "No fasting required"],
    ];
    const labTestMap = {};
    for (const lt of labTestDefs) {
      const ex = await client.query(
        "SELECT id FROM lab_tests WHERE clinic_id = $1 AND name = $2 LIMIT 1",
        [clinicId, lt[0]]
      );
      if (ex.rows.length > 0) {
        labTestMap[lt[0]] = ex.rows[0].id;
      } else {
        const ins = await client.query(
          `INSERT INTO lab_tests (clinic_id, name, category, description, price, sample_type, preparation_instructions, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING id`,
          [clinicId, lt[0], lt[1], `${lt[0]} diagnostic assay`, lt[2], lt[3], lt[4]]
        );
        labTestMap[lt[0]] = ins.rows[0].id;
      }
    }

    // 10. Appointments, Queue, Consultations, Prescriptions, Dispensings, Lab Orders, Invoices, Payments
    // Only seed transactional demo workflow if no appointments exist yet (keeps seeding strictly idempotent)
    const apptCount = await client.query("SELECT COUNT(*)::int AS c FROM appointments WHERE clinic_id = $1", [clinicId]);
    if (apptCount.rows[0].c === 0) {
      const today = isoDate(0);
      const tomorrow = isoDate(1);
      const yesterday = isoDate(-1);

      const createAppt = async ({ patientIdx, doctorId, dateStr, startHHMM, duration, type, status, reason }) => {
        const rawToken = crypto.randomBytes(24).toString("hex");
        const ins = await client.query(
          `INSERT INTO appointments (clinic_id, patient_id, doctor_id, appointment_type, starts_at, ends_at, status, reason, booked_by, tracking_token_hash, tracking_expires_at, checked_in_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [
            clinicId,
            patientIds[patientIdx],
            doctorId,
            type,
            makeTimestamptz(dateStr, startHHMM),
            makeTimestamptz(dateStr, addMinutes(startHHMM, duration)),
            status,
            reason,
            type === "walk_in" ? receptionId : null,
            sha256(rawToken),
            makeTimestamptz(isoDate(14), "23:59"),
            ["checked_in", "in_consultation", "completed"].includes(status)
              ? makeTimestamptz(dateStr, startHHMM)
              : null,
          ]
        );
        return ins.rows[0].id;
      };

      // --- Yesterday completed visits (history + revenue) ---
      const yA1 = await createAppt({ patientIdx: 0, doctorId: doc1Id, dateStr: yesterday, startHHMM: "09:30", duration: 15, type: "online", status: "completed", reason: "Viral fever and fatigue" });
      const yA2 = await createAppt({ patientIdx: 5, doctorId: doc2Id, dateStr: yesterday, startHHMM: "11:00", duration: 20, type: "online", status: "completed", reason: "Recurring eczema flare-up" });
      const yA3 = await createAppt({ patientIdx: 4, doctorId: doc3Id, dateStr: yesterday, startHHMM: "12:00", duration: 30, type: "walk_in", status: "completed", reason: "Routine cardiac follow-up" });

      // --- Today appointments ---
      // Dr. A (General Physician)
      const tA1 = await createAppt({ patientIdx: 1, doctorId: doc1Id, dateStr: today, startHHMM: "09:15", duration: 15, type: "online", status: "completed", reason: "Persistent cough and throat irritation" });
      const tA2 = await createAppt({ patientIdx: 2, doctorId: doc1Id, dateStr: today, startHHMM: "09:45", duration: 15, type: "walk_in", status: "in_consultation", reason: "Blood sugar review and tiredness" });
      const tA3 = await createAppt({ patientIdx: 6, doctorId: doc1Id, dateStr: today, startHHMM: "10:15", duration: 15, type: "online", status: "checked_in", reason: "Seasonal wheezing" });
      const tA4 = await createAppt({ patientIdx: 10, doctorId: doc1Id, dateStr: today, startHHMM: "10:45", duration: 15, type: "walk_in", status: "checked_in", reason: "BP check and acidity" });
      const tA5 = await createAppt({ patientIdx: 12, doctorId: doc1Id, dateStr: today, startHHMM: "11:15", duration: 15, type: "online", status: "confirmed", reason: "Annual wellness checkup" });
      const tA6 = await createAppt({ patientIdx: 17, doctorId: doc1Id, dateStr: today, startHHMM: "15:00", duration: 15, type: "online", status: "booked", reason: "Fatigue and dizziness" });

      // Dr. B (Dermatologist)
      const tB1 = await createAppt({ patientIdx: 9, doctorId: doc2Id, dateStr: today, startHHMM: "10:20", duration: 20, type: "online", status: "completed", reason: "Moderate acne treatment follow-up" });
      const tB2 = await createAppt({ patientIdx: 16, doctorId: doc2Id, dateStr: today, startHHMM: "11:00", duration: 20, type: "walk_in", status: "checked_in", reason: "Red itchy rash on forearms" });
      const tB3 = await createAppt({ patientIdx: 19, doctorId: doc2Id, dateStr: today, startHHMM: "12:00", duration: 20, type: "online", status: "confirmed", reason: "Hives episode since yesterday" });

      // Dr. C (Cardiologist)
      const tC1 = await createAppt({ patientIdx: 18, doctorId: doc3Id, dateStr: today, startHHMM: "11:00", duration: 30, type: "online", status: "checked_in", reason: "Palpitations and BP monitoring" });
      const tC2 = await createAppt({ patientIdx: 22, doctorId: doc3Id, dateStr: today, startHHMM: "12:00", duration: 30, type: "online", status: "confirmed", reason: "Quarterly cardiac check" });
      const tC3 = await createAppt({ patientIdx: 14, doctorId: doc3Id, dateStr: today, startHHMM: "16:00", duration: 30, type: "walk_in", status: "booked", reason: "Chest heaviness evaluation" });

      // --- Tomorrow appointments (demonstrates cross-day & doctor-wise filtering) ---
      await createAppt({ patientIdx: 3, doctorId: doc1Id, dateStr: tomorrow, startHHMM: "09:30", duration: 15, type: "online", status: "booked", reason: "Headache and body ache" });
      await createAppt({ patientIdx: 7, doctorId: doc1Id, dateStr: tomorrow, startHHMM: "10:00", duration: 15, type: "online", status: "confirmed", reason: "Thyroid follow-up" });
      await createAppt({ patientIdx: 13, doctorId: doc2Id, dateStr: tomorrow, startHHMM: "10:40", duration: 20, type: "online", status: "booked", reason: "Skin pigmentation consult" });
      await createAppt({ patientIdx: 11, doctorId: doc2Id, dateStr: tomorrow, startHHMM: "11:40", duration: 20, type: "online", status: "confirmed", reason: "Scalp flakiness and hair fall" });
      await createAppt({ patientIdx: 8, doctorId: doc3Id, dateStr: tomorrow, startHHMM: "11:30", duration: 30, type: "online", status: "booked", reason: "Lipid profile & heart risk review" });
      await createAppt({ patientIdx: 20, doctorId: doc3Id, dateStr: tomorrow, startHHMM: "15:30", duration: 30, type: "online", status: "confirmed", reason: "Follow-up after ECG" });

      // Queue entries for today
      const qEntries = [
        [tA1, doc1Id, patientIds[1], 1, "normal", "completed"],
        [tA2, doc1Id, patientIds[2], 2, "normal", "in_consultation"],
        [tA3, doc1Id, patientIds[6], 3, "urgent", "called"],
        [tA4, doc1Id, patientIds[10], 4, "normal", "waiting"],
        [tB1, doc2Id, patientIds[9], 1, "normal", "completed"],
        [tB2, doc2Id, patientIds[16], 2, "normal", "waiting"],
        [tC1, doc3Id, patientIds[18], 1, "urgent", "waiting"],
      ];
      for (const q of qEntries) {
        await client.query(
          `INSERT INTO queue_entries (appointment_id, doctor_id, patient_id, queue_date, token_number, priority, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [q[0], q[1], q[2], today, q[3], q[4], q[5]]
        );
      }

      // Consultations
      const c1 = await client.query(
        `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, symptoms, examination_notes, diagnosis, treatment_plan, blood_pressure, temperature, pulse, weight, oxygen_saturation, status, follow_up_date, completed_at)
         VALUES ($1,$2,$3,'Viral fever & body ache','Fever 101F for 2 days, headache','Mild throat congestion, chest clear','Acute Viral Pharyngitis','Rest, hydration, antipyretic for 3 days','118/76',100.8,86,72.5,98,'completed',$4,NOW()) RETURNING id`,
        [yA1, patientIds[0], doc1Id, isoDate(5)]
      );
      const c2 = await client.query(
        `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, symptoms, examination_notes, diagnosis, treatment_plan, blood_pressure, temperature, pulse, weight, oxygen_saturation, status, completed_at)
         VALUES ($1,$2,$3,'Eczema flare-up','Dry itchy patches on elbows','Mild erythema, no secondary infection','Atopic Dermatitis','Topical hydrocortisone & emollients','112/72',98.4,74,58.0,99,'completed',NOW()) RETURNING id`,
        [yA2, patientIds[5], doc2Id]
      );
      const c3 = await client.query(
        `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, symptoms, examination_notes, diagnosis, treatment_plan, blood_pressure, temperature, pulse, weight, oxygen_saturation, status, follow_up_date, completed_at)
         VALUES ($1,$2,$3,'Cardiac follow-up','Occasional exertional fatigue','S1 S2 normal, no murmur','Stable Coronary Artery Disease','Continue statin & antiplatelet; order lipid profile','134/84',98.2,72,78.0,98,'completed',$4,NOW()) RETURNING id`,
        [yA3, patientIds[4], doc3Id, isoDate(30)]
      );
      const c4 = await client.query(
        `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, symptoms, examination_notes, diagnosis, treatment_plan, blood_pressure, temperature, pulse, weight, oxygen_saturation, status, follow_up_date, completed_at)
         VALUES ($1,$2,$3,'Persistent cough','Dry cough for 5 days','No wheeze, throat mildly erythematous','Upper Respiratory Tract Infection','Symptomatic care and short antibiotic course','116/74',98.9,78,56.5,99,'completed',$4,NOW()) RETURNING id`,
        [tA1, patientIds[1], doc1Id, isoDate(7)]
      );
      const c5 = await client.query(
        `INSERT INTO consultations (appointment_id, patient_id, doctor_id, chief_complaint, symptoms, examination_notes, diagnosis, treatment_plan, blood_pressure, temperature, pulse, weight, oxygen_saturation, status, completed_at)
         VALUES ($1,$2,$3,'Moderate acne','Comedones and pustules on cheeks','Grade II acne','Acne Vulgaris','Topical adapalene & clindamycin gel','110/70',98.2,70,52.0,99,'completed',NOW()) RETURNING id`,
        [tB1, patientIds[9], doc2Id]
      );

      // Prescriptions (c1 & c2 already dispensed; c4 & c5 pending for Pharmacy live demo!)
      const p1 = await client.query(
        `INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, status, instructions)
         VALUES ($1,$2,$3,'dispensed','Drink plenty of warm fluids') RETURNING id`,
        [c1.rows[0].id, patientIds[0], doc1Id]
      );
      const pi1 = await client.query(
        `INSERT INTO prescription_items (prescription_id, medicine_id, medicine_name, strength, dosage_form, morning, afternoon, night, duration_days, quantity_prescribed, quantity_dispensed, instructions)
         VALUES ($1,$2,'Paracetamol','650mg','Tablet',1,1,1,5,15,15,'After food') RETURNING id`,
        [p1.rows[0].id, medMap["Paracetamol"]]
      );

      const p2 = await client.query(
        `INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, status, instructions)
         VALUES ($1,$2,$3,'dispensed','Apply gently on affected area') RETURNING id`,
        [c2.rows[0].id, patientIds[5], doc2Id]
      );
      const pi2 = await client.query(
        `INSERT INTO prescription_items (prescription_id, medicine_id, medicine_name, strength, dosage_form, morning, afternoon, night, duration_days, quantity_prescribed, quantity_dispensed, instructions)
         VALUES ($1,$2,'Hydrocortisone Cream','1%','Cream',1,0,1,7,1,1,'Thin layer twice daily') RETURNING id`,
        [p2.rows[0].id, medMap["Hydrocortisone Cream"]]
      );

      // Pending prescriptions for pharmacy demo
      const p4 = await client.query(
        `INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, status, instructions)
         VALUES ($1,$2,$3,'pending','Complete the full course of antibiotics') RETURNING id`,
        [c4.rows[0].id, patientIds[1], doc1Id]
      );
      await client.query(
        `INSERT INTO prescription_items (prescription_id, medicine_id, medicine_name, strength, dosage_form, morning, afternoon, night, duration_days, quantity_prescribed, quantity_dispensed, instructions)
         VALUES
           ($1,$2,'Azithromycin','500mg','Tablet',1,0,0,5,5,0,'After breakfast'),
           ($1,$3,'Cetirizine','10mg','Tablet',0,0,1,5,5,0,'At bedtime'),
           ($1,$4,'Pantoprazole','40mg','Tablet',1,0,0,5,5,0,'Before breakfast')`,
        [p4.rows[0].id, medMap["Azithromycin"], medMap["Cetirizine"], medMap["Pantoprazole"]]
      );

      const p5 = await client.query(
        `INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, status, instructions)
         VALUES ($1,$2,$3,'pending','Use sunscreen SPF 50 every morning') RETURNING id`,
        [c5.rows[0].id, patientIds[9], doc2Id]
      );
      await client.query(
        `INSERT INTO prescription_items (prescription_id, medicine_id, medicine_name, strength, dosage_form, morning, afternoon, night, duration_days, quantity_prescribed, quantity_dispensed, instructions)
         VALUES
           ($1,$2,'Adapalene Gel','0.1%','Gel',0,0,1,30,1,0,'Pea-sized amount at night'),
           ($1,$3,'Clindamycin Gel','1%','Gel',1,0,0,30,1,0,'Apply on active spots')`,
        [p5.rows[0].id, medMap["Adapalene Gel"], medMap["Clindamycin Gel"]]
      );

      // Dispensings for p1 & p2
      const d1 = await client.query(
        `INSERT INTO dispensings (clinic_id, prescription_id, patient_id, dispensed_by, status, total_amount, notes)
         VALUES ($1,$2,$3,$4,'completed',60,'Dispensed full course') RETURNING id`,
        [clinicId, p1.rows[0].id, patientIds[0], pharmaId]
      );
      await client.query(
        `INSERT INTO dispensing_items (dispensing_id, prescription_item_id, medicine_id, batch_id, quantity, unit_price, total_price)
         VALUES ($1,$2,$3,$4,15,4.0,60.0)`,
        [d1.rows[0].id, pi1.rows[0].id, medMap["Paracetamol"], batchMap["Paracetamol"]]
      );

      const d2 = await client.query(
        `INSERT INTO dispensings (clinic_id, prescription_id, patient_id, dispensed_by, status, total_amount, notes)
         VALUES ($1,$2,$3,$4,'completed',52,'Dispensed Hydrocortisone tube') RETURNING id`,
        [clinicId, p2.rows[0].id, patientIds[5], pharmaId]
      );
      await client.query(
        `INSERT INTO dispensing_items (dispensing_id, prescription_item_id, medicine_id, batch_id, quantity, unit_price, total_price)
         VALUES ($1,$2,$3,$4,1,52.0,52.0)`,
        [d2.rows[0].id, pi2.rows[0].id, medMap["Hydrocortisone Cream"], batchMap["Hydrocortisone Cream"]]
      );

      // Lab Orders
      const lo1 = await client.query(
        `INSERT INTO lab_orders (clinic_id, consultation_id, patient_id, doctor_id, status, notes, completed_at)
         VALUES ($1,$2,$3,$4,'completed','Routine cardiac panel',NOW()) RETURNING id`,
        [clinicId, c3.rows[0].id, patientIds[4], doc3Id]
      );
      const loi1 = await client.query(
        `INSERT INTO lab_order_items (lab_order_id, lab_test_id, test_name_snapshot, price, status)
         VALUES ($1,$2,'Lipid Profile',850,'completed') RETURNING id`,
        [lo1.rows[0].id, labTestMap["Lipid Profile"]]
      );
      await client.query(
        `INSERT INTO lab_samples (lab_order_item_id, sample_code, sample_type, collected_by, collected_at, status)
         VALUES ($1,'SMP-2026-0001','Serum',$2,NOW(),'collected')`,
        [loi1.rows[0].id, labId]
      );
      await client.query(
        `INSERT INTO lab_reports (lab_order_item_id, uploaded_by, report_summary, ai_explanation, ai_generated, reviewed_by, reviewed_at, status, extracted_values)
         VALUES ($1,$2,'LDL slightly elevated at 142 mg/dL; HDL within normal range.','Your total cholesterol (218 mg/dL) and LDL cholesterol (142 mg/dL) are slightly above the provided reference range. Consider discussing diet and statin adherence with your cardiologist. This summary is informational only and not a diagnosis.',TRUE,$3,NOW(),'reviewed',$4::jsonb)`,
        [
          loi1.rows[0].id,
          labId,
          doc3Id,
          JSON.stringify([
            { test: "Total Cholesterol", value: 218, unit: "mg/dL", range: "< 200", flag: "high" },
            { test: "LDL Cholesterol", value: 142, unit: "mg/dL", range: "< 100", flag: "high" },
            { test: "HDL Cholesterol", value: 48, unit: "mg/dL", range: "> 40", flag: "normal" },
            { test: "Triglycerides", value: 138, unit: "mg/dL", range: "< 150", flag: "normal" },
          ]),
        ]
      );

      const lo2 = await client.query(
        `INSERT INTO lab_orders (clinic_id, consultation_id, patient_id, doctor_id, status, notes)
         VALUES ($1,$2,$3,$4,'ordered','Check infection markers') RETURNING id`,
        [clinicId, c4.rows[0].id, patientIds[1], doc1Id]
      );
      await client.query(
        `INSERT INTO lab_order_items (lab_order_id, lab_test_id, test_name_snapshot, price, status)
         VALUES ($1,$2,'Complete Blood Count (CBC)',450,'ordered'), ($1,$3,'C-Reactive Protein (CRP)',550,'ordered')`,
        [lo2.rows[0].id, labTestMap["Complete Blood Count (CBC)"], labTestMap["C-Reactive Protein (CRP)"]]
      );

      // Invoices (separate consultation, pharmacy, lab)
      const inv1 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, consultation_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-CONS-0001','consultation',$3,600,0,0,600,'paid',$4,$5) RETURNING id`,
        [clinicId, patientIds[0], c1.rows[0].id, yesterday, receptionId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'General Physician Consultation — Dr. Aarav Mehta',1,600,600)`,
        [inv1.rows[0].id]
      );
      await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, transaction_reference, status, received_by) VALUES ($1,600,'upi','UPI2026001','completed',$2)`,
        [inv1.rows[0].id, acctId]
      );

      const inv2 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, consultation_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-CONS-0002','consultation',$3,800,0,0,800,'paid',$4,$5) RETURNING id`,
        [clinicId, patientIds[5], c2.rows[0].id, yesterday, receptionId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'Dermatology Consultation — Dr. Priya Nair',1,800,800)`,
        [inv2.rows[0].id]
      );
      await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, transaction_reference, status, received_by) VALUES ($1,800,'card','POS-4421','completed',$2)`,
        [inv2.rows[0].id, acctId]
      );

      const inv3 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, consultation_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-CONS-0003','consultation',$3,1200,0,0,1200,'partially_paid',$4,$5) RETURNING id`,
        [clinicId, patientIds[4], c3.rows[0].id, yesterday, receptionId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'Cardiology Consultation — Dr. Rohan Kulkarni',1,1200,1200)`,
        [inv3.rows[0].id]
      );
      await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, transaction_reference, status, received_by) VALUES ($1,700,'cash','CASH-009','completed',$2)`,
        [inv3.rows[0].id, acctId]
      );

      const inv4 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, dispensing_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-PHAR-0001','pharmacy',$3,60,0,0,60,'paid',$4,$5) RETURNING id`,
        [clinicId, patientIds[0], d1.rows[0].id, yesterday, pharmaId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'Paracetamol 650mg (15)',15,4,60)`,
        [inv4.rows[0].id]
      );
      await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, status, received_by) VALUES ($1,60,'cash','completed',$2)`,
        [inv4.rows[0].id, pharmaId]
      );

      const inv5 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, dispensing_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-PHAR-0002','pharmacy',$3,52,0,0,52,'unpaid',$4,$5) RETURNING id`,
        [clinicId, patientIds[5], d2.rows[0].id, yesterday, pharmaId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'Hydrocortisone Cream 1% (1)',1,52,52)`,
        [inv5.rows[0].id]
      );

      const inv6 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, lab_order_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-LAB-0001','lab',$3,850,0,0,850,'paid',$4,$5) RETURNING id`,
        [clinicId, patientIds[4], lo1.rows[0].id, yesterday, labId]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'Lipid Profile',1,850,850)`,
        [inv6.rows[0].id]
      );
      await client.query(
        `INSERT INTO payments (invoice_id, amount, payment_method, transaction_reference, status, received_by) VALUES ($1,850,'upi','UPI2026008','completed',$2)`,
        [inv6.rows[0].id, acctId]
      );

      // Consultation unpaid invoice for today's completed visit
      const inv7 = await client.query(
        `INSERT INTO invoices (clinic_id, patient_id, invoice_number, invoice_type, consultation_id, subtotal, discount, tax_amount, total_amount, status, due_date, created_by)
         VALUES ($1,$2,'INV-CONS-0004','consultation',$3,600,0,0,600,'unpaid',$4,$5) RETURNING id`,
        [clinicId, patientIds[1], c4.rows[0].id, today, doc1Id]
      );
      await client.query(
        `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, total_price) VALUES ($1,'General Physician Consultation — Dr. Aarav Mehta',1,600,600)`,
        [inv7.rows[0].id]
      );

      // Expenses
      await client.query(
        `INSERT INTO expenses (clinic_id, category, description, amount, expense_date, payment_method, recorded_by)
         VALUES
           ($1,'Utilities','Clinic electricity & backup power',$2,$3,'bank_transfer',$4),
           ($1,'Lab Consumables','EDTA tubes & reagent kit refill',$5,$3,'upi',$4),
           ($1,'Housekeeping','Monthly sanitization supplies',$6,$3,'cash',$4)`,
        [clinicId, 18500, isoDate(-5), acctId, 6200, 4800]
      );

      // Attendance for today
      for (const s of staffDefs) {
        await client.query(
          `INSERT INTO employee_attendance (staff_id, attendance_date, check_in, status)
           VALUES ($1,$2,$3,'present')
           ON CONFLICT (staff_id, attendance_date) DO NOTHING`,
          [staffMap[s.email], today, makeTimestamptz(today, "08:55")]
        );
      }

      // Notifications
      await client.query(
        `INSERT INTO notifications (clinic_id, recipient_id, title, message, notification_type, status)
         VALUES
           ($1,$2,'Low stock alert','Cefixime 200mg (12 left), Metoprolol 25mg (9 left), Mupirocin 2% (6 left) are below reorder level.','low_stock','pending'),
           ($1,$2,'New prescriptions waiting','2 prescriptions are pending dispensing in Pharmacy.','prescription','pending'),
           ($1,$3,'Pending lab orders','CBC & CRP ordered by Dr. Aarav Mehta awaiting sample collection.','lab_order','pending'),
           ($1,$4,'Clinic live summary','All 3 doctors active today. 3 batches approaching expiry within 30 days.','system','pending')`,
        [clinicId, pharmaId, labId, adminId]
      );

      // Audit logs
      await client.query(
        `INSERT INTO audit_logs (clinic_id, actor_id, action, entity_type, entity_id, reason)
         VALUES
           ($1,$2,'seed.initialized','clinic',$1,'Initial Clinic Bundal demo data created'),
           ($1,$3,'consultation.completed','consultation',$4,'Completed viral pharyngitis consultation'),
           ($1,$5,'pharmacy.dispensed','dispensing',$6,'Dispensed Paracetamol 650mg x15')`,
        [clinicId, adminId, doc1Id, c1.rows[0].id, pharmaId, d1.rows[0].id]
      );
    }

    await client.query("COMMIT");
    console.log("Clinic Bundal seed completed successfully!");
    console.log("Demo password for all accounts:", DEMO_PASSWORD);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
