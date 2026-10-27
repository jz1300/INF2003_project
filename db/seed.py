#!/usr/bin/env python3
"""
seed_medical_db.py
Generates fake data for the INF2003 medical schema (PostgreSQL)
and loads it into PostgreSQL by executing numbered INSERT .sql
files in FK-safe order, then resets IDENTITY sequences.

Usage:
    python seed_medical_db.py              # generate + load
    python seed_medical_db.py --generate   # only write .sql files
"""

import os
import sys
import random
import subprocess
from datetime import datetime, timedelta, date
from faker import Faker

fake = Faker()

OUT_DIR = "seed_sql_pg"
os.makedirs(OUT_DIR, exist_ok=True)

# -------------------- DB connection (edit or use env vars) --------------------
DB = {
    "host":     os.getenv("PG_HOST", "127.0.0.1"),
    "port":     os.getenv("PG_PORT", "5432"),
    "user":     os.getenv("PG_USER", "admin"),
    "password": os.getenv("PG_PASS", ""),
    "database": os.getenv("PG_NAME", "INF2003_project"),
}

# -------------------- helpers --------------------
def esc(v):
    """Serialize a Python value to a PostgreSQL literal."""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, datetime):
        return "'" + v.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(v, date):
        return "'" + v.strftime("%Y-%m-%d") + "'"
    # standard_conforming_strings=on → backslashes are literal, only ' needs doubling
    s = str(v).replace("'", "''")
    return f"'{s}'"

