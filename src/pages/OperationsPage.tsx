// Flows 2, 4 · operations list with status filter and search
import { useState } from 'react';
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { OPERATION_STATUSES, type Doctor, type Operation, type OperationStatus } from '../types';
import { paths } from '../routes';
import SearchableTable from '../components/common/SearchableTable';
import Field from '../components/common/Field';
import StatusBadge from '../components/common/StatusBadge';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

export default function OperationsPage() {
  const operations = useApi(() => hospitalApi.listOperations(), []);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const doctorById = new Map<number, Doctor>((doctors.data ?? []).map((d) => [d.doctor_id, d]));
  const [status, setStatus] = useState<OperationStatus | ''>('Scheduled');

  return (
    <>
      <PageHeader title="Operations" subtitle="Scheduled and completed procedures" />
      <Panel>
        <SearchableTable<Operation>
          rows={operations.data}
          loading={operations.loading}
          error={operations.error}
          rowKey={(o) => o.operation_id}
          searchFields={['nric', 'procedure_name', 'operating_room']}
          searchLabel="Search NRIC, procedure or room"
          filter={(o) => !status || o.operation_status === status}
          filters={
            <Field label="Status">
              <select value={status} onChange={(e) => setStatus(e.target.value as OperationStatus | '')}>
                <option value="">All</option>
                {OPERATION_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </Field>
          }
          emptyText="No operations."
          columns={[
            { header: 'ID', render: (o) => o.operation_id },
            { header: 'Patient', render: (o) => <Link to={paths.patientRecord(o.nric)}>{o.nric}</Link> },
            { header: 'Doctor', render: (o) => doctorById.get(o.doctor_id)?.doctor_name ?? o.doctor_id },
            { header: 'Procedure', render: (o) => o.procedure_name },
            { header: 'Room', render: (o) => o.operating_room ?? '—' },
            { header: 'Status', render: (o) => <StatusBadge status={o.operation_status} /> },
          ]}
        />
      </Panel>
    </>
  );
}
