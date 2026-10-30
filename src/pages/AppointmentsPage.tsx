// Flows 2–3 · appointment list with status filter and search
import { useState } from 'react';
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { APPOINTMENT_STATUSES, type Appointment, type AppointmentStatus, type Doctor } from '../types';
import { formatDateTime } from '../lib/format';
import { paths } from '../routes';
import SearchableTable from '../components/common/SearchableTable';
import Field from '../components/common/Field';
import StatusBadge from '../components/common/StatusBadge';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

export default function AppointmentsPage() {
  const appointments = useApi(() => hospitalApi.listAppointments(), []);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const [status, setStatus] = useState<AppointmentStatus | ''>('Scheduled');
  const doctorById = new Map<number, Doctor>((doctors.data ?? []).map((d) => [d.doctor_id, d]));

  return (
    <>
      <PageHeader title="Appointments" subtitle="Booked visits by doctor and status" />
      <Panel>
        <SearchableTable<Appointment>
          rows={appointments.data}
          loading={appointments.loading}
          error={appointments.error ?? doctors.error}
          rowKey={(a) => a.appointment_id}
          searchFields={['nric', 'doctor_id']}
          searchLabel="Search NRIC or doctor id"
          filter={(a) => !status || a.appointment_status === status}
          filters={
            <Field label="Status">
              <select value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus | '')}>
                <option value="">All</option>
                {APPOINTMENT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </Field>
          }
          emptyText="No appointments."
          columns={[
            { header: 'ID', render: (a) => a.appointment_id },
            { header: 'Time', render: (a) => formatDateTime(a.scheduled_time) },
            { header: 'Patient', render: (a) => <Link to={paths.patientRecord(a.nric)}>{a.nric}</Link> },
            {
              header: 'Doctor',
              render: (a) => {
                const d = doctorById.get(a.doctor_id);
                return d ? `${d.doctor_name}${d.department ? ` (${d.department})` : ''}` : a.doctor_id;
              },
            },
            { header: 'Status', render: (a) => <StatusBadge status={a.appointment_status} /> },
          ]}
        />
      </Panel>
    </>
  );
}
