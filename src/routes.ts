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
  reports: '/reports',
} as const;

/** Build concrete URLs for parameterised routes. */
export const paths = {
  patientRecord: (nric: string) => `/patients/${encodeURIComponent(nric)}`,
  vitalsForPatient: (nric: string) => `/vitals/${encodeURIComponent(nric)}`,
  invoice: (invoiceId: number) => `/billing/${invoiceId}`,
  checkout: (admissionId: number) => `/billing/checkout/${admissionId}`,
  bedsForPatient: (nric: string, admissionId: number) => `/beds?nric=${encodeURIComponent(nric)}&visit=${admissionId}`,
  triageForPatient: (nric: string) => `/triage/new?nric=${encodeURIComponent(nric)}`,
  bookAppointmentFor: (nric: string) => `/appointments?nric=${encodeURIComponent(nric)}`,
};

export type Role = 'admin' | 'doctor' | 'nurse' | 'staff';
const ALL: Role[] = ['admin', 'doctor', 'nurse', 'staff'];

export interface NavItem {
  label: string;
  to: string;
  /** Roles that see this module in the menu and may open it (HTA 1.7 role-based menus). */
  roles: Role[];
}

/**
 * Sidebar modules — order follows Flow 1 (App navigation). Each role sees the modules for its job:
 * doctors the clinical ones, nurses the ward ones, front desk (staff) bookings and billing, admins all.
 * This only shapes the menu; the API's own rules (express/src/auth.js POLICY) still decide what each role may do.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: ROUTES.dashboard, roles: ALL },
  { label: 'Patients', to: ROUTES.patients, roles: ALL },
  { label: 'Appointments', to: ROUTES.appointments, roles: ['admin', 'doctor', 'staff'] },
  { label: 'Admissions & beds', to: ROUTES.beds, roles: ALL },
  { label: 'Vitals', to: ROUTES.vitals, roles: ['admin', 'doctor', 'nurse'] },
  { label: 'Operations', to: ROUTES.operations, roles: ['admin', 'doctor', 'nurse'] },
  { label: 'Prescriptions', to: ROUTES.pharmacy, roles: ['admin', 'doctor', 'nurse'] },
  { label: 'Billing', to: ROUTES.billing, roles: ['admin', 'staff'] },
  { label: 'Wards', to: ROUTES.wards, roles: ALL },
  { label: 'Doctors & nurses', to: ROUTES.staff, roles: ['admin', 'staff'] },
  { label: 'Doctor workload', to: ROUTES.doctorWorkload, roles: ['admin', 'doctor'] },
  { label: 'Reports', to: ROUTES.reports, roles: ['admin', 'doctor', 'staff'] },   // HTA 4.2, same roles as the API
];

/** The menu for one role. */
export function navFor(role: Role | undefined): NavItem[] {
  return role ? NAV_ITEMS.filter((item) => item.roles.includes(role)) : [];
}

/** Roles allowed on a module, by its menu path (pages under it, e.g. /billing/12, follow the module). */
export function rolesFor(to: string): Role[] {
  return NAV_ITEMS.find((item) => item.to === to)?.roles ?? ALL;
}
