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

# Prices used on invoices (the schema has no price columns yet, HTA 1.2).
BED_RATE_PER_DAY = {"A": 498, "B1": 275, "B2": 79, "C": 35}   # by ward class
OPERATION_PRICE = {"Appendectomy": 4200, "Coronary bypass": 28500, "Cholecystectomy": 5600,
                   "Knee replacement": 16800, "Cataract surgery": 2600, "Hernia repair": 3900,
                   "Tonsillectomy": 2300, "Hip replacement": 18200}
MEDICATION_PRICE = {"Paracetamol": 6.5, "Amoxicillin": 18.4, "Ibuprofen": 9.8, "Metformin": 24.6,
                    "Atorvastatin": 32.9, "Lisinopril": 21.3, "Omeprazole": 16.75, "Salbutamol": 28.5,
                    "Insulin": 86, "Warfarin": 19.2, "Aspirin": 5.9, "Amlodipine": 14.8}

# The data follows the rules in db/data_checks.sql (HTA 1.4), which db:reset and Docker check on load:
#   a bed has at most one admitted patient; a patient has at most one current stay; a patient's
#   stays don't overlap; bed status matches the admissions; wards stay within capacity; every
#   invoice line is the invoice patient's own charge; nothing is billed twice.

# =====================================================================
# 1) GENERATE DATA
# =====================================================================
random.seed(42)

# ---- Patients (50) ----
N_PATIENTS = 50
patient_nrics = unique_nrics(N_PATIENTS)
patients_rows = []
for nric in patient_nrics:
    gender = random.choice(["Female", "Male"])
    patients_rows.append([
        nric,
        fake.name_female() if gender == "Female" else fake.name_male(),
        fake.date_of_birth(minimum_age=1, maximum_age=95),
        gender,
        random.choice(BLOOD_TYPES + [None]),
        random.choice(CONDITIONS),
    ])

# ---- Wards (10) ----
N_WARDS = 10
wards_rows = []
for i in range(1, N_WARDS + 1):
    ward_cls = random.choice(WARD_CLASSES)
    wards_rows.append([
        i,
        random.randint(1, 8),
        random.randint(1, 20),
        ward_cls,
        random.randint(4, 12),
        BED_RATE_PER_DAY[ward_cls],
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

# ---- Beds: decide which are under maintenance first (never admitted into) ----
ward_capacity = {w[0]: w[4] for w in wards_rows}
ward_class = {w[0]: w[3] for w in wards_rows}
maintenance_beds = {b for b in bed_ids if random.random() < 0.1}

# ---- Admissions (40) ----
# 'Admitted' = in a bed now; 'Discharged' = a finished stay; 'Pending' = an older visit that
# was waiting for a bed (no bed, no triage assessment).
N_ADMISSIONS = 40
NOW = datetime.now().replace(microsecond=0)
admissions_rows = []
occupied_beds = set()                   # beds with an admitted patient
current_patients = set()                # patients with an admitted stay
stays = {n: [] for n in patient_nrics}  # nric -> [(in, out or None)] of admitted/discharged stays
admitted_per_ward = {w: 0 for w in ward_ids}

def overlaps(nric, start, end):
    """True if [start, end) overlaps one of the patient's stays (end None = still in hospital)."""
    far = datetime.max
    return any(start < (o or far) and s < (end or far) for s, o in stays[nric])

for i in range(1, N_ADMISSIONS + 1):
    status = random.choices(["Admitted", "Discharged", "Pending"], weights=[6, 3, 1])[0]
    for _ in range(200):  # try until the stay fits the rules
        nric = random.choice(patient_nrics)
        tin = fake.date_time_between(start_date="-60d", end_date="-1d").replace(microsecond=0)
        if status == "Pending":
            admissions_rows.append([i, nric, None, tin, None, status])
            break
        if status == "Admitted":
            free = [b for b in bed_ids if b not in occupied_beds and b not in maintenance_beds
                    and admitted_per_ward[bed_ward[b]] < ward_capacity[bed_ward[b]]]
            if nric in current_patients or not free or overlaps(nric, tin, None):
                continue
            bed = random.choice(free)
            occupied_beds.add(bed)
            current_patients.add(nric)
            admitted_per_ward[bed_ward[bed]] += 1
            stays[nric].append((tin, None))
            admissions_rows.append([i, nric, bed, tin, None, status])
            break
        tout = min(tin + timedelta(days=random.randint(1, 14)), NOW)
        if overlaps(nric, tin, tout):
            continue
        bed = random.choice([b for b in bed_ids if b not in maintenance_beds])
        stays[nric].append((tin, tout))
        admissions_rows.append([i, nric, bed, tin, tout, status])
        break
    else:
        sys.exit(f"Could not place admission {i} without breaking the rules; lower N_ADMISSIONS")

# ---- Beds with consistent occupancy ----
beds_rows = []
for b in bed_ids:
    st = "Occupied" if b in occupied_beds else "Maintenance" if b in maintenance_beds else "Available"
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
        None,   # scheduled_time: set after the operations below, on a free 30-minute clinic slot
        random.choices(["New", "Follow-up", "Referral"], weights=[6, 3, 1])[0],          # type
        random.choices(["low", "medium", "high", "critical"], weights=[14, 4, 2, 1])[0], # urgency
        random.choices(
            ["Scheduled", "Completed", "Cancelled", "No-show"],
            weights=[4, 5, 1, 1],
        )[0],
    ])

