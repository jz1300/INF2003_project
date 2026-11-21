import { Route, Routes } from 'react-router';
import { ROUTES } from './routes';
import AppLayout from './components/layout/AppLayout';
import RequireLogin from './components/auth/RequireLogin';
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

export default function App() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<LoginPage />} />
      {/* Every other page needs a login and renders inside the sidebar layout */}
      <Route element={<RequireLogin><AppLayout /></RequireLogin>}>
        <Route index element={<DashboardPage />} />
        <Route path={ROUTES.patients} element={<PatientListPage />} />
        <Route path={ROUTES.patientRecord} element={<PatientRecordPage />} />
        <Route path={ROUTES.appointments} element={<AppointmentsPage />} />
        <Route path={ROUTES.triage} element={<TriagePage />} />
        <Route path={ROUTES.beds} element={<BedBoardPage />} />
        <Route path={ROUTES.vitals} element={<VitalsMonitorPage />} />
        <Route path={ROUTES.vitalsForPatient} element={<VitalsMonitorPage />} />
        <Route path={ROUTES.operations} element={<OperationsPage />} />
        <Route path={ROUTES.pharmacy} element={<PharmacyPage />} />
        <Route path={ROUTES.billing} element={<BillingListPage />} />
        <Route path={ROUTES.invoice} element={<InvoicePage />} />
        <Route path={ROUTES.checkout} element={<CheckoutPage />} />
        <Route path={ROUTES.wards} element={<WardsPage />} />
        <Route path={ROUTES.staff} element={<StaffPage />} />
        <Route path={ROUTES.doctorWorkload} element={<DoctorWorkloadPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
