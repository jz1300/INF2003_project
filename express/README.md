# Hospital Express API

API for the React frontend: PostgreSQL for hospital records, MongoDB for vitals telemetry.

## Setup

```powershell
cd express
npm install
Copy-Item .env.example .env
# Edit .env with the PostgreSQL database credentials.
npm run db:reset      # (re)build the PostgreSQL database from db/load-order.txt; asks first
npm run dev
```

`npm run db:reset` (`scripts/reset-db.js`, HTA 1.4) drops the database named in `PGDATABASE`, creates it again,
loads schema, seeds, triggers, indexes, views and `security.sql`, and prints the row counts. With Docker
(`docker compose up -d` in the project folder) the database is loaded on the first start instead; see `SETUP.md`.

The API listens on port 3000 and mounts routes under `/api`.
`GET /api/health` reports whether PostgreSQL and MongoDB are reachable.

## Structure

- `src/server.js`: loads `.env`, starts the server, closes both databases on shutdown
- `src/app.js`: middleware, mounts each route file, error handler
- `src/db.js`: PostgreSQL pool and MongoDB client
- `src/routes/`: one file per area (`dashboard.js`, `patients.js`, `invoices.js`, ...).
  `crud.js` is the generic CRUD for every table and is mounted last.

To add a route: create a file in `src/routes/`, then add one `import` and one
`app.use(...)` line in `src/app.js`, above the `crudRouter` line.

## Login and security (HTA 4.3)

Every route except `GET /api/health` and `POST /api/auth/login` needs a login.

1. **Create the accounts and database roles once.** `npm run db:reset` and Docker already do this.
   To add them to an existing database, run this after `schema.sql`, the seed files,
   `views.sql` and `triggers.sql`, as the database owner:
   ```powershell
   psql -U admin -d INF2003_project -f db/security.sql
   ```
   It creates the `app_users` table and four test accounts. All four use the password
   written in `db/security.sql`.

   | Username | Role | Linked to |
   |---|---|---|
   | `admin` | admin | — |
   | `dr.gonzalez` | doctor | doctor 1 |
   | `nurse.obrien` | nurse | nurse 1 |
   | `frontdesk` | staff (front desk / billing) | — |

2. **Recommended: connect the API with the least-privilege role.** Set these in `.env`, after
   changing the role's password with `ALTER ROLE hospital_app PASSWORD '...'`:
   ```
   PGUSER=hospital_app
   PGPASSWORD=<that password>
   ```
   `hospital_app` can read and write rows, but it can't create, alter or drop tables, and it can
   only read `app_users`. `hospital_readonly` is SELECT-only, for reports, and can't see `app_users`.
3. Set `AUTH_SECRET` in `.env`; see `.env.example`.

The React app has a login page at `/login`. From a terminal:
```powershell
$t = (Invoke-RestMethod -Method Post http://localhost:3000/api/auth/login -ContentType 'application/json' `
      -Body '{"username":"admin","password":"<password>"}').token
Invoke-RestMethod http://localhost:3000/api/patients -Headers @{ Authorization = "Bearer $t" }
```

**What each role may do.** The rules are in `src/auth.js` (`POLICY`).
- Every logged-in role can read everything, except clinical notes (`/api/notes`), which only
  admins, doctors and nurses can read.
- Deleting anything is admin-only.
- Changing data:

| Area | Roles |
|---|---|
| patients | all roles |
| triage | nurse, admin |
| notes, admissions | doctor, nurse, admin |
| appointments | doctor, staff, admin |
| operations, prescriptions | doctor, admin |
| invoices, billing, invoice lines, report-view refresh | staff, admin |
| wards, beds, doctors, nurses, staff assignments, anything new | admin only |

- Doctors and nurses can only write and edit clinical notes as themselves. A nurse can only
  record a triage as themselves.

**Other protections.**
- **Passwords:** stored as salted scrypt hashes. The API gives the same "wrong username or password"
  message, with the same timing, whether or not the username exists.
- **Failed logins:** after 5 wrong passwords, that username is locked for 15 minutes from that address.
- **Tokens:** signed tokens (HS256) that expire after 8 hours. A token that has been edited,
  is unsigned or has expired gets a 401.
- **SQL injection:** every SQL value is a `$1` parameter. Table and column names come from fixed lists
  in the code, never from the request.
- **Input checks:** `src/validation.js` checks every CRUD write (types, lengths, NRIC format, dates,
  amounts, status values from the CHECK constraints), and the ids in the URL. Bad input gets a 400
  that lists every problem, and database type errors become a 400 instead of a 500. The database
  constraints still apply after that.
- **Headers:** responses send `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and
  `Cache-Control: no-store`, so patient data isn't cached.

