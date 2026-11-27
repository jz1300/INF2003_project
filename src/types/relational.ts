/**
 * PostgreSQL tables: one interface per table in db/schema.sql.
 * This file mirrors the schema exactly. If the schema changes, change this file.
 *
 * Conventions
 * - Field names are exactly the column names. Table names are unquoted in the
 *   schema, so PostgreSQL stores them lowercase (Patients → patients).
 * - Status values are exactly the strings in each column's CHECK constraint
 *   (capitalised: 'Admitted', 'Paid', …).
 * - `| null` marks columns declared NULL in the schema.
 * - DATE / TIMESTAMP columns arrive as ISO-8601 strings over JSON.
 * - DECIMAL(10,2) arrives as a string from the pg driver; the API must cast it
 *   to a number (e.g. `cost::float8`) before sending.
 */

export type ISODate = string;      // 'YYYY-MM-DD'
export type ISODateTime = string;  // 'YYYY-MM-DDTHH:mm:ss…'
export type Money = number;

/* ---------- Status values (CHECK constraints) ---------- */

export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';
export type OccupancyStatus = 'Available' | 'Occupied' | 'Maintenance';
export type AdmissionStatus = 'Triage' | 'Pending' | 'Admitted' | 'Discharged' | 'Closed';
export type TriageUrgency = 'low' | 'medium' | 'high' | 'critical';
export type AppointmentStatus = 'Scheduled' | 'Completed' | 'Cancelled' | 'No-show';
export type OperationStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';
export type Gender = 'Female' | 'Male' | 'Other';
export type AppointmentType = 'New' | 'Follow-up' | 'Referral';   // Referral = from a polyclinic
export type Urgency = TriageUrgency;

export const GENDERS: Gender[] = ['Female', 'Male', 'Other'];
export const APPOINTMENT_TYPES: AppointmentType[] = ['New', 'Follow-up', 'Referral'];
export const URGENCIES: Urgency[] = ['low', 'medium', 'high', 'critical'];

export const BLOOD_TYPES: BloodType[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const OCCUPANCY_STATUSES: OccupancyStatus[] = ['Available', 'Occupied', 'Maintenance'];
export const ADMISSION_STATUSES: AdmissionStatus[] = ['Triage', 'Pending', 'Admitted', 'Discharged', 'Closed'];
export const APPOINTMENT_STATUSES: AppointmentStatus[] = ['Scheduled', 'Completed', 'Cancelled', 'No-show'];
export const OPERATION_STATUSES: OperationStatus[] = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'];
export const PAYMENT_STATUSES: PaymentStatus[] = ['Unpaid', 'Partial', 'Paid'];

/* ---------- Strong entities ---------- */

/** patients */
export interface Patient {
  nric: string;                          // PK, CHAR(9)
  full_name: string;
  dob: ISODate;
  gender: Gender | null;
  blood_type: BloodType | null;
  pre_existing_conditions: string | null;
  archived_at: ISODateTime | null;       // set instead of deleting (HTA 2.1); null = active
}

/** wards */
export interface Ward {
  ward_id: number;                       // PK
  floor: number;
  unit: number;
  ward_class: string;                    // VARCHAR(3), e.g. 'A', 'B1', 'B2', 'C'
  bed_capacity: number;
  daily_rate: Money;                     // bed charge per day
}

/** doctors */
export interface Doctor {
  doctor_id: number;                     // PK
  doctor_name: string;
  department: string | null;
  contact: string | null;
  resigned_on: ISODate | null;           // the day they left; null = still working (db/staff.sql)
}

/* ---------- Entities with 1:N dependencies ---------- */

/** beds */
export interface Bed {
  bed_id: number;                        // PK
  ward_id: number;                       // FK → wards
  occupancy_status: OccupancyStatus;
}

/** nurses */
export interface Nurse {
  nurse_id: number;                      // PK
  nurse_name: string;
  contact: string | null;
  ward_id: number | null;                // FK → wards (null = unassigned)
  resigned_on: ISODate | null;           // the day they left; null = still working (db/staff.sql)
}

/** Fields an admin can set when adding or editing staff (HTA 2.4). */
export type DoctorInput = Pick<Doctor, 'doctor_name' | 'department' | 'contact'>;
export type NurseInput = Pick<Nurse, 'nurse_name' | 'contact' | 'ward_id'>;
export type WardInput = Omit<Ward, 'ward_id'>;

/** admissions */
export interface Admission {
  admission_id: number;                  // PK
  nric: string;                          // FK → patients
  bed_id: number | null;                 // FK → beds
  datetime_in: ISODateTime | null;        // null until admitted
  datetime_out: ISODateTime | null;      // null until discharged
  admission_status: AdmissionStatus;
  reported_condition: string | null;
  assessed_condition: string | null;
  urgency: TriageUrgency | null;
  nurse_id: number | null;
  assessed_at: ISODateTime | null;
}

/** appointments */
export interface Appointment {
  appointment_id: number;                // PK
  nric: string;                          // FK → patients
  doctor_id: number;                     // FK → doctors
  scheduled_time: ISODateTime;
  appointment_type: AppointmentType;
  urgency: Urgency;
  appointment_status: AppointmentStatus;
}

/** operations (cost = the procedure's price; the billed amount is stored per invoice in invoiceoperations) */
export interface Operation {
  operation_id: number;                  // PK
  nric: string;                          // FK → patients
  doctor_id: number;                     // FK → doctors
  procedure_name: string;
  operating_room: string | null;
  scheduled_start: ISODateTime;
  scheduled_end: ISODateTime;            // after scheduled_start
  cost: Money | null;
  operation_status: OperationStatus;
}

/** invoices (no totals column: totals are summed from the three invoice line tables) */
export interface Invoice {
  invoice_id: number;                    // PK
  admission_id: number | null;           // FK → admissions
  payment_status: PaymentStatus;
  amount_paid: Money;                    // money received so far (HTA 2.7)
}

/** prescriptions (cost = the order's price; the billed amount is stored per invoice in invoiceprescriptions) */
export interface Prescription {
  prescription_id: number;               // PK
  nric: string;                          // FK → patients
  doctor_id: number;                     // FK → doctors
  medication: string;
  cost: Money | null;                    // price of the order
}

/* ---------- M:N relationship tables ---------- */

/** invoiceoperations: an operation billed on an invoice */
export interface InvoiceOperation {
  invoice_id: number;
  operation_id: number;
  cost: Money;
}

/** invoiceprescriptions: a prescription billed on an invoice */
export interface InvoicePrescription {
  invoice_id: number;
  prescription_id: number;
  cost: Money;
}

/** invoicebeds: bed occupancy billed on an invoice */
export interface InvoiceBed {
  invoice_id: number;
  bed_id: number;
  cost: Money;
}

/** patientnurses: nurse assigned to a patient */
export interface PatientNurse {
  nric: string;
  nurse_id: number;
}

/** doctorwards: doctor assigned to a ward */
export interface DoctorWard {
  doctor_id: number;
  ward_id: number;
}

/* ---------- Form payloads (what the client POSTs) ---------- */
// Same shape as the row minus the generated identity key.

export type NewPatient = Omit<Patient, 'archived_at'>;  // nric is user-entered
export type PatientUpdate = Omit<Patient, 'nric' | 'archived_at'>;
