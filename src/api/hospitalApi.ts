/**
 * One typed function per Express endpoint. Components call these,
 * never `fetch` directly, so the URL list stays in one file.
 * Paths use the table names from db/schema.sql. Keep in sync with API_CONTRACT.md.
 */
import { api, qs } from './client';
import type {
  Admission, AdmissionStatus, AdmissionWithPatient, AdmitRequest, Appointment, AppointmentFilters, AppointmentRow,
  AssignedNurse, Bed, BookAppointmentRequest, DoctorDay, MedicationPrice, NewNoteRequest, PatientBalance, PrescriptionRow,
  ReportInfo, ReportResult, SlotSuggestions, VoidLineRequest,
  OperatingSchedule, OperationFilters, OperationRow, OperationStatus, ProcedureCatalogue, ScheduleOperationRequest,
  BillingPreview, ClinicalNote, DashboardSummary, DischargeRequest, Doctor, DoctorWardRow, Invoice,
  InvoiceDetail, InvoiceSummary, NewInvoiceRequest, NewPatient, Nurse, Operation, Patient,
  PatientAdmission, PatientFilters, PatientListRow, PatientOverview, PatientUpdate, PaymentRequest, PaymentStatus, Prescription, TelemetryHourly, TelemetryReading,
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
  /** Search and filter; archived patients only when filters.archived asks for them (HTA 2.1). */
  listPatients: (filters: PatientFilters = {}) => api.get<PatientListRow[]>(`/patients${qs({ ...filters })}`),
  getPatient: (nric: string) => api.get<Patient>(`/patients/${enc(nric)}`),
  /** Everything about one patient: visits, appointments, operations, prescriptions, bills, notes. */
  getPatientOverview: (nric: string) => api.get<PatientOverview>(`/patients/${enc(nric)}/overview`),
  /** Admin only. Archives instead of deleting, so the history is kept. */
  archivePatient: (nric: string) => api.del(`/patients/${enc(nric)}`),
  restorePatient: (nric: string) => api.post<Patient>(`/patients/${enc(nric)}/restore`, {}),
  createPatient: (p: NewPatient) => api.post<Patient>('/patients', p),
  updatePatient: (nric: string, p: PatientUpdate) => api.put<Patient>(`/patients/${enc(nric)}`, p),
  listPatientAdmissions: (nric: string) => api.get<PatientAdmission[]>(`/patients/${enc(nric)}/admissions`),
  listPatientNurses: (nric: string) => api.get<AssignedNurse[]>(`/patients/${enc(nric)}/nurses`),

  /* Triage (PostgreSQL admission and nurse assignment) */
  createTriage: (t: TriageRequest) => api.post<Admission>('/triage', t),
  setTriageOutcome: (admissionId: number, admission_status: 'Pending' | 'Closed') =>
    api.patch<Admission>(`/admissions/${admissionId}/triage-outcome`, { admission_status }),

  /* Clinical notes (MongoDB) */
  /** q = keyword search over the note text (MongoDB text index). */
  listNotes: (nric: string, q?: string) => api.get<ClinicalNote[]>(`/notes${qs({ nric, q })}`),
  /** Doctors and nurses write notes as themselves (the API takes the author from the login). */
  createNote: (n: NewNoteRequest) => api.post<ClinicalNote>('/notes', n),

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
  /* Appointments (HTA 2.3) */
  listAppointments: (filters: AppointmentFilters = {}) =>
    api.get<AppointmentRow[]>(`/appointments${qs({ ...filters })}`),
  /** A doctor's day in 30-minute slots: free ones to book, and what fills the others. */
  getDoctorDay: (doctorId: number, date: string) =>
    api.get<DoctorDay>(`/appointments/slots${qs({ doctor_id: doctorId, date })}`),
  /** Earliest free slots for the patient's condition (department) and urgency (how soon). */
  suggestSlots: (nric: string, urgency: string, doctorId?: number) =>
    api.get<SlotSuggestions>(`/appointments/suggest${qs({ nric, urgency, doctor_id: doctorId })}`),
  bookAppointment: (b: BookAppointmentRequest) => api.post<Appointment>('/appointments', b),
  rescheduleAppointment: (id: number, scheduled_time: string, doctor_id?: number) =>
    api.patch<Appointment>(`/appointments/${id}/reschedule`, { scheduled_time, doctor_id }),
  cancelAppointment: (id: number) => api.patch<Appointment>(`/appointments/${id}/cancel`, {}),
  setAppointmentOutcome: (id: number, appointment_status: 'Completed' | 'No-show') =>
    api.patch<Appointment>(`/appointments/${id}/outcome`, { appointment_status }),
  /* Operation scheduling (HTA 2.5) */
  listOperations: (f: OperationFilters = {}) => api.get<OperationRow[]>(`/operations${qs({ ...f })}`),
  getOperatingSchedule: (date: string, days = 1) =>
    api.get<OperatingSchedule>(`/operations/schedule${qs({ date, days })}`),
  listProcedures: () => api.get<ProcedureCatalogue>('/operations/procedures'),
  scheduleOperation: (o: ScheduleOperationRequest) => api.post<Operation>('/operations', o),
  rescheduleOperation: (id: number, r: { scheduled_start: string; scheduled_end: string; operating_room?: string; doctor_id?: number }) =>
    api.patch<Operation>(`/operations/${id}/reschedule`, r),
  setOperationStatus: (id: number, operation_status: OperationStatus) =>
    api.patch<Operation>(`/operations/${id}/status`, { operation_status }),
  /* Pharmacy orders (HTA 2.6) */
  listPrescriptions: (f: { nric?: string; billed?: 'yes' | 'no' | '' } = {}) =>
    api.get<PrescriptionRow[]>(`/prescriptions${qs({ ...f })}`),
  listMedications: () => api.get<MedicationPrice[]>('/prescriptions/medications'),
  createPrescription: (p: { nric: string; doctor_id: number; medication: string; cost: number }) =>
    api.post<Prescription>('/prescriptions', p),

  /* Reports: complex queries from db/complex_queries.sql (HTA 4.2), read-only */
  listReports: () => api.get<ReportInfo[]>('/reports'),
  runReport: (name: string) => api.get<ReportResult>(`/reports/${enc(name)}`),

  /* Invoices */
  /** status 'Outstanding' = not fully paid (Unpaid or Partial). */
  listInvoices: (status?: PaymentStatus | 'Outstanding' | '') => api.get<InvoiceSummary[]>(`/invoices${qs({ status })}`),
  getInvoice: (invoiceId: number) => api.get<InvoiceDetail>(`/invoices/${invoiceId}`),
  getBillingPreview: (admissionId: number) => api.get<BillingPreview>(`/billing/preview/${admissionId}`),
  createInvoice: (b: NewInvoiceRequest) => api.post<Invoice>('/invoices', b),
  recordPayment: (invoiceId: number, p: PaymentRequest) =>
    api.patch<Invoice>(`/invoices/${invoiceId}/payment`, p),
  /** Take a wrong charge off an invoice that is not settled yet (HTA 2.7). */
  voidInvoiceLine: (invoiceId: number, v: VoidLineRequest) =>
    api.post<Invoice>(`/invoices/${invoiceId}/void-line`, v),
  /** Each patient's outstanding balance; all = include patients who owe nothing. */
  listBalances: (all = false) => api.get<PatientBalance[]>(`/billing/balances${qs({ all: all ? 1 : undefined })}`),
};
