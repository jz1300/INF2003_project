# Setup and testing guide

This guide takes you from a fresh laptop to the dashboard running on the team's seeded database, then
shows how to check that each part works. Work through it top to bottom.

---

## 1. Install the tools (one time)

| Tool | Version | Check it with |
|---|---|---|
| Node.js (includes npm) | **22.12 or newer** (22 LTS or 24 LTS) | `node -v` |
| **Either** Docker Desktop | any recent version | `docker --version` |
| **or** PostgreSQL + MongoDB installed locally | PostgreSQL 16 (includes `psql` and pgAdmin), MongoDB **7 or newer** | `psql --version` |
| Python + pymongo (vitals import) | Python 3.10+, then `pip install pymongo` | `py --version` (Windows) / `python3 --version` |
| A code editor | VS Code recommended | |

If `node -v` prints something older than v22.12, install the current LTS from <https://nodejs.org> and open a
**new** terminal. If you use `nvm`, run `nvm use` in the project folder (the `.nvmrc` selects Node 22).

Then install the API's packages and create its settings file (the defaults match the Docker databases):

```powershell
cd express
npm install
Copy-Item .env.example .env      # Mac/Linux: cp .env.example .env
cd ..
```

With a local PostgreSQL, edit `express/.env`: `PGUSER` / `PGPASSWORD` are your PostgreSQL user (e.g. `postgres`),
and set `AUTH_SECRET` (see `express/README.md`).

---

## 2. Load the databases

