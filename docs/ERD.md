# Hospital Ops: entity relationship diagram

Drawn from `db/schema.sql` (+ `db/staff.sql`, `db/security.sql`) as loaded by `npm run db:reset`.
GitHub renders the diagram below. Notation: `||` exactly one, `|o` zero or one, `o{` zero or many, `|{` one or many.

```mermaid
erDiagram
    PATIENTS ||--o{ ADMISSIONS : "has visits"
    BEDS |o--o{ ADMISSIONS : "is assigned"
    NURSES |o--o{ ADMISSIONS : "triages"
    WARDS ||--|{ BEDS : "contains"
    WARDS |o--o{ NURSES : "is staffed by"
    DOCTORS ||--o{ DOCTORWARDS : "covers"
    WARDS ||--o{ DOCTORWARDS : "is covered by"
    PATIENTS ||--o{ PATIENTNURSES : "is cared for by"
    NURSES ||--o{ PATIENTNURSES : "cares for"
    PATIENTS ||--o{ APPOINTMENTS : "books"
    DOCTORS ||--o{ APPOINTMENTS : "sees"
    PATIENTS ||--o{ OPERATIONS : "undergoes"
    DOCTORS ||--o{ OPERATIONS : "performs"
    PATIENTS ||--o{ PRESCRIPTIONS : "receives"
    DOCTORS ||--o{ PRESCRIPTIONS : "orders"
    ADMISSIONS |o--o{ INVOICES : "is billed on"
    INVOICES ||--o{ INVOICEOPERATIONS : "lists"
    OPERATIONS ||--o{ INVOICEOPERATIONS : "is billed as"
    INVOICES ||--o{ INVOICEPRESCRIPTIONS : "lists"
    PRESCRIPTIONS ||--o{ INVOICEPRESCRIPTIONS : "is billed as"
    INVOICES ||--o{ INVOICEBEDS : "lists"
    BEDS ||--o{ INVOICEBEDS : "is billed as"
    INVOICES ||--o{ INVOICEAPPOINTMENT : "lists"
    APPOINTMENTS ||--o{ INVOICEAPPOINTMENT : "is billed as"
    DOCTORS |o--o| APP_USERS : "logs in as"
    NURSES |o--o| APP_USERS : "logs in as"

    PATIENTS {
        char nric PK "S1234567A"
        varchar full_name
        date dob
        varchar gender "Female, Male, Other"
        varchar blood_type "A+ ... O-"
        text pre_existing_conditions
        timestamptz archived_at "NULL = active"
    }
    WARDS {
        int ward_id PK
        int floor
        int unit
        varchar ward_class "A, B1, B2, C"
        int bed_capacity ">= 0"
        numeric daily_rate "bed charge per day"
    }
    BEDS {
        int bed_id PK
        int ward_id FK
        varchar occupancy_status "Available, Occupied, Maintenance"
    }
    DOCTORS {
        int doctor_id PK
        varchar doctor_name
        varchar department
        varchar contact
        date resigned_on "NULL = working"
    }
    NURSES {
        int nurse_id PK
        varchar nurse_name
        varchar contact
        int ward_id FK "NULL = unassigned"
        date resigned_on "NULL = working"
    }
    ADMISSIONS {
        int admission_id PK
        char nric FK
        int bed_id FK
        timestamp datetime_in
        timestamp datetime_out
        varchar admission_status "Triage, Pending, Admitted, Discharged, Closed"
        text reported_condition
        text assessed_condition
        varchar urgency "low ... critical"
        int nurse_id FK "triage nurse"
        timestamptz assessed_at
    }
    APPOINTMENTS {
        int appointment_id PK
        char nric FK
        int doctor_id FK
        timestamp scheduled_time
        varchar appointment_type "New, Follow-up, Referral"
        varchar urgency "low ... critical"
        varchar appointment_status "Scheduled, Completed, Cancelled, No-show"
    }
    OPERATIONS {
        int operation_id PK
        char nric FK
        int doctor_id FK
        varchar procedure_name
        varchar operating_room
        timestamp scheduled_start
        timestamp scheduled_end "after start"
        numeric cost
        varchar operation_status "Scheduled, In Progress, Completed, Cancelled"
    }
    PRESCRIPTIONS {
        int prescription_id PK
        char nric FK
        int doctor_id FK
        varchar medication
        numeric cost
    }
    INVOICES {
        int invoice_id PK
        int admission_id FK
        varchar payment_status "Unpaid, Partial, Paid"
        numeric amount_paid "balance = total - paid"
    }
    INVOICEOPERATIONS {
        int invoice_id PK, FK
        int operation_id PK, FK
        numeric cost
    }
    INVOICEPRESCRIPTIONS {
        int invoice_id PK, FK
        int prescription_id PK, FK
        numeric cost
    }
    INVOICEBEDS {
        int invoice_id PK, FK
        int bed_id PK, FK
        numeric cost
    }
    INVOICEAPPOINTMENT {
        int invoice_id PK, FK
        int appointment_id PK, FK
        numeric cost
    }
    PATIENTNURSES {
        char nric PK, FK
        int nurse_id PK, FK
    }
    DOCTORWARDS {
        int doctor_id PK, FK
        int ward_id PK, FK
    }
    APP_USERS {
        int user_id PK
        varchar username "unique"
        text password_hash "scrypt"
        varchar role "admin, doctor, nurse, staff"
        int doctor_id FK
        int nurse_id FK
        boolean is_active
        timestamp created_at
    }
```

