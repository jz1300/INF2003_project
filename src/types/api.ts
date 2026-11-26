/**
 * Request / response shapes that combine tables (joins, sums, transactions).
 * They are produced by the Express API with plain SQL. Every endpoint, with the
 * SQL that builds its response, is listed in API_CONTRACT.md.
 */
import type {
  Admission, AdmissionStatus, Appointment, AppointmentStatus, AppointmentType, Bed, BloodType, Doctor, Gender,
  ISODateTime, Invoice, Money, Nurse, Operation, OperationStatus, Patient, PaymentStatus, Prescription, TriageUrgency,
  Urgency, Ward,
} from './relational';
import type { ClinicalNote, TelemetryReading, VitalKey } from './nonRelational';

/** Error body the API returns on any non-2xx response. */
export interface ApiErrorBody {
  error: string;
}

/* ---------- Dashboard (Step 2) ---------- */

export interface VitalsAlert {
  nric: string;
  bed_id: number;
  timestamp: ISODateTime;
  vital: VitalKey;
  value: number;
}

export interface DashboardSummary {
  active_admissions: number;      // admissions.admission_status = 'Admitted'
  pending_admissions: number;     // assessed visits waiting for a bed
  available_beds: number;         // beds.occupancy_status = 'Available'
  total_beds: number;
  appointments_today: number;     // appointments today with status 'Scheduled'
  scheduled_operations: number;   // operations.operation_status = 'Scheduled'
  vitals_alerts: VitalsAlert[];   // latest threshold breaches from MongoDB
}

/* ---------- Patients & admissions ---------- */

/** Admission joined with the patient's name and the bed's ward (bed board, pickers). */
export interface AdmissionWithPatient extends Admission {
  full_name: string;
  ward_id: number | null;         // null when the admission has no bed
}

export interface PatientAdmission extends Admission {
  nurse_name: string | null;
}

/** GET /patients row: the patient plus the status of their open visit, if any (HTA 2.1). */
export interface PatientListRow extends Patient {
  current_status: Extract<AdmissionStatus, 'Triage' | 'Pending' | 'Admitted'> | null;
}

/* ---------- Appointments (HTA 2.3) ---------- */

/** GET /appointments row: the appointment with the patient's and doctor's names. */
export interface AppointmentRow extends Appointment {
  full_name: string;
  doctor_name: string;
  department: string | null;
}

/** Filters for GET /appointments. from / to are dates (YYYY-MM-DD), both included. */
export interface AppointmentFilters {
  status?: AppointmentStatus | '';
  doctor_id?: number | '';
  nric?: string;
  q?: string;
  from?: string;
  to?: string;
  type?: AppointmentType | '';
  urgency?: Urgency | '';
}

/** One 30-minute slot in GET /appointments/slots. time is local clinic time 'YYYY-MM-DDTHH:mm'. */
export interface AppointmentSlot {
  time: string;
  available: boolean;
  reason: 'booked' | 'surgery' | 'past' | 'resigned' | null;
  appointment: (Pick<Appointment, 'appointment_id' | 'nric' | 'scheduled_time' | 'appointment_type' | 'urgency' | 'appointment_status'>
    & { full_name: string }) | null;
  operation: Pick<Operation, 'operation_id' | 'nric' | 'procedure_name' | 'operating_room' | 'scheduled_start'
    | 'scheduled_end' | 'operation_status'> | null;
}

/** GET /appointments/slots?doctor_id=&date=: a doctor's day (free slots and schedule). */
export interface DoctorDay {
  doctor: Pick<Doctor, 'doctor_id' | 'doctor_name' | 'department' | 'resigned_on'>;
  date: string;
  closed: boolean;              // weekend
  slot_minutes: number;
  free: number;
  slots: AppointmentSlot[];
  operations: NonNullable<AppointmentSlot['operation']>[];
}

/** GET /appointments/suggest: earliest free slots for this patient's condition and urgency. */
export interface SlotSuggestions {
  patient: { nric: string; full_name: string; age_years: number };
  urgency: Urgency;
  within_days: number;          // how soon this urgency should be seen
  within_window: boolean;       // false = nothing that soon, these are the earliest after it
  department: string | null;    // null when a doctor was chosen
  reason: string;               // why this department
  suggestions: { doctor_id: number; doctor_name: string; department: string | null; time: string }[];
}

