import { Route, Routes } from 'react-router';
import { ROUTES } from './routes';
import AppLayout from './components/layout/AppLayout';
import RequireLogin from './components/auth/RequireLogin';
import RequireRole from './components/auth/RequireRole';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PatientListPage from './pages/PatientListPage';
import PatientRecordPage from './pages/PatientRecordPage';
import AppointmentsPage from './pages/AppointmentsPage';
import TriagePage from './pages/TriagePage';
import BedBoardPage from './pages/BedBoardPage';
import VitalsMonitorPage from './pages/VitalsMonitorPage';
import OperationsPage from './pages/OperationsPage';
import PharmacyPage from './pages/PharmacyPage';
import BillingListPage from './pages/BillingListPage';
import InvoicePage from './pages/InvoicePage';
import CheckoutPage from './pages/CheckoutPage';
import WardsPage from './pages/WardsPage';
import StaffPage from './pages/StaffPage';
import DoctorWorkloadPage from './pages/DoctorWorkloadPage';
import NotFoundPage from './pages/NotFoundPage';
import ReportsPage from './pages/ReportsPage';

export default function App() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      {/* Every other page needs a login and renders inside the sidebar layout */}
      <Route element={<RequireLogin><AppLayout /></RequireLogin>}>
        <Route index element={<DashboardPage />} />
        <Route path={ROUTES.patients} element={<PatientListPage />} />
        <Route path={ROUTES.patientRecord} element={<PatientRecordPage />} />
        {/* Role-based modules (HTA 1.7): RequireRole uses the roles in routes.ts NAV_ITEMS */}
        <Route path={ROUTES.appointments} element={<RequireRole module={ROUTES.appointments}><AppointmentsPage /></RequireRole>} />
        <Route path={ROUTES.triage} element={<TriagePage />} />
        <Route path={ROUTES.beds} element={<BedBoardPage />} />
        <Route path={ROUTES.vitals} element={<RequireRole module={ROUTES.vitals}><VitalsMonitorPage /></RequireRole>} />
        <Route path={ROUTES.vitalsForPatient} element={<RequireRole module={ROUTES.vitals}><VitalsMonitorPage /></RequireRole>} />
        <Route path={ROUTES.operations} element={<RequireRole module={ROUTES.operations}><OperationsPage /></RequireRole>} />
        <Route path={ROUTES.pharmacy} element={<RequireRole module={ROUTES.pharmacy}><PharmacyPage /></RequireRole>} />
        <Route path={ROUTES.billing} element={<RequireRole module={ROUTES.billing}><BillingListPage /></RequireRole>} />
        <Route path={ROUTES.invoice} element={<RequireRole module={ROUTES.billing}><InvoicePage /></RequireRole>} />
        <Route path={ROUTES.checkout} element={<RequireRole module={ROUTES.billing}><CheckoutPage /></RequireRole>} />
        <Route path={ROUTES.wards} element={<WardsPage />} />
        <Route path={ROUTES.staff} element={<RequireRole module={ROUTES.staff}><StaffPage /></RequireRole>} />
        <Route path={ROUTES.doctorWorkload} element={<RequireRole module={ROUTES.doctorWorkload}><DoctorWorkloadPage /></RequireRole>} />
        <Route path={ROUTES.reports} element={<RequireRole module={ROUTES.reports}><ReportsPage /></RequireRole>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
