# Setup and testing guide

This guide takes you from a fresh laptop to the dashboard running on the team's seeded database, then
shows how to check that each part works. Work through it top to bottom.

---

## 1. Install the tools (one time)

| Tool | Version | Check it with |
|---|---|---|
| Node.js (includes npm) | **22.12 or newer** (22 LTS or 24 LTS) | `node -v` |
| PostgreSQL | 16 (includes `psql` and pgAdmin) | `psql --version` |
| A code editor | VS Code recommended | |

If `node -v` prints something older than v22.12, install the current LTS from <https://nodejs.org> and open a
**new** terminal. If you use `nvm`, run `nvm use` in the project folder (the `.nvmrc` selects Node 22).

---

## 2. Load the database

The schema and seed data are the team's files. **Don't edit them; just run them.**

1. Create an empty database, e.g. `INF2003_project`, in pgAdmin or with `createdb`.
2. Run `db/schema.sql` to create the 15 tables.
3. Run the seed files **in number order**, from `seed_sql_pg/01_patients.sql` to `15_doctor_wards.sql`, then
   `99_reset_sequences.sql`. The last file moves the ID counters past the seeded IDs, so new rows don't clash.

With `psql` (replace the user and database name with yours):

```bash
psql -U postgres -d INF2003_project -f db/schema.sql
for f in seed_sql_pg/*.sql; do psql -U postgres -d INF2003_project -v ON_ERROR_STOP=1 -f "$f"; done
```

On Windows PowerShell:

```powershell
psql -U postgres -d INF2003_project -f db/schema.sql
Get-ChildItem seed_sql_pg\*.sql | Sort-Object Name | ForEach-Object { psql -U postgres -d INF2003_project -v ON_ERROR_STOP=1 -f $_.FullName }
```

Both loops sort by file name, so the numbers set the order. Alternatively, run `python db/seed.py`,
which needs `pip install faker` and the `psql` path inside the script edited. Note that the script *regenerates*
the data, so the names and IDs will differ from the committed files.

Quick check: `SELECT count(*) FROM patients;` should return 50.

---

## 3. Run the frontend

```bash
npm install        # downloads the libraries into node_modules/ (about a minute)
npm run dev        # starts the dev server
```

Open **<http://localhost:5173>**. To stop the server, press `Ctrl + C`.

### Connecting to the backend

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
| 1 | Open `/` | Active admissions **26** (5 pending), Available beds **34** of 60 |
| 2 | Pick a patient under **Patient vitals trend** | Four charts. They stay empty until MongoDB has readings for that NRIC |

### Flow 4: Bed board

| # | Do | Expect |
|---|---|---|
| 3 | Open `/beds` | Wards 1 to 10, each with "x of 6 available". Ward 5 and ward 10 show "6 beds (capacity 5)" |
| 4 | Look at beds 30, 38 and 46 | Each lists **two** patients and a red **2 admitted** label (that's how the seed data is) |
| 5 | Look at beds 7, 18 and 28 | Grey **Maintenance** label and no Admit button |
| 6 | Set Bed status to Available, click **Admit**, enter `S0227680N`, then **Admit patient** | "William Anderson is already admitted (admission 33, bed 46). Discharge them first." |

### Flow 3: Triage

| # | Do | Expect |
|---|---|---|
| 7 | `/triage/new`, type `abc`, then **Find patient** | Browser blocks it with the NRIC format message |
| 8 | Enter `S0227680N`, then **Find patient** | Patient details with Current admission **Admitted, bed 46** |
| 9 | Pick nurse **Jill Rios**, fill both conditions and urgency, then **Save triage** | "Triage saved". A `patientnurses` row (S0227680N, 3) now exists |
| 10 | Open `/patients/S0227680N` | **Assigned nurses** lists Jill Rios |

### Register → admit → discharge → bill

| # | Do | Expect |
|---|---|---|
| 11 | `/patients` → **Register patient**, fill NRIC, name and date of birth, leave Blood type as Unknown | Opens the new record with Blood type "Unknown" (`NULL` in the database) |
| 12 | **Admit** → pick an available bed → **Admit patient** | "Patient … admitted to bed …". The bed shows Occupied with the patient |
| 13 | **Discharge** that patient, then confirm | "… discharged." The bed is Available again. Click **Continue to billing checkout** |
| 14 | Click **Issue invoice** with a blank cost | Browser blocks it and highlights the empty cost |
| 15 | Enter a cost for each line, or tick **Void**, then **Issue invoice** | Opens `/billing/:id` with status Unpaid and the lines you entered |
| 16 | **Part payment received** → **Save payment** | Status becomes Partial. Only "mark as Paid" remains |
| 17 | Mark as Paid | Receipt with every line and **Print receipt** |

### Billing on seeded invoices

| # | Do | Expect |
|---|---|---|
| 18 | `/billing/3` | Paid receipt: ward $497.94, procedures $8,347.58, pharmacy $156.35, total **$9,001.87** |
| 19 | `/billing/checkout/14` | "Already invoiced for this admission": #20 ($498.55, Partial) and #37 ($4,039.48, Unpaid). Below that, the items not yet billed |
| 20 | `/billing`, Payment status = Partial | 9 invoices |

### Other pages

| # | Do | Expect |
|---|---|---|
| 21 | `/operations`, Status = In Progress | 3 operations |
| 22 | `/appointments`, Status = No-show | 8 appointments |
| 23 | `/pharmacy` | 60 prescriptions with the prescribing doctor's name |
| 24 | `/staff` | Doctors with their wards (from `doctorwards`). Nurses with no ward show "Unassigned" |
| 25 | `/does-not-exist` | "Page not found" inside the normal layout |

### Testing an endpoint on its own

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
