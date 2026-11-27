# Declaration of AI use (HTA 1.7)

INF2003 Team 59 · Hospital Operations Management System

The project brief asks us to declare where generative AI was used. This file is the source for that section of the
report. **Every team member checks their own rows before submission.** Rows marked _to fill in_ have not been confirmed
by their owner yet. Do not submit them as they are.

## Tools

| Tool | Used by | For |
|---|---|---|
| Claude Code (Anthropic), desktop app | Raymond | Code, tests and documentation for the tasks listed below |
| _to fill in_ | Qing Rong | 1.7 dashboard generated from the API contract (the HTA plan says it is built with AI) |
| _to fill in_ | Jaskreet, Jason, Junze | _to fill in, or "none"_ |

## Where AI was used

| Area | HTA | What the AI produced | What we did ourselves |
|---|---|---|---|
| ERD, extra columns (gender, daily_rate, appointment type/urgency, operation times and cost, prescription cost) | 1.2 | Schema changes, seed data rewrite, `docs/ERD.md` | Chose the columns from the brief; checked the diagram against `schema.sql` |
| Seed data repair and consistency rules | 1.3, 1.4 | `db/data_checks.sql`, fixes to `seed_sql_pg/` and `db/seed.py` | Agreed the rules; loaded 5 generated seeds and checked 0 broken rules |
| Patients: filters, archive, full history | 2.1 | Routes in `patients.js`, list filters, history tabs, archive / restore | Tested on the full seed (23 API checks) and in the browser |
| Appointments: slots, booking, suggestions | 2.3 | `appointments.js`, booking form, doctor's day, slot CHECK and consistency rule | Agreed clinic hours and urgency windows; 31 + 6 API checks |
| Operation scheduling: clash checks, status flow, schedule by room / surgeon | 2.5 | `operations.js`, exclusion constraints, Operations page and form | Checked clashes by hand in the browser; 28 API checks |
| Wards and staff | 2.4 | `db/staff.sql`, staffing view and pages | Tested resign / reinstate flows (21 API checks) |
| Pharmacy orders with cost | 2.6 | `prescriptions.js` validation and price list, Prescriptions page | 12 API checks |
| Billing: prefilled charges, payments, balances, void | 2.7 | `amount_paid`, balance views, invoice routes, checkout and invoice pages | Hand-checked an invoice total; 27 API checks |
| Role-based menus, note-writing screen, latest vitals | 1.7 | `RequireRole`, menu roles in `routes.ts`, `NoteForm` | Clicked through as each test account |
| Complex queries | 4.2 | `db/complex_queries.sql` and its sample output | Checked each result by hand on the seed data |
| Vitals retention / downsampling | 3.4 | `vitals-retention.js` and tests | Ran the retention test (23 checks) |
| Login, validation, database roles | 4.3 | Parts of `auth.js`, `validation.js`, `security.sql` | SQL-injection and role tests |
| 1.7 dashboard (React app) | 1.7 | _to fill in_ | _to fill in_ |
| _other areas_ | | _to fill in_ | _to fill in_ |

## How AI output was checked

- Nothing went in without running: every change was tested against a rebuilt database (`npm run db:reset`) with
  API test scripts, `db/test_postgres.sql`, the TypeScript build and the Vitest unit tests.
- A team member read and ran every change locally before committing it. The AI did not commit or push anything.
- AI-written seed data was checked by `data_consistency()`, which stops the database load if any rule is broken.

## What the AI was not used for

- _to fill in by the team, e.g. the project idea, the HTA plan, the report's analysis and conclusions, the video._
