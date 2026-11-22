/**
 * Single source of truth for URLs. Pages and links import from here
 * so a path only ever changes in one place.
 */
export const ROUTES = {
  login: '/login',
  dashboard: '/',
  patients: '/patients',
  patientRecord: '/patients/:nric',
  appointments: '/appointments',
  triage: '/triage/new',
  beds: '/beds',
  vitals: '/vitals',
  vitalsForPatient: '/vitals/:nric',
  operations: '/operations',
  pharmacy: '/pharmacy',
  billing: '/billing',
  invoice: '/billing/:invoiceId',
  checkout: '/billing/checkout/:admissionId',
  wards: '/wards',
  staff: '/staff',
  doctorWorkload: '/doctor-workload',
} as const;

/** Build concrete URLs for parameterised routes. */
export const paths = {
  patientRecord: (nric: string) => `/patients/${encodeURIComponent(nric)}`,
  vitalsForPatient: (nric: string) => `/vitals/${encodeURIComponent(nric)}`,
  invoice: (invoiceId: number) => `/billing/${invoiceId}`,
  checkout: (admissionId: number) => `/billing/checkout/${admissionId}`,
  bedsForPatient: (nric: string, admissionId: number) => `/beds?nric=${encodeURIComponent(nric)}&visit=${admissionId}`,
  triageForPatient: (nric: string) => `/triage/new?nric=${encodeURIComponent(nric)}`,
};

export interface NavItem {
  label: string;
  to: string;
}

/** Sidebar modules — order follows Flow 1 (App navigation). */
export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: ROUTES.dashboard },
  { label: 'Patients', to: ROUTES.patients },
  { label: 'Appointments', to: ROUTES.appointments },
  { label: 'Admissions & beds', to: ROUTES.beds },
  { label: 'Vitals', to: ROUTES.vitals },
  { label: 'Operations', to: ROUTES.operations },
  { label: 'Prescriptions', to: ROUTES.pharmacy },
  { label: 'Billing', to: ROUTES.billing },
  { label: 'Wards', to: ROUTES.wards },
  { label: 'Doctors & nurses', to: ROUTES.staff },
  { label: 'Doctor workload', to: ROUTES.doctorWorkload },
];