## Main routes

- CRUD: `/api/patients`, `/api/wards`, `/api/doctors`, `/api/beds`, `/api/nurses`,
  `/api/admissions`, `/api/appointments`, `/api/operations`, `/api/invoices`,
  `/api/prescriptions`
- Junction-table CRUD: `/api/invoiceoperations`, `/api/invoiceprescriptions`,
  `/api/invoicebeds`, `/api/invoiceappointment`, `/api/patientnurses`, `/api/doctorwards`
- Frontend workflows: `/api/dashboard/summary`, `/api/billing/preview/:admissionId`,
  `/api/invoices/:id`, `/api/admissions/:id/discharge`
- Views: `GET /api/views` and `GET /api/views/:viewName`
- Wards and staff (HTA 2.4): `GET /api/wards/staffing[?ward_id=3]` returns every ward with its bed counts
  (`total_beds`, `available`, `occupied`, `maintenance`, `free_capacity`) **and** its staff: `doctors`
  (from `doctorwards`) and `nurses` (from `nurses.ward_id`), with `doctor_count` / `nurse_count`. It reads the
  `v_ward_staffing` view (`db/views.sql`); the Wards page shows it. `GET /api/wards/availability` (beds only) is unchanged.
- Staff management (HTA 2.4, admin only): add and edit staff, wards and beds through the CRUD routes
  (`POST`/`PATCH /api/doctors`, `/api/nurses`, `/api/wards`, `/api/beds`, `POST`/`DELETE /api/doctorwards/:doctorId/:wardId`).
  **Resigned staff:** `PATCH /api/doctors/:id` (or `/api/nurses/:id`) with `{ "resigned_on": "2026-11-26" }`; `null` reinstates.
  `db/staff.sql` then takes them off their wards and refuses new appointments, operations, prescriptions,
  ward assignments or triage visits for them (400 with the reason). Deleting staff who still have records
  answers 409 "Mark them as resigned instead". The Staff and Wards pages have these actions for admins.
- Patients (HTA 2.1, `src/routes/patients.js`):
  - `GET /api/patients?q=&blood_type=A%2B&gender=Female&status=admitted|waiting|none&archived=include|only`
    searches and filters. Each row has `current_status` (the open visit: Triage, Pending, Admitted, or null).
    Archived patients are left out unless `archived` asks for them.
  - `DELETE /api/patients/:nric` (admin) **archives** the patient (`archived_at`) instead of deleting, so visits,
    bills and notes are kept. 409 if a visit, appointment or operation is still open. `POST /api/patients/:nric/restore`
    (admin) brings them back. While archived, `db/triggers.sql` refuses new visits, appointments, operations and
    prescriptions for them.
  - `GET /api/patients/:nric/overview` returns the whole record: patient, admissions, appointments, operations,
    prescriptions, bills (with ward / procedure / pharmacy totals), vitals and notes (notes only for admin,
    doctor, nurse). The patient record page shows these under **Full history**.