def write_insert(fname, table, columns, rows, header=""):
    path = os.path.join(OUT_DIR, fname)
    with open(path, "w", encoding="utf-8") as f:
        if header:
            f.write(f"-- {header}\n")
        f.write(f"-- {table}: {len(rows)} rows\n")
        for row in rows:
            vals = ", ".join(esc(x) for x in row)
            f.write(f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({vals});\n")
    return path

def unique_pairs(a_ids, b_ids, n):
    pairs, tries = set(), 0
    while len(pairs) < n and tries < n * 30:
        pairs.add((random.choice(a_ids), random.choice(b_ids)))
        tries += 1
    return sorted(pairs)

def gen_nric():
    return (
        random.choice("ST")
        + "".join(random.choices("0123456789", k=7))
        + random.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    )

def unique_nrics(n):
    out, seen = [], set()
    while len(out) < n:
        x = gen_nric()
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out

# -------------------- fake domains --------------------
BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
CONDITIONS = [
    "Hypertension", "Type 2 Diabetes", "Asthma", "High cholesterol",
    "Chronic kidney disease", "Arthritis", "Heart disease", None, None, None,
]
DEPARTMENTS = ["Cardiology", "Neurology", "Oncology", "Orthopedics",
               "Pediatrics", "Radiology", "General Surgery", "Internal Medicine"]

WARD_CLASSES = ["A", "B1", "B2", "C"]
PROCEDURES = ["Appendectomy", "Coronary bypass", "Cholecystectomy",
              "Knee replacement", "Cataract surgery", "Hernia repair",
              "Tonsillectomy", "Hip replacement"]
OPERATING_ROOMS = ["OR-1", "OR-2", "OR-3", "OR-4"]
MEDICATIONS = ["Paracetamol", "Amoxicillin", "Ibuprofen", "Metformin",
               "Atorvastatin", "Lisinopril", "Omeprazole", "Salbutamol",
               "Insulin", "Warfarin", "Aspirin", "Amlodipine"]

# =====================================================================
# 1) GENERATE DATA
# =====================================================================
random.seed(42)

# ---- Patients (50) ----
N_PATIENTS = 50
patient_nrics = unique_nrics(N_PATIENTS)
patients_rows = []
for nric in patient_nrics:
    patients_rows.append([
        nric,
        fake.name(),
        fake.date_of_birth(minimum_age=1, maximum_age=95),
        random.choice(BLOOD_TYPES + [None]),
        random.choice(CONDITIONS),
    ])

# ---- Wards (10) ----
N_WARDS = 10
wards_rows = []
for i in range(1, N_WARDS + 1):
    wards_rows.append([
        i,
        random.randint(1, 8),
        random.randint(1, 20),
        random.choice(WARD_CLASSES),
        random.randint(4, 12),
    ])
ward_ids = [w[0] for w in wards_rows]

# ---- Doctors (20) ----
N_DOCTORS = 20
doctors_rows = []
for i in range(1, N_DOCTORS + 1):
    doctors_rows.append([
        i,
        fake.name(),
        random.choice(DEPARTMENTS),
        fake.numerify("+65########"),
    ])
doctor_ids = [d[0] for d in doctors_rows]

# ---- Beds (60) ----
N_BEDS_PER_WARD = 6
bed_ids, bed_ward = [], {}
bid = 1
for w in ward_ids:
    for _ in range(N_BEDS_PER_WARD):
        bed_ids.append(bid)
        bed_ward[bid] = w
        bid += 1

# ---- Admissions (40) — decide statuses first ----
N_ADMISSIONS = 40
admissions_rows = []
occupied_beds = set()
for i in range(1, N_ADMISSIONS + 1):
    nric = random.choice(patient_nrics)
    bed = random.choice(bed_ids)
    tin = fake.date_time_between(start_date="-60d", end_date="now")
    status = random.choices(
        ["Admitted", "Discharged", "Pending"], weights=[6, 3, 1]
    )[0]
    if status == "Discharged":
        tout = tin + timedelta(days=random.randint(1, 14))
        if tout > datetime.now():
            tout = datetime.now()
    else:
        tout = None
        if status == "Admitted":
            occupied_beds.add(bed)
    admissions_rows.append([i, nric, bed, tin, tout, status])

# ---- Beds with consistent occupancy ----
beds_rows = []
for b in bed_ids:
    if b in occupied_beds:
        st = "Occupied"
    else:
        st = random.choices(["Available", "Maintenance"], weights=[9, 1])[0]
    beds_rows.append([b, bed_ward[b], st])

# ---- Nurses (30) ----
N_NURSES = 30
nurses_rows = []
for i in range(1, N_NURSES + 1):
    nurses_rows.append([
        i,
        fake.name(),
        fake.numerify("+65########"),
        random.choice(ward_ids + [None]),
    ])
nurse_ids = [n[0] for n in nurses_rows]

# ---- Appointments (80) ----
N_APPOINTMENTS = 80
appointment_rows = []
for i in range(1, N_APPOINTMENTS + 1):
    appointment_rows.append([
        i,
        random.choice(patient_nrics),
        random.choice(doctor_ids),
        fake.date_time_between(start_date="-90d", end_date="+30d"),
        random.choices(
            ["Scheduled", "Completed", "Cancelled", "No-show"],
            weights=[4, 5, 1, 1],
        )[0],
    ])

# ---- Operations (30) ----
N_OPS = 30
op_rows = []
for i in range(1, N_OPS + 1):
    op_rows.append([
        i,
        random.choice(patient_nrics),
        random.choice(doctor_ids),
        random.choice(PROCEDURES),
        random.choice(OPERATING_ROOMS + [None]),
        random.choices(
            ["Scheduled", "In Progress", "Completed", "Cancelled"],
            weights=[3, 1, 5, 1],
        )[0],
    ])
op_ids = [o[0] for o in op_rows]

# ---- Invoices (40) ----
N_INVOICES = 40
invoice_rows = []
adm_ids = [a[0] for a in admissions_rows]
for i in range(1, N_INVOICES + 1):
    invoice_rows.append([
        i,
        random.choice(adm_ids + [None]),
        random.choices(["Unpaid", "Partial", "Paid"], weights=[4, 2, 4])[0],
    ])
invoice_ids = [inv[0] for inv in invoice_rows]

# ---- Prescriptions (60) ----
N_RX = 60
rx_rows = []
for i in range(1, N_RX + 1):
    rx_rows.append([
        i,
        random.choice(patient_nrics),
        random.choice(doctor_ids),
        random.choice(MEDICATIONS),
    ])
rx_ids = [r[0] for r in rx_rows]

# ---- Junction tables ----
io_rows = [
    [inv, op, round(random.uniform(50, 5000), 2)]
    for inv, op in unique_pairs(invoice_ids, op_ids, 40)
]
ip_rows = [
    [inv, rx, round(random.uniform(5, 200), 2)]
    for inv, rx in unique_pairs(invoice_ids, rx_ids, 50)
]
ib_rows = [
    [inv, bed, round(random.uniform(50, 500), 2)]
    for inv, bed in unique_pairs(invoice_ids, bed_ids, 30)
]
pn_rows = [
    [nric, nid] for nric, nid in unique_pairs(patient_nrics, nurse_ids, 60)
]
dw_rows = [
    [d, w] for d, w in unique_pairs(doctor_ids, ward_ids, 30)
]

# =====================================================================
# 2) WRITE SQL FILES (FK-safe numbered order)
#    NOTE: PostgreSQL folds unquoted identifiers to lowercase, so
#          table names below are the actual catalog names.
# =====================================================================
files = [
    write_insert("01_patients.sql", "patients",
                 ["nric", "full_name", "dob", "blood_type", "pre_existing_conditions"],
                 patients_rows),
    write_insert("02_wards.sql", "wards",
                 ["ward_id", "floor", "unit", "ward_class", "bed_capacity"],
                 wards_rows),
    write_insert("03_doctors.sql", "doctors",
                 ["doctor_id", "doctor_name", "department", "contact"],
                 doctors_rows),
    write_insert("04_beds.sql", "beds",
                 ["bed_id", "ward_id", "occupancy_status"],
                 beds_rows),
    write_insert("05_nurses.sql", "nurses",
                 ["nurse_id", "nurse_name", "contact", "ward_id"],
                 nurses_rows),
    write_insert("06_admissions.sql", "admissions",
                 ["admission_id", "nric", "bed_id", "datetime_in",
                  "datetime_out", "admission_status"],
                 admissions_rows),
    write_insert("07_appointments.sql", "appointments",
                 ["appointment_id", "nric", "doctor_id",
                  "scheduled_time", "appointment_status"],
                 appointment_rows),
    write_insert("08_operations.sql", "operations",
                 ["operation_id", "nric", "doctor_id", "procedure_name",
                  "operating_room", "operation_status"],
                 op_rows),
    write_insert("09_invoices.sql", "invoices",
                 ["invoice_id", "admission_id", "payment_status"],
                 invoice_rows),
    write_insert("10_prescriptions.sql", "prescriptions",
                 ["prescription_id", "nric", "doctor_id", "medication"],
                 rx_rows),
    write_insert("11_invoice_operations.sql", "invoiceoperations",
                 ["invoice_id", "operation_id", "cost"], io_rows),
    write_insert("12_invoice_prescriptions.sql", "invoiceprescriptions",
                 ["invoice_id", "prescription_id", "cost"], ip_rows),
    write_insert("13_invoice_beds.sql", "invoicebeds",
                 ["invoice_id", "bed_id", "cost"], ib_rows),
    write_insert("14_patient_nurses.sql", "patientnurses",
                 ["nric", "nurse_id"], pn_rows),
    write_insert("15_doctor_wards.sql", "doctorwards",
                 ["doctor_id", "ward_id"], dw_rows),
]

# ---- Sequence reset (critical: we inserted explicit IDs) ----
IDENTITY_TABLES = [
    ("wards", "ward_id"),
    ("doctors", "doctor_id"),
    ("beds", "bed_id"),
    ("nurses", "nurse_id"),
    ("admissions", "admission_id"),
    ("appointments", "appointment_id"),
    ("operations", "operation_id"),
    ("invoices", "invoice_id"),
    ("prescriptions", "prescription_id"),
]
seq_lines = ["-- Reset IDENTITY sequences after explicit-ID inserts"]
for tbl, col in IDENTITY_TABLES:
    seq_lines.append(
        f"SELECT setval(pg_get_serial_sequence('{tbl}', '{col}'), "
        f"COALESCE((SELECT MAX({col}) FROM {tbl}), 0) + 1, false);"
    )
seq_path = os.path.join(OUT_DIR, "99_reset_sequences.sql")
with open(seq_path, "w", encoding="utf-8") as f:
    f.write("\n".join(seq_lines) + "\n")
files.append(seq_path)

print(f"Wrote {len(files)} SQL files to ./{OUT_DIR}/")
for f in files:
    print("  ", f)

# =====================================================================
# 3) LOAD IN ORDER (skipped with --generate)
# =====================================================================
if "--generate" not in sys.argv:
    env = os.environ.copy()
    env["PGPASSWORD"] = DB["password"]
    base_cmd = [
        "C:/Program Files/PostgreSQL/16/pgAdmin 4/runtime/psql.exe",
        "-h", DB["host"],
        "-p", DB["port"],
        "-U", DB["user"],
        "-d", DB["database"],
        "-v", "ON_ERROR_STOP=1",
        "-q",
        "-f",
    ]
    for f in files:
        print(f"Loading {f} ...")
        r = subprocess.run(base_cmd + [f], env=env)
        if r.returncode != 0:
            sys.exit(f"ERROR: failed loading {f}")
    print("✅ All seed data loaded and sequences reset.")
else:
    print("(--generate set: skipping DB load)")