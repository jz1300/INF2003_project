# Hospital Express API

PostgreSQL API for the React frontend.

## Setup

```powershell
cd express
npm install
Copy-Item .env.example .env
# Edit .env with the PostgreSQL database credentials.
npm run dev
```

The API listens on port 3000 and mounts routes under `/api`.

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