# ---- Operations (30) ----
# Each operation gets its own time slot (no room or surgeon clashes), placed by status:
# completed/cancelled in the past, in progress today, scheduled in the future.
PROCEDURE_HOURS = {"Appendectomy": 1.5, "Coronary bypass": 5, "Cholecystectomy": 2, "Knee replacement": 3,
                   "Cataract surgery": 1, "Hernia repair": 1.5, "Tonsillectomy": 1, "Hip replacement": 3}
TODAY = NOW.replace(hour=0, minute=0, second=0)
N_OPS = 30
op_rows = []
slot_no = {}
next_today = TODAY + timedelta(hours=7)   # today's operations run back to back, 30 min apart
for i in range(1, N_OPS + 1):
    proc = random.choice(PROCEDURES)
    status = random.choices(["Scheduled", "In Progress", "Completed", "Cancelled"], weights=[3, 1, 5, 1])[0]
    k = slot_no[status] = slot_no.get(status, -1) + 1
    if status == "In Progress":
        start = next_today
        next_today = start + timedelta(hours=PROCEDURE_HOURS[proc], minutes=30)
    else:
        first_day = {"Completed": -60, "Cancelled": -20, "Scheduled": 2}[status]
        start = TODAY + timedelta(days=first_day + 2 * k, hours=9 if i % 2 else 13)
    end = start + timedelta(hours=PROCEDURE_HOURS[proc])
    op_rows.append([
        i,
        random.choice(patient_nrics),
        random.choice(doctor_ids),
        proc,
        random.choice(OPERATING_ROOMS + [None]),
        start,
        end,
        OPERATION_PRICE[proc],   # cost
        status,
    ])
op_ids = [o[0] for o in op_rows]