## Relationship types

| Kind | Relationships |
|---|---|
| One-to-many (1:N) | Ward → Beds · Patient → Admissions, Appointments, Operations, Prescriptions · Doctor → Appointments, Operations, Prescriptions · Admission → Invoices |
| Many-to-one, optional (N:0..1) | Admission → Bed (no bed while in triage) · Admission → triage Nurse · Nurse → Ward (unassigned allowed) |
| Many-to-many (M:N), via junction tables | Doctor ↔ Ward (`doctorwards`) · Patient ↔ Nurse (`patientnurses`) · Invoice ↔ Operation / Prescription / Bed / Appointment (the four invoice line tables, each with its own `cost`) |
| One-to-zero-or-one (1:0..1) | Doctor / Nurse ↔ login account (`app_users`) |

## Constraints beyond keys

- **CHECK:** status values, blood type, gender, appointment type and urgency, `bed_capacity >= 0`, `daily_rate >= 0`,
  `cost >= 0`, `scheduled_end > scheduled_start`, `datetime_out >= datetime_in`, appointments on a 30-minute slot (`chk_appt_slot`), and the triage rules on admissions
  (`chk_adm_assessment`, `chk_adm_visit_status`).
- **Unique / exclusion:** one open triage visit per patient (partial unique index `triage`); a doctor can't have two
  scheduled appointments at the same time (`appointments_doctor_slot_exclusion`); operations can't overlap in the same
  room or for the same surgeon (`operations_room_clash`, `operations_surgeon_clash`, GiST); an operation or a prescription is
  billed on at most one invoice (`uq_invoiceoperations_operation`, `uq_invoiceprescriptions_prescription`).
- **Triggers** (`db/triggers.sql`, `db/staff.sql`): bed status follows admissions; discharge stamps `datetime_out`;
  admitting checks the bed and the ward's capacity; invoice lines must belong to the invoice's patient; resigned staff
  are taken off their wards and can't be given new work; a patient can only be archived with nothing open, and an
  archived patient can't be given new visits, appointments, operations or prescriptions.
- **Foreign-key actions:** history is protected with `RESTRICT` (e.g. a doctor with appointments can't be deleted),
  junction rows follow their parents with `CASCADE`, and optional links use `SET NULL`.
- **Data rules checked on every load** (`db/data_checks.sql`, `SELECT * FROM data_consistency();`).

## Non-relational part (MongoDB, database `hospital_operations`)

Not in the diagram above. Documents link back by NRIC (and bed, nurse or doctor id), not by foreign keys.

| Collection | Document | Links |
|---|---|---|
| `Telemetry_Collection` (time-series: `timeField` timestamp, `metaField` metadata) | `{ timestamp, metadata: { nric, bed_id }, heart_rate, spo2, bp_systolic, bp_diastolic, temperature }` | `metadata.nric` → patients, `metadata.bed_id` → beds |
| `Telemetry_Hourly` | one per patient per hour: averages, `min`, `max`, `sample_count` | `metadata.nric` → patients |
| `Clinical_Notes_Collection` | `{ nric, author_role, author_id, note_type, content: {…}, created_at }`, free-form `content` | `nric` → patients, `author_id` → doctors / nurses |