- Appointments (HTA 2.3, `src/routes/appointments.js`). The clinic books **weekdays, 09:00 to 17:00, in 30-minute
  slots**. Times are local clinic time (`CLINIC_TIMEZONE`, default `Asia/Singapore`), sent as `2026-12-01T10:30`.
  - `GET /api/appointments?status=&doctor_id=&nric=&q=&from=&to=&type=&urgency=` searches and filters
    (`from`/`to` are dates, both included; `q` = patient name or NRIC). Rows include `full_name`, `doctor_name`, `department`.
  - `GET /api/appointments/slots?doctor_id=3&date=2026-12-01` is the doctor's day: 16 slots, each `available` or with
    a `reason` (`booked`, `surgery`, `past`, `resigned`) and the `appointment` / `operation` in it. Booking offers
    the free ones; the Appointments page shows it as **Doctor's day**.
  - `GET /api/appointments/suggest?nric=&urgency=[&department=][&doctor_id=]` offers slots by the patient's
    **condition** (latest triage assessment or pre-existing conditions → department, e.g. heart disease → Cardiology;
    under 16 → Pediatrics), **urgency** (seen within critical 1 day, high 3, medium 7, low 14) and the doctors'
    **availability** (earliest free slots, a `generate_series` query). The booking form lists them.
  - `POST /api/appointments` `{ nric, doctor_id, scheduled_time, appointment_type?, urgency? }` books. 400 if the time
    is off the slot grid, outside hours, at a weekend or in the past; 409 if the doctor is booked or in surgery then,
    or the patient already has an appointment at that time.
  - `PATCH /api/appointments/:id/reschedule` `{ scheduled_time, doctor_id? }`, `PATCH .../cancel`,
    `PATCH .../outcome` `{ appointment_status: "Completed" | "No-show" }` (only once the time has passed).
    Only `Scheduled` appointments can be changed (409 otherwise).
  - The database backs this up: `chk_appt_slot` (on a :00 / :30 slot), `appointments_doctor_slot_exclusion`
    (no double booking), and `data_consistency()` checks no appointment falls in that doctor's operation.
- Operation scheduling (HTA 2.5, `src/routes/operations.js`). Times are local clinic time, sent as `2026-12-01T09:00`.
  - `POST /api/operations` `{ nric, doctor_id, procedure_name, operating_room, scheduled_start, scheduled_end, cost? }`
    (doctor or admin). It must start in the future, be at most 16 hours long and have a room. **Clashes get a 409 that
    names what is in the way:** the room is booked, the surgeon is operating, the surgeon has an appointment then, or
    the patient is already in another operation.
  - `PATCH /api/operations/:id/reschedule` `{ scheduled_start, scheduled_end, operating_room?, doctor_id? }` (Scheduled only,
    same clash checks). `PATCH /api/operations/:id/status` `{ operation_status }`: Scheduled → In Progress (from an hour
    before the start) or Cancelled; In Progress → Completed or Cancelled; Completed and Cancelled are final. A completed
    operation is offered at checkout with its cost.
  - `GET /api/operations?status=&doctor_id=&room=&nric=&from=&to=` lists with names; `GET /api/operations/schedule?date=&days=1..14`
    is the operating schedule **by room and by surgeon**; `GET /api/operations/procedures` gives each procedure's usual
    cost and length (the form fills them in) and the rooms OR-1 to OR-4.
  - The database refuses clashes too: exclusion constraints `operations_room_clash` and `operations_surgeon_clash`
    (`db/indexes.sql`, `btree_gist`) stop two operations that aren't cancelled from overlapping in one room or for one surgeon.
- Pharmacy orders (HTA 2.6, `src/routes/prescriptions.js`):
  - `POST /api/prescriptions` `{ nric, doctor_id, medication, cost }` (doctor or admin; a doctor orders only as
    themselves). Every field is validated; `cost` is required (0 or more, 2 decimals).
  - `GET /api/prescriptions[?nric=][&billed=yes|no]` lists orders with the patient's and doctor's names and
    `invoice_id` (null = not billed yet). `GET /api/prescriptions/medications` gives each medication's usual price,
    which the order form fills in.
  - Orders show on the patient record (**Full history → Prescriptions**) and in the checkout preview until billed.