# Appointment times (HTA 2.3): a 30-minute clinic slot on a weekday, 09:00-16:30 (schema CHECK chk_appt_slot).
# Scheduled ones are in the next 4 weeks, the rest in the last 3 months. A doctor never has two appointments
# in one slot, or one during their own operation (data_consistency() checks this).
SLOT_TIMES = [(9 + k // 2, (k % 2) * 30) for k in range(16)]
def weekdays(first, last):
    return [TODAY + timedelta(days=d) for d in range(first, last + 1) if (TODAY + timedelta(days=d)).weekday() < 5]
PAST_DAYS, FUTURE_DAYS = weekdays(-90, -1), weekdays(1, 28)
busy_slots = set()
for row in appointment_rows:
    doctor, status = row[2], row[6]
    while True:
        h, m = random.choice(SLOT_TIMES)
        t = random.choice(FUTURE_DAYS if status == "Scheduled" else PAST_DAYS).replace(hour=h, minute=m, second=0, microsecond=0)
        in_surgery = any(o[2] == doctor and o[8] != "Cancelled" and o[5] < t + timedelta(minutes=30) and t < o[6]
                         for o in op_rows)
        if (doctor, t) not in busy_slots and not in_surgery:
            busy_slots.add((doctor, t))
            row[3] = t
            break

# ---- Prescriptions (60) ----
N_RX = 60
rx_rows = []
for i in range(1, N_RX + 1):
    med = random.choice(MEDICATIONS)
    rx_rows.append([
        i,
        random.choice(patient_nrics),
        random.choice(doctor_ids),
        med,
        MEDICATION_PRICE[med],   # cost
    ])
rx_ids = [r[0] for r in rx_rows]

# ---- Invoices and their lines ----
# One final invoice per discharged stay: the bed for every day of the stay (rate by ward class),
# plus the patient's completed operations and prescriptions on their last stay if they are no
# longer in hospital. Every other current stay gets an interim pharmacy invoice; its bed and
# operations are left for checkout. Every line is the invoice patient's own charge, billed once.
invoice_rows, io_rows, ip_rows, ib_rows = [], [], [], []
billed_ops, billed_rx = set(), set()
by_start = sorted(admissions_rows, key=lambda a: (a[3], a[0]))
last_discharged = {a[1]: a[0] for a in by_start if a[5] == "Discharged"}

def stay_days(tin, tout):
    return max(1, -(-int((tout - tin).total_seconds()) // 86400))  # part-days count as whole days

for adm_id, nric, bed, tin, tout, status in by_start:
    if status == "Discharged":
        inv = len(invoice_rows) + 1
        invoice_rows.append([inv, adm_id, random.choices(["Unpaid", "Partial", "Paid"], weights=[2, 2, 6])[0]])
        ib_rows.append([inv, bed, round(stay_days(tin, tout) * BED_RATE_PER_DAY[ward_class[bed_ward[bed]]], 2)])
        if nric not in current_patients and last_discharged[nric] == adm_id:
            for op_id, op_nric, _, _, _, _, _, op_cost, op_status in op_rows:
                if op_nric == nric and op_status == "Completed" and op_id not in billed_ops:
                    billed_ops.add(op_id)
                    io_rows.append([inv, op_id, op_cost])
            for rx_id, rx_nric, _, _, rx_cost in rx_rows:
                if rx_nric == nric and rx_id not in billed_rx:
                    billed_rx.add(rx_id)
                    ip_rows.append([inv, rx_id, rx_cost])
    elif status == "Admitted" and adm_id % 2 == 0:
        mine = [r for r in rx_rows if r[1] == nric and r[0] not in billed_rx]
        if not mine:
            continue
        inv = len(invoice_rows) + 1
        invoice_rows.append([inv, adm_id, random.choice(["Partial", "Paid"])])
        for rx_id, _, _, _, rx_cost in mine:
            billed_rx.add(rx_id)
            ip_rows.append([inv, rx_id, rx_cost])

# amount_paid (HTA 2.7) matches the status: Unpaid = 0, Partial = part of the total, Paid = the total.
invoice_total = {}
for inv_id, _, cost in io_rows + ip_rows + ib_rows:
    invoice_total[inv_id] = round(invoice_total.get(inv_id, 0) + cost, 2)
for row in invoice_rows:
    total = invoice_total.get(row[0], 0)
    paid = {"Unpaid": 0, "Paid": total}.get(row[2], round(total * random.uniform(0.3, 0.7), 2))
    row.append(paid)
invoice_ids = [inv[0] for inv in invoice_rows]

# ---- Junction tables ----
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
                 ["nric", "full_name", "dob", "gender", "blood_type", "pre_existing_conditions"],
                 patients_rows),
    write_insert("02_wards.sql", "wards",
                 ["ward_id", "floor", "unit", "ward_class", "bed_capacity", "daily_rate"],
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
                  "scheduled_time", "appointment_type", "urgency", "appointment_status"],
                 appointment_rows),
    write_insert("08_operations.sql", "operations",
                 ["operation_id", "nric", "doctor_id", "procedure_name",
                  "operating_room", "scheduled_start", "scheduled_end", "cost", "operation_status"],
                 op_rows),
    write_insert("09_invoices.sql", "invoices",
                 ["invoice_id", "admission_id", "payment_status", "amount_paid"],
                 invoice_rows),
    write_insert("10_prescriptions.sql", "prescriptions",
                 ["prescription_id", "nric", "doctor_id", "medication", "cost"],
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