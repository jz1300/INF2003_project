## What's built on the front-end

| Step | Feature | Where |
|---|---|---|
| 1 | Routing, layout, ERD + MongoDB types | `App.tsx`, `routes.ts`, `types/` |
| 2 | Dashboard summary cards, vitals alerts, Chart.js vitals trends (live polling) | `pages/DashboardPage.tsx`, `pages/VitalsMonitorPage.tsx`, `components/dashboard/`, `components/vitals/` |
| 3 | Patient flow: register, triage, admit, discharge (status-checked) | `pages/TriagePage.tsx`, `pages/BedBoardPage.tsx`, `pages/Patient*Page.tsx`, `components/patients/` |
| 3 | Billing checkout: compile items, void lines, issue invoice, record payment, receipt | `pages/CheckoutPage.tsx`, `pages/InvoicePage.tsx`, `pages/BillingListPage.tsx`, `components/billing/` |
| extra | Searchable lists: appointments, operations, pharmacy, wards, staff | `pages/*Page.tsx`, `components/common/SearchableTable.tsx` |

## Structure

```
src/
  main.tsx, App.tsx, routes.ts
  types/        relational.ts (ERD) · nonRelational.ts (MongoDB) · api.ts (joined/request shapes)
  api/          client.ts (fetch wrapper, ApiError) · hospitalApi.ts (one function per endpoint)
  hooks/        useApi (load + reload) · useVitals (15 s polling); useState/useEffect only
  lib/          billing · vitals thresholds · validation · format · filter (pure, unit-tested)
  components/
    common/     DataTable, SearchableTable, SearchBox, StatusMessage, Notice, ConfirmDialog
    layout/     AppLayout, Sidebar
    dashboard/  SummaryCards, VitalsAlertsList
    vitals/     VitalsChart, VitalsPanel, AdmittedPatientPicker, TimeWindowSelect
    patients/   PatientForm, PatientLookup, PatientSummary, TriageForm, AdmitForm, BedBoard
    billing/    BillingCheckout, InvoiceTotalsTable, PaymentPanel, Receipt
  pages/        one file per route
```

## Routes

| Path | Page | Flow |
|---|---|---|
| `/` | Dashboard | 1 |
| `/patients`, `/patients/:nric` | Patient list, patient record | 2–4 |
| `/triage/new` | Triage (find/register → triage → admit?) | 3 |
| `/appointments` | Appointments | 2–3 |
| `/beds` | Bed board: admit / discharge | 4 |
| `/vitals`, `/vitals/:nric` | Vitals monitor | 4 |
| `/operations`, `/pharmacy` | Operations, pharmacy orders | 2, 4 |
| `/billing` | Invoices + ready for checkout | 2, 5 |
| `/billing/checkout/:admissionId` | Compile and issue invoice | 5 |
| `/billing/:invoiceId` | Record payment / receipt | 5 |
| `/wards`, `/staff` | Wards, doctors & nurses | 2 |

## Conventions

- **No mock data in the app.** Everything is fetched from the API. Test fixtures live only in `*.test.ts`.
- **State:** `useState` + `useEffect` only (no Redux / Zustand / Context).
- **Validation:** HTML5 attributes (`required`, `pattern`, `min`/`max`, `maxLength`) block bad input before any request.
- **Styling:** CSS Modules. `src/styles/global.css` holds the design tokens (colours, radius, font) and resets; every
  component has its own `*.module.css` next to it. Shared UI pieces (Button, Field, Panel, PageHeader, StatusBadge,
  Toolbar, Stack) live in `components/common/`.
- **Types:** lowercase snake_case field names, ISO date strings, money as `number`. Fields marked `@notInErd` are
  FKs the ERD relationships imply but don't draw (see API_CONTRACT.md → schema gaps).
- **Vitals thresholds** are in `src/lib/vitals.ts`. Keep them identical to the backend alert query.