- Billing checkout (HTA 2.7, `src/routes/billing.js`, `src/routes/invoices.js`). **Linking rule:** an invoice belongs to
  one admitted or discharged stay; it bills that stay's bed (once per stay) and the same patient's completed operations
  and prescriptions that are on no invoice yet. An operation or prescription can only ever be billed once (unique indexes).
  - `GET /api/billing/preview/:admissionId` lists what can be billed, each with its stored price; the checkout screen
    fills in **bed = days × the ward's `daily_rate`**, the operation's `cost` and the prescription's `cost` (staff can change
    them or void a line). It also returns `patient_outstanding` (owed on earlier invoices).
  - `POST /api/invoices` `{ admission_id, beds:[{bed_id,cost}], operations:[{operation_id,cost}], prescriptions:[{prescription_id,cost}] }`
    checks every line against the linking rule (409 with the reasons) and creates everything in one transaction.
  - Payments: `invoices.amount_paid` holds the money received. `PATCH /api/invoices/:id/payment` with `{ "amount": 150 }`
    records a part payment, `{ "payment_status": "Paid" }` settles the rest. The status follows the money
    (0 = Unpaid, part = Partial, all = Paid); `data_consistency()` checks they agree.
  - `POST /api/invoices/:id/void-line` `{ kind: "bed" | "operation" | "prescription", id }` takes a wrong charge off an
    unsettled invoice (it can be billed again). Staff and admin only, so a nurse can't void a bill.
  - Balances: `GET /api/invoices?status=Outstanding` (not fully paid; each row has `total_amount`, `amount_paid`, `balance`),
    `GET /api/billing/balances` (each patient's billed, paid and outstanding, from view `v_patient_balances`).
    The Billing page shows **Outstanding balances**; the patient record's **Bills** tab shows paid and balance.
- Dashboard (HTA 1.7): each role sees its own menu (`src/routes.ts` `NAV_ITEMS[].roles`; `RequireRole` shows "not
  available for your role" for a typed-in address; the API still enforces `POLICY`). The patient record is the
  patient overview: details, latest vitals, full history, nurses and clinical notes. Doctors and nurses write notes
  there (**Write note**, stored in MongoDB as `{ note_type: "clinical", content: { category, text } }`) and search
  them by keyword. AI use is declared in `docs/AI_DECLARATION.md`.
- Complex queries (HTA 4.2): `db/complex_queries.sql` holds 8 named queries (occupancy rate per ward, doctor workload
  per week, top procedures by revenue, patients whose balance is above the average, length of stay by ward class,
  monthly billing trend, no-show rate by doctor, gaps between a patient's stays), using aggregates with `FILTER`,
  nested and correlated subqueries, CTEs and window functions (`RANK`, `DENSE_RANK`, `NTILE`, `ROW_NUMBER`, `LAG`,
  `SUM/AVG OVER`). `GET /api/reports` lists them and `GET /api/reports/:name` runs one in a read-only transaction
  (admin, doctor, staff); the **Reports** page shows them. `npm run docs:queries` writes `docs/COMPLEX_QUERIES.md`
  with each query and its output on the seed data.
- Database diagram (HTA 1.2): `docs/ERD.md` shows every table, column and relationship (GitHub draws it).
- Data consistency (HTA 1.4): `SELECT * FROM data_consistency();` (`db/data_checks.sql`) lists 14 rules the data
  must follow (one admitted patient per bed, one current stay per patient, invoice lines belong to the invoice's
  patient, nothing billed twice, no appointment during the doctor's operation, no overlapping operations, ...). `npm run db:reset` and Docker stop if the seed data breaks one.
- Clinical notes (MongoDB `Clinical_Notes_Collection`, `src/routes/notes.js`):
  - `GET /api/notes?nric=S1234567A` lists a patient's notes, newest first. Optional
    filters: `q` (keyword search), `note_type`, `author_role`, `author_id`, `admission_id`, `limit`.
  - `GET`, `PATCH` and `DELETE /api/notes/:id`. PATCH changes only `content` and `admission_id`.
  - `POST /api/notes` with body `{ nric, author_role, author_id, note_type, content, admission_id? }`.
  - `POST /api/triage` creates a PostgreSQL visit with its assessment and assigns the nurse in
    `patientnurses` in the same transaction. MongoDB remains available for clinical notes.

- Vitals threshold alerts (MongoDB `Telemetry_Collection`, `src/routes/alerts.js`).
  A reading is an alert when a vital is below `min` or above `max` in
  `GET /api/alerts/thresholds`. These are the same numbers as `src/lib/vitals.ts`.
  - `GET /api/alerts[?nric=]` returns current alerts: each patient's latest reading, if out of range.
    The dashboard summary's `vitals_alerts` uses this.
  - `GET /api/alerts/history?nric=&from=&to=&limit=` returns every out-of-range reading
    in the time window, newest first.
  - Each alert is `{ nric, bed_id, timestamp, vital, value }`. Readings are accepted in
    the importer's flat format (`patient_id`, `systolic_bp`) and in the frontend's format
    (`metadata.nric`, `bp_systolic`).

- Vitals retention and downsampling (HTA 3.4, MongoDB `Telemetry_Hourly`, `src/routes/vitals-retention.js`).
  Raw readings are summarised into one document per patient per hour: how many readings, and the
  average, minimum and maximum of each vital. Old raw readings are then deleted, so the database
  doesn't keep growing, while the hourly averages stay queryable.
  - `GET /api/vitals/:nric/hourly?from=&to=` returns a patient's hourly summaries, oldest first,
    shaped like `TelemetryHourly` in `src/types/nonRelational.ts`:
    `{ _id, hour, metadata: { nric, bed_id }, sample_count, heart_rate, spo2, bp_systolic, bp_diastolic, temperature, min: {...}, max: {...}, updated_at }`.
    The five vital fields hold the hourly averages; `min` and `max` hold the lowest and highest reading of each.
    The Vitals page shows these under **Hourly averages**.
  - `GET /api/vitals/retention` shows the setting, how many raw readings and hourly summaries
    are kept (with their oldest and newest times), and what the last run did.
  - `POST /api/vitals/retention/run` with body `{ "older_than_days": 7 }` runs it now (admin only).
    Without a body, it uses `RAW_RETENTION_DAYS`.

  The API runs the job every `VITALS_ROLLUP_MINUTES` (default 60). It deletes raw readings only
  when `RAW_RETENTION_DAYS` is set in `.env`. By default it only summarises, so the demo CSV
  (readings from March 2026) isn't deleted the first time the API starts.

  Each run:
  1. Summarises every complete hour that isn't final yet (`$group` by patient and `$dateTrunc` hour,
     then `$merge` into `Telemetry_Hourly`). Running it again gives the same summaries, not duplicates.
  2. Deletes raw readings older than the cutoff, rounded down to a whole hour. Those hours were
     summarised in step 1, so no hour loses its data.
  3. Records the cutoff. Earlier hours are final: their summaries are never recalculated from partial
     data. Readings that arrive later for a final hour, for example from running the CSV importer
     again, are deleted on the next run instead of being added twice.

  Why not a TTL index (`expireAfterSeconds`)? A TTL index deletes readings at a fixed age whether
  or not they have been summarised, and it can't be held back for the demo data. Doing the
  summarising and the deleting in one job keeps both under control.

  To demo it: import or simulate readings, run `POST /api/vitals/retention/run` with
  `{ "older_than_days": 1 }`, then show that `GET /api/vitals/:nric` no longer returns the old raw
  readings while `GET /api/vitals/:nric/hourly` still has their hourly averages.

  The API creates the notes collection, its validation rules and its indexes on first use,
  so it works on a MongoDB installed on Windows as well as in Docker. Set `MONGO_URL`
  and `MONGO_DB` in `.env`. If your MongoDB requires a password, use
  `mongodb://user:password@localhost:27017/?authSource=admin`.

Materialized views can be refreshed with
`POST /api/views/mv_invoice_summary/refresh` or
`POST /api/views/mv_doctor_workload/refresh`.
