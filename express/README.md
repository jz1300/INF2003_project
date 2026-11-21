# Hospital Express API

API for the React frontend: PostgreSQL for hospital records, MongoDB for vitals telemetry.

## Setup

```powershell
cd express
npm install
Copy-Item .env.example .env
# Edit .env with the PostgreSQL database credentials.
npm run dev
```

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

## Main routes

- CRUD: `/api/patients`, `/api/wards`, `/api/doctors`, `/api/beds`, `/api/nurses`,
  `/api/admissions`, `/api/appointments`, `/api/operations`, `/api/invoices`,
  `/api/prescriptions`
- Junction-table CRUD: `/api/invoiceoperations`, `/api/invoiceprescriptions`,
  `/api/invoicebeds`, `/api/invoiceappointment`, `/api/patientnurses`, `/api/doctorwards`
- Frontend workflows: `/api/dashboard/summary`, `/api/billing/preview/:admissionId`,
  `/api/invoices/:id`, `/api/admissions/:id/discharge`
- Views: `GET /api/views` and `GET /api/views/:viewName`

Materialized views can be refreshed with
`POST /api/views/mv_invoice_summary/refresh` or
`POST /api/views/mv_doctor_workload/refresh`.