export interface BookAppointmentRequest {
  nric: string;
  doctor_id: number;
  scheduled_time: string;       // 'YYYY-MM-DDTHH:mm', local clinic time, on a slot
  appointment_type: AppointmentType;
  urgency: Urgency;
}

/* ---------- Operation scheduling (HTA 2.5) ---------- */

/** GET /operations row: the operation with the patient's and surgeon's names. */
export interface OperationRow extends Operation {
  full_name: string;
  doctor_name: string;
  department: string | null;
}

export interface OperationFilters {
  status?: OperationStatus | '';
  doctor_id?: number | '';
  room?: string;
  nric?: string;
  from?: string;
  to?: string;
}

/** GET /operations/schedule?date=&days=: the operating schedule by room and by surgeon (cancelled left out). */
export interface OperatingSchedule {
  date: string;
  days: number;
  total: number;
  by_room: { room: string | null; operations: OperationRow[] }[];
  by_surgeon: { doctor_id: number; doctor_name: string; department: string | null; operations: OperationRow[] }[];
}

/** GET /operations/procedures: usual price and length of each procedure, and the operating rooms. */
export interface ProcedureCatalogue {
  procedures: { procedure_name: string; usual_cost: Money | null; usual_minutes: number; times_done: number }[];
  rooms: string[];
}

/** POST /operations. Times are local 'YYYY-MM-DDTHH:mm' (the value of <input type="datetime-local">). */
export interface ScheduleOperationRequest {
  nric: string;
  doctor_id: number;
  procedure_name: string;
  operating_room: string;
  scheduled_start: string;
  scheduled_end: string;
  cost: Money | null;
}

/* ---------- Pharmacy (HTA 2.6) ---------- */

/** GET /prescriptions row: the order with names and the invoice it was billed on (null = not yet). */
export interface PrescriptionRow extends Prescription {
  doctor_name: string;
  full_name: string;
  invoice_id: number | null;
}

/** GET /prescriptions/medications: known medications and their most common price. */
export interface MedicationPrice {
  medication: string;
  usual_cost: Money | null;
  times_ordered: number;
}

/* ---------- Reports: complex queries (HTA 4.2) ---------- */

/** GET /reports: one named query from db/complex_queries.sql. */
export interface ReportInfo {
  name: string;
  about: string;
  sql: string;
}

/** GET /reports/:name: the query run on the live data. */
export interface ReportResult extends ReportInfo {
  columns: string[];
  rows: Record<string, unknown>[];
}

/** Filters for GET /patients (HTA 2.1). */
export interface PatientFilters {
  q?: string;
  blood_type?: BloodType | '';
  gender?: Gender | '';
  status?: 'admitted' | 'waiting' | 'none' | '';
  archived?: 'include' | 'only' | '';
}

/** GET /patients/:nric/overview: the whole record in one call (HTA 2.1 / 4.5). */
export interface PatientOverview {
  patient: Patient;
  admissions: PatientAdmission[];
  appointments: (Appointment & { doctor_name: string | null; department: string | null })[];
  operations: (Operation & { doctor_name: string | null })[];
  prescriptions: (Prescription & { doctor_name: string | null; invoice_id: number | null })[];
  bills: InvoiceSummary[];
  vitals: TelemetryReading[];      // oldest first
  notes: ClinicalNote[];           // empty for roles that may not read notes
}

/** POST /notes for a free-text clinical note (HTA 1.7 note screen). The author comes from the login. */
export interface NewNoteRequest {
  nric: string;
  note_type: 'clinical';
  content: { category: string; text: string };
  admission_id?: number;
}

export interface WardAvailability extends Ward {
  total_beds: number;
  occupied: number;
  available: number;
  maintenance: number;
  free_capacity: number;
}

/** GET /wards/staffing (view v_ward_staffing, HTA 2.4): a ward's free beds and its staff. */
export interface WardStaffing extends WardAvailability {
  doctor_count: number;
  nurse_count: number;
  doctors: Pick<Doctor, 'doctor_id' | 'doctor_name' | 'department'>[];   // via doctorwards
  nurses: Pick<Nurse, 'nurse_id' | 'nurse_name' | 'contact'>[];          // nurses.ward_id
}

/** Nurses assigned to a patient (patientnurses ⋈ nurses). */
export type AssignedNurse = Nurse;

/** Wards a doctor is assigned to (doctorwards), returned as flat pairs. */
export interface DoctorWardRow {
  doctor_id: number;
  ward_id: number;
}