Both ways build the same PostgreSQL database from the same list of files, **`db/load-order.txt`**:
`db/schema.sql`, every seed file in `seed_sql_pg/` in number order (`99_reset_sequences.sql` last, so new rows
don't clash with seeded IDs), `db/triggers.sql`, `db/indexes.sql`, `db/views.sql` and `db/security.sql`
(login accounts and database roles).

### Option A: Docker (both databases in one command)

```powershell
docker compose up -d
```

On the first start this loads PostgreSQL from `db/load-order.txt` (`postgres-init/00_load_hospital_db.sh`) and
creates the MongoDB collections (`mongo-init/01-init.js`): `Clinical_Notes_Collection` and `Telemetry_Collection`
as a **time-series** collection. Check with `docker compose logs postgres`: it ends with `Patients: 50, login accounts: 4`.

PostgreSQL already installed on this computer? It uses port 5432, so copy `env.example` to `.env` (project
folder), set `PG_PORT=5433`, and set `PGPORT=5433` in `express/.env`.

To rebuild both databases from the files later: `docker compose down -v`, then `docker compose up -d`.

### Option B: PostgreSQL and MongoDB installed locally

PostgreSQL, **one command** (HTA 1.4). It drops the database named in `express/.env` (`PGDATABASE`), creates it
again and loads every file, then prints the row counts:

```powershell
cd express
npm run db:reset
```

It asks before deleting anything (`npm run db:reset -- --yes` skips the question). No `psql` needed. The
`PGUSER` in `express/.env` must be allowed to create databases and roles (e.g. `postgres`); if the API uses
`hospital_app`, put an admin user in `PGADMIN_USER` / `PGADMIN_PASSWORD` instead. Running it again gives a fresh copy.

MongoDB needs no setup step: the API creates its collections and indexes when it starts
(`Telemetry_Collection` as a time-series collection, the notes and hourly-summary collections with validation rules).

<details>
<summary>Without npm: the same files with psql</summary>

```powershell
createdb -U postgres INF2003_project
Get-Content db\load-order.txt | Where-Object { $_ -and -not $_.StartsWith('#') } |
  ForEach-Object { Get-ChildItem $_ | Sort-Object Name } |
  ForEach-Object { psql -U postgres -d INF2003_project -v ON_ERROR_STOP=1 -q -f $_.FullName }
```

Alternatively, `python db/seed.py` *regenerates* the seed data (needs `pip install faker` and the `psql` path
inside the script edited), so names and IDs differ from the committed files.
</details>

Quick check: `SELECT count(*) FROM patients;` should return 50.

### Vitals: import the CSV (both options)

```powershell
py timeseries/import_vitals.py           # Mac/Linux: python3 timeseries/import_vitals.py
py timeseries/verify_telemetry.py
```

The import loads the ~1,000 readings in `timeseries/data/medical_vitals.csv` for 7 seeded patients into
`Telemetry_Collection` (time-series, in the same shape the API and charts use). Running it again replaces only
its own readings; live readings from the simulator are kept. `verify_telemetry.py` prints the readings per
patient and one patient + time-range query. The API serves the same query as
`GET /api/vitals/:nric?from=&to=`. For live readings, start the API and run `py timeseries/simulate_vitals.py`.

If `Telemetry_Collection` already exists as an ordinary collection from an older setup, the import says so;
`py timeseries/import_vitals.py --recreate` rebuilds it as a time-series collection (it deletes every reading in it).

### Upgrade an existing database for triage

Run the following against your existing database. Run the first script once when upgrading from before triage. Run the second command to install or update the triggers, indexes and views.

```powershell
psql -U postgres -d INF2003_project -v ON_ERROR_STOP=1 -f db/admissions_triage.sql
psql -U postgres -d INF2003_project -v ON_ERROR_STOP=1 -f db/triggers.sql -f db/indexes.sql -f db/views.sql
```

The five original seed rows marked `Pending` remain in patient history. The waiting queue counts visits with a recorded assessment.

---

## 3. Run the frontend

```bash
npm install        # downloads the libraries into node_modules/ (about a minute)
npm run dev        # starts the dev server
```

Open **<http://localhost:5173>**. To stop the server, press `Ctrl + C`.

### Connecting to the backend

Follow the [Express setup guide](express/README.md) to install backend dependencies, configure login, and start the API.

The frontend has **no data of its own**. Everything comes from the team's Express API, which reads PostgreSQL
(and MongoDB for vitals and clinical notes).

- In dev, any request to `/api/...` is forwarded to **`http://localhost:3000`** (set in `vite.config.ts`).
  Start Express on port 3000 and the frontend just works.
- If Express runs on another port, change `proxy: { '/api': 'http://localhost:3000' }` in `vite.config.ts`.
- **`API_CONTRACT.md`** lists every route the frontend calls, with the SQL for each one, written against
  `db/schema.sql`.

Without the backend, every page still loads and shows
`Error: 500 Internal Server Error (is the Express API running on port 3000?)`. That is expected.

---

## 4. Automated checks (no backend needed)

```bash
npm test            # unit tests: billing, vitals thresholds, NRIC validation, date formatting, search
npm run typecheck   # TypeScript checks every file against the schema types
npm run build       # production build into dist/ (also runs the typecheck)
```

A passing run ends with `Tests  33 passed (33)`. What the tests cover:

| File | Checks |
|---|---|
| `src/lib/billing.test.ts` | stay length rounds up to whole days (minimum 1); only `'Completed'` operations are billable; a bed already billed for this admission is not offered again; blank costs and voided lines; totals with no floating-point drift; the `POST /invoices` body groups lines into the three line tables |
| `src/lib/vitals.test.ts` | normal readings pass; low SpO₂ and high temperature are flagged; threshold edges |
| `src/lib/validation.test.ts` | NRIC format, search matching, query strings, `DATE` values shown on the right day |

---

## 5. Manual test script (backend running on the seeded database)

The expected values below come from the committed seed files. If you regenerated the data with `seed.py`, the
numbers will differ, but the behaviour should be the same.

### Flow 1: Dashboard

| # | Do | Expect |
|---|---|---|
| 1 | Open `/` | Active admissions **21** (0 assessed visits waiting), Available beds **36** of 60 |
| 2 | Pick a patient under **Patient vitals trend** | Four charts. They stay empty until MongoDB has readings for that NRIC |

### Flow 4: Bed board

| # | Do | Expect |
|---|---|---|
| 3 | Open `/beds` | Wards 1 to 10, each with "x of 6 available". Ward 5 and ward 10 show "6 beds (capacity 5)" |
| 4 | Look at any occupied bed, e.g. 30, 38 and 46 | Exactly **one** patient each. The seed data has no double-booked beds; `SELECT * FROM data_consistency();` lists the rules it follows, all with 0 problems |
| 5 | Look at beds 7, 18 and 28 | Grey **Maintenance** label and no Admit button |
| 6 | Open **Triage** and find `S0227680N` | The patient summary shows an active admission and the triage form is unavailable |

### Flow 3: Triage

| # | Do | Expect |
|---|---|---|
| 7 | `/triage/new`, type `abc`, then **Find patient** | Browser blocks it with the NRIC format message |
| 8 | Find a patient without an active admission, or register a test patient | The triage assessment form opens |
| 9 | Select a nurse, enter both conditions and a priority, then click **Save triage** | The app displays a visit ID. PostgreSQL has a `Triage` row with the assessment and a nurse assignment. The bed and admission time are blank |
| 10 | Click **Close without admission**, then **Open patient record** | The same visit says **Closed**. Its assessment and assigned nurse are visible, and there is no inpatient checkout action |

To verify the save at step 9, replace `41` with the visit ID shown on screen and run these queries before choosing an outcome.

```sql
SELECT admission_id, admission_status, reported_condition, assessed_condition,
       urgency, nurse_id, assessed_at, bed_id, datetime_in
FROM admissions
WHERE admission_id = 41;

SELECT nric, nurse_id
FROM patientnurses
WHERE (nric, nurse_id) = (SELECT nric, nurse_id FROM admissions WHERE admission_id = 41);
```

| API request | Result |
| --- | --- |
| `POST /api/triage` | Saves the assessment and nurse assignment together and returns the visit with status `Triage`. |
| `PATCH /api/admissions/:id/triage-outcome` | Sets `admission_status` to `Pending` to wait for a bed or `Closed` to end the visit at triage. |
| `GET /api/admissions?status=Pending` | Lists assessed visits waiting for a bed. |
| `POST /api/admissions` | Takes `admission_id` and `bed_id`, assigns the bed, and records the check-in time. |
| `PATCH /api/admissions/:id/discharge` | Records discharge and makes the bed available after its last occupant leaves. |

### Register → admit → discharge → bill

| # | Do | Expect |
|---|---|---|
| 11 | `/patients` → **Register patient**, fill NRIC, name and date of birth, leave Blood type as Unknown | Opens the new record with Blood type "Unknown" (`NULL` in the database) |
| 12 | From the patient record, click **Triage**, save the assessment, then **Yes, queue for a bed**. Click **Choose a bed**, open an available bed's **Admit** form, then click **Admit patient** | The same visit changes from Triage to Pending to Admitted. It leaves the queue and the bed shows Occupied |
| 13 | **Discharge** that patient, then confirm | "… discharged." The bed is Available again. Click **Continue to billing checkout** |
| 14 | Click **Issue invoice** with a blank cost | Browser blocks it and highlights the empty cost |
| 15 | Enter a cost for each line, or tick **Void**, then **Issue invoice** | Opens `/billing/:id` with status Unpaid and the lines you entered |
| 16 | **Part payment received** → **Save payment** | Status becomes Partial. Only "mark as Paid" remains |
| 17 | Mark as Paid | Receipt with every line and **Print receipt** |

### Billing on seeded invoices

| # | Do | Expect |
|---|---|---|
| 18 | `/billing/4` | Paid receipt for Mary Moore: ward $6,972.00, pharmacy $41.35, total **$7,013.35** |
| 19 | `/billing/checkout/8` | Adriana Howard, still in bed 57: "Already invoiced for this admission": #7 ($86.00, Paid, an interim pharmacy bill). Below that, the items not yet billed: her completed hernia repair and the bed |
| 20 | `/billing`, Payment status = Partial | 6 invoices (21 in total; every line belongs to the invoice's own patient) |

### Other pages

| # | Do | Expect |
|---|---|---|
| 21 | `/operations`, Status = In Progress | 3 operations |
| 22 | `/appointments`, Status = No-show | 8 appointments |
| 23 | `/pharmacy` | 60 prescriptions with the prescribing doctor's name |
| 24 | `/staff` | Doctors with their wards (from `doctorwards`). Nurses with no ward show "Unassigned". Everyone shows **Working** |
| 24a | As `admin`: **Add doctor**, then **Wards** on the new doctor, tick two wards, **Save wards** | The doctor appears on those wards in `/wards` |
| 24b | As `admin`: **Mark resigned** on that doctor, confirm | Status **Resigned (today)**; the wards are cleared and `/wards` no longer lists them. `/pharmacy` doesn't offer them as the prescribing doctor |
| 24c | As `admin`: `/wards` → **Add ward**, then **Add bed** on it | The ward appears; its Beds count goes up by one |
| 24d | As `frontdesk` or `nurse.obrien`: open `/staff` and `/wards` | Lists only: no Add, Edit or Mark resigned buttons (the API also refuses with 403) |
| 25 | `/does-not-exist` | "Page not found" inside the normal layout |

### Testing an endpoint on its own

#### HTA 4.1 database features

| Feature | Route to verify |
| --- | --- |
| Ward availability view | `GET /api/wards/availability` returns the bed counts shown on the Wards page. |
| Outstanding bills view | `GET /api/invoices?status=Outstanding` returns unpaid and partially paid bills. The single-status filters also use this view. |
| Bed occupancy and ward capacity triggers, active-bed partial index | `POST /api/admissions` marks the selected bed occupied and rejects a conflicting assignment. `PATCH /api/admissions/:id/discharge` releases the bed when the last active occupant leaves. |
| NRIC index | `GET /api/patients/:nric/admissions` filters visit history by NRIC. |
| Scheduled time index | `GET /api/appointments` orders by scheduled time. `GET /api/dashboard/summary` uses a date range to count today's scheduled appointments. |
| Appointment exclusion constraint | `POST /api/appointments` and `PATCH /api/appointments/:id` return `409` if a scheduled appointment would use the same doctor and start time as another scheduled appointment. |

The appointment rule compares the recorded start time because appointments have a single timestamp. If an existing database already has duplicate scheduled slots, resolve those records before rerunning `db/indexes.sql`. PostgreSQL may choose a sequential scan on the small demo dataset.

#### Checking other routes

When a page shows an error, check the endpoint directly so you know whether the problem is in the frontend or
the backend:

```bash
curl http://localhost:3000/api/dashboard/summary
curl "http://localhost:3000/api/admissions?status=Admitted"
```

Compare the JSON with `API_CONTRACT.md`. The usual problems are: money arriving as a string (`"4840.10"`);
dates a day off (`"1978-05-15T16:00:00.000Z"`). Both are fixed by the two `types.setTypeParser` lines in the
contract. A third is status values in a different case (`admitted` instead of `Admitted`).

---

## 6. Building for the demo

```bash
npm run build      # outputs dist/
npm run preview    # serves dist/ on http://localhost:4173 (same /api proxy)
```

To serve it from Express instead, copy `dist/` into the API project and add `app.use(express.static('dist'))`, plus a
catch-all route that returns `dist/index.html`, so that refreshing `/patients/S0227680N` still works.

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `npm install` prints `EBADENGINE`, or vitest won't start | Node is too old. Install 22.12+ and open a new terminal |
| Port 5173 already in use | `npm run dev -- --port 5174` |
| Every page says `500 … is the Express API running` | Start Express on port 3000, or change the proxy target |
| A seed file fails with "violates foreign key constraint" | The files ran out of order. Drop the tables, rerun `schema.sql`, then 01 → 15 → 99 |
| New admission fails with "duplicate key" | `99_reset_sequences.sql` wasn't run |
| Money shows `$NaN` or totals look like `0150.00` | NUMERIC is arriving as a string. Add the `setTypeParser(1700, …)` line |
| Dates of birth are a day early | DATE is being converted to a timestamp. Add the `setTypeParser(1082, …)` line |
| Status labels are grey and filters show nothing | Status values aren't the exact CHECK-constraint strings (`'Admitted'`, `'No-show'`, …) |
| Vital data graphs for patients do not appear | Ensure that the command python timeseries\simulate_vitals.py is run in the main project root directory