// Flows 2, 4 · prescriptions (the ERD's "Pharmacy"); the price is set per invoice at checkout
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { Doctor, Prescription } from '../types';
import { paths } from '../routes';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

export default function PharmacyPage() {
  const prescriptions = useApi(() => hospitalApi.listPrescriptions(), []);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const doctorById = new Map<number, Doctor>((doctors.data ?? []).map((d) => [d.doctor_id, d]));

  return (
    <>
      <PageHeader title="Prescriptions" subtitle="Medication prescribed by doctors. Costs are entered when the patient is billed." />
      <Panel>
        <SearchableTable<Prescription>
          rows={prescriptions.data}
          loading={prescriptions.loading}
          error={prescriptions.error ?? doctors.error}
          rowKey={(p) => p.prescription_id}
          searchFields={['medication', 'nric', 'doctor_id']}
          searchLabel="Search medication, NRIC or doctor id"
          emptyText="No prescriptions."
          columns={[
            { header: 'ID', render: (p) => p.prescription_id },
            { header: 'Medication', render: (p) => p.medication },
            { header: 'Patient', render: (p) => <Link to={paths.patientRecord(p.nric)}>{p.nric}</Link> },
            { header: 'Prescribed by', render: (p) => doctorById.get(p.doctor_id)?.doctor_name ?? p.doctor_id },
          ]}
        />
      </Panel>
    </>
  );
}