/** Row returned by the mv_doctor_workload materialized view. */
export interface DoctorWorkload {
  doctor_id: number;
  doctor_name: string;
  department: string | null;
  scheduled_appts: number;
  completed_appts: number;
  completed_ops: number;
  scheduled_ops: number;
}

export interface TriageRequest {
  nric: string;
  nurse_id: number;               // API inserts (nric, nurse_id) into patientnurses if missing
  reported_condition: string;
  assessed_condition: string;
  urgency: TriageUrgency;
}

export interface AdmitRequest {
  admission_id: number;
  bed_id: number;
}

export interface DischargeRequest {
  datetime_out?: ISODateTime;
}

/* ---------- Billing (Step 3) ---------- */

/** One invoice with its three charge totals, summed from the invoice line tables. */
export interface InvoiceSummary extends Invoice {
  nric: string | null;            // from the linked admission
  full_name: string | null;
  ward_charges: Money;            // SUM(invoicebeds.cost)
  procedure_charges: Money;       // SUM(invoiceoperations.cost)
  pharmacy_charges: Money;        // SUM(invoiceprescriptions.cost)
  total_amount: Money;            // sum of the three
  balance: Money;                 // total_amount - amount_paid (view v_invoice_balances)
}

/** GET /billing/balances: one patient's money across all their invoices (view v_patient_balances). */
export interface PatientBalance {
  nric: string;
  full_name: string;
  invoices: number;
  open_invoices: number;          // not fully paid
  billed: Money;
  paid: Money;
  outstanding: Money;
}

/** A billed operation line, joined with the operation it bills. */
export interface InvoiceOperationLine {
  operation_id: number;
  procedure_name: string;
  operating_room: string | null;
  operation_status: Operation['operation_status'];
  cost: Money;
}

/** A billed prescription line, joined with the prescription it bills. */
export interface InvoicePrescriptionLine {
  prescription_id: number;
  medication: string;
  cost: Money;
}

/** A billed bed line, joined with the bed's ward. */
export interface InvoiceBedLine {
  bed_id: number;
  ward_id: number;
  ward_class: string;
  daily_rate?: Money;
  cost: Money;
}

/** GET /invoices/:id: the summary plus every line. */
export interface InvoiceDetail extends InvoiceSummary {
  admission: Admission | null;
  operations: InvoiceOperationLine[];
  prescriptions: InvoicePrescriptionLine[];
  beds: InvoiceBedLine[];
}

/**
 * GET /billing/preview/:admissionId: everything needed to compile a new invoice.
 * Each item carries its stored price (ward.daily_rate, operations.cost, prescriptions.cost),
 * which the checkout screen fills in and staff can change.
 */
export interface BillingPreview {
  admission: AdmissionWithPatient;
  bed: Bed | null;
  ward: Ward | null;
  operations: Operation[];         // this patient's completed operations not yet on any invoice
  prescriptions: Prescription[];   // this patient's prescriptions not yet on any invoice
  existing_invoices: InvoiceSummary[]; // invoices already linked to this admission
  /** True if an invoice for this admission already has an invoicebeds row for its bed. */
  bed_already_billed: boolean;
  /** What the patient still owes on earlier invoices (HTA 2.7). */
  patient_outstanding: Money;
}

/** POST /invoices: one transaction inserts the invoice and all its lines. */
export interface NewInvoiceRequest {
  admission_id: number;
  payment_status: 'Unpaid';
  beds: { bed_id: number; cost: Money }[];
  operations: { operation_id: number; cost: Money }[];
  prescriptions: { prescription_id: number; cost: Money }[];
}

/** PATCH /invoices/:id/payment: record an amount, or settle the whole balance. */
export type PaymentRequest = { amount: Money } | { payment_status: Extract<PaymentStatus, 'Paid'> };

/** POST /invoices/:id/void-line: take a wrong charge off an unsettled invoice. */
export interface VoidLineRequest {
  kind: 'bed' | 'operation' | 'prescription';
  id: number;
}

/* ---------- Login (HTA 4.3) ---------- */

export type UserRole = 'admin' | 'doctor' | 'nurse' | 'staff';

/** The logged-in user, as returned by POST /auth/login and GET /auth/me. */
export interface AuthUser {
  user_id: number;
  username: string;
  role: UserRole;
  doctor_id: number | null;   // set for doctor accounts
  nurse_id: number | null;    // set for nurse accounts
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;              // send as `Authorization: Bearer <token>`
  expires_at: ISODateTime;
  user: AuthUser;
}
