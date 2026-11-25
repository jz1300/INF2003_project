/**
 * One typed function per Express endpoint. Components call these,
 * never `fetch` directly, so the URL list stays in one file.
 * Paths use the table names from db/schema.sql. Keep in sync with API_CONTRACT.md.
 */
import { api, qs } from './client';
import type {
  Admission, AdmissionStatus, AdmissionWithPatient, AdmitRequest, Appointment, AssignedNurse, Bed,
  BillingPreview, ClinicalNote, DashboardSummary, DischargeRequest, Doctor, DoctorWardRow, Invoice,
  InvoiceDetail, InvoiceSummary, NewInvoiceRequest, NewPatient, Nurse, Operation, Patient,
  PatientAdmission, PatientUpdate, PaymentRequest, PaymentStatus, Prescription, TelemetryHourly, TelemetryReading,
  TriageRequest, Ward,
  DoctorWorkload, WardAvailability, WardStaffing, AuthUser, LoginRequest, LoginResponse,
  DoctorInput, NurseInput, WardInput,
} from '../types';

const enc = encodeURIComponent;

export const hospitalApi = {
  /* Login (the token is attached to every request by client.ts) */
  login: (l: LoginRequest) => api.post<LoginResponse>('/auth/login', l),
  getCurrentUser: () => api.get<AuthUser>('/auth/me'),

  /* Dashboard */
  getDashboardSummary: () => api.get<DashboardSummary>('/dashboard/summary'),

  /* Patients */
  listPatients: (q?: string) => api.get<Patient[]>(`/patients${qs({ q })}`),
  getPatient: (nric: string) => api.get<Patient>(`/patients/${enc(nric)}`),
  createPatient: (p: NewPatient) => api.post<Patient>('/patients', p),
  updatePatient: (nric: string, p: PatientUpdate) => api.put<Patient>(`/patients/${enc(nric)}`, p),
  listPatientAdmissions: (nric: string) => api.get<PatientAdmission[]>(`/patients/${enc(nric)}/admissions`),
  listPatientNurses: (nric: string) => api.get<AssignedNurse[]>(`/patients/${enc(nric)}/nurses`),

  /* Triage (PostgreSQL admission and nurse assignment) */
  createTriage: (t: TriageRequest) => api.post<Admission>('/triage', t),
  setTriageOutcome: (admissionId: number, admission_status: 'Pending' | 'Closed') =>
    api.patch<Admission>(`/admissions/${admissionId}/triage-outcome`, { admission_status }),

  /* Clinical notes (MongoDB) */
  listNotes: (nric: string) => api.get<ClinicalNote[]>(`/notes${qs({ nric })}`),

  /* Wards, beds, admissions */
  listWards: () => api.get<Ward[]>('/wards'),
  listWardAvailability: () => api.get<WardAvailability[]>('/wards/availability'),
  /** Each ward's free beds plus its doctors and nurses (HTA 2.4). */
  listWardStaffing: () => api.get<WardStaffing[]>('/wards/staffing'),
  listBeds: () => api.get<Bed[]>('/beds'),
  listAdmissions: (status: AdmissionStatus) =>
    api.get<AdmissionWithPatient[]>(`/admissions${qs({ status })}`),
  admitPatient: (a: AdmitRequest) => api.post<Admission>('/admissions', a),
  dischargePatient: (admissionId: number, d: DischargeRequest = {}) =>
    api.patch<Admission>(`/admissions/${admissionId}/discharge`, d),

  /* Vitals telemetry (MongoDB time-series) */
  getVitals: (nric: string, from: string, to: string) =>
    api.get<TelemetryReading[]>(`/vitals/${enc(nric)}${qs({ from, to })}`),
  /** Hourly averages (HTA 3.4); still there after old raw readings are deleted. */
  getHourlyVitals: (nric: string, from?: string) =>
    api.get<TelemetryHourly[]>(`/vitals/${enc(nric)}/hourly${qs({ from })}`),

  /* Staff */
  listDoctors: () => api.get<Doctor[]>('/doctors'),
  listNurses: () => api.get<Nurse[]>('/nurses'),
  listDoctorWards: () => api.get<DoctorWardRow[]>('/doctorwards'),
  /* Staff management (HTA 2.4; admin only, enforced by the API) */
  createDoctor: (d: DoctorInput) => api.post<Doctor>('/doctors', d),
  updateDoctor: (id: number, d: Partial<DoctorInput> & { resigned_on?: string | null }) =>
    api.patch<Doctor>(`/doctors/${id}`, d),
  createNurse: (n: NurseInput) => api.post<Nurse>('/nurses', n),
  updateNurse: (id: number, n: Partial<NurseInput> & { resigned_on?: string | null }) =>
    api.patch<Nurse>(`/nurses/${id}`, n),
  assignDoctorWard: (doctorId: number, wardId: number) =>
    api.post<DoctorWardRow>('/doctorwards', { doctor_id: doctorId, ward_id: wardId }),
  unassignDoctorWard: (doctorId: number, wardId: number) => api.del(`/doctorwards/${doctorId}/${wardId}`),
  createWard: (w: WardInput) => api.post<Ward>('/wards', w),
  createBed: (wardId: number) => api.post<Bed>('/beds', { ward_id: wardId, occupancy_status: 'Available' }),
  listDoctorWorkload: () => api.get<DoctorWorkload[]>('/views/mv_doctor_workload'),
  refreshDoctorWorkload: () => api.post<void>('/views/mv_doctor_workload/refresh', {}),

  /* Appointments, operations, prescriptions */
  listAppointments: () => api.get<Appointment[]>('/appointments'),
  listOperations: () => api.get<Operation[]>('/operations'),
  listPrescriptions: () => api.get<Prescription[]>('/prescriptions'),
  createPrescription: (p: { nric: string; doctor_id: number; medication: string }) =>
    api.post<Prescription>('/prescriptions', p),

  /* Invoices */
  listInvoices: (status?: PaymentStatus | '') => api.get<InvoiceSummary[]>(`/invoices${qs({ status })}`),
  getInvoice: (invoiceId: number) => api.get<InvoiceDetail>(`/invoices/${invoiceId}`),
  getBillingPreview: (admissionId: number) => api.get<BillingPreview>(`/billing/preview/${admissionId}`),
  createInvoice: (b: NewInvoiceRequest) => api.post<Invoice>('/invoices', b),
  recordPayment: (invoiceId: number, p: PaymentRequest) =>
    api.patch<Invoice>(`/invoices/${invoiceId}/payment`, p),
};
