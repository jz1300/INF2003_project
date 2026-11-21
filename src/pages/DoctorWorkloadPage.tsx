import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { DoctorWorkload } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Button from '../components/common/Button';

export default function DoctorWorkloadPage() {
  const workload = useApi(() => hospitalApi.listDoctorWorkload(), []);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await hospitalApi.refreshDoctorWorkload();
      workload.reload();
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : String(error));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Doctor workload"
        subtitle="Scheduled and completed workload from mv_doctor_workload"
        actions={<Button onClick={refresh} disabled={refreshing}>
          {refreshing ? 'Refreshing...' : 'Refresh view'}
        </Button>}
      />
      <Panel>
        <SearchableTable<DoctorWorkload>
          rows={workload.data}
          loading={workload.loading || refreshing}
          error={workload.error ?? refreshError}
          rowKey={(doctor) => doctor.doctor_id}
          searchFields={['doctor_name', 'department', 'doctor_id']}
          searchLabel="Search name, department or ID"
          emptyText="No doctor workload data."
          columns={[
            { header: 'ID', render: (doctor) => doctor.doctor_id },
            { header: 'Doctor', render: (doctor) => doctor.doctor_name },
            { header: 'Department', render: (doctor) => doctor.department ?? '—' },
            { header: 'Scheduled appointments', align: 'right', render: (doctor) => doctor.scheduled_appts },
            { header: 'Completed appointments', align: 'right', render: (doctor) => doctor.completed_appts },
            { header: 'Scheduled operations', align: 'right', render: (doctor) => doctor.scheduled_ops },
            { header: 'Completed operations', align: 'right', render: (doctor) => doctor.completed_ops },
          ]}
        />
      </Panel>
    </>
  );
}
