/**
 * Request / response shapes that combine tables (joins, sums, transactions).
 * They are produced by the Express API with plain SQL. Every endpoint, with the
 * SQL that builds its response, is listed in API_CONTRACT.md.
 */
import type {
  Admission, Bed, Doctor, ISODateTime, Invoice, Money, Nurse, Operation, PaymentStatus, Prescription, TriageUrgency, Ward,
} from './relational';
import type { VitalKey } from './nonRelational';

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
 * Costs are entered by staff at checkout, because operations and prescriptions
 * have no price column in the schema.
 */
export interface BillingPreview {
  admission: AdmissionWithPatient;
  bed: Bed | null;
  ward: Ward | null;
  operations: Operation[];         // this patient's operations not yet on any invoice
  prescriptions: Prescription[];   // this patient's prescriptions not yet on any invoice
  existing_invoices: InvoiceSummary[]; // invoices already linked to this admission
  /** True if an invoice for this admission already has an invoicebeds row for its bed. */
  bed_already_billed: boolean;
}

/** POST /invoices: one transaction inserts the invoice and all its lines. */
export interface NewInvoiceRequest {
  admission_id: number;
  payment_status: 'Unpaid';
  beds: { bed_id: number; cost: Money }[];
  operations: { operation_id: number; cost: Money }[];
  prescriptions: { prescription_id: number; cost: Money }[];
}

/** PATCH /invoices/:id/payment */
export interface PaymentRequest {
  payment_status: Exclude<PaymentStatus, 'Unpaid'>;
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
