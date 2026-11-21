// Flow 2 · doctors (with their wards from doctorwards) and nurses
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { Doctor, Nurse } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';

export default function StaffPage() {
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const nurses = useApi(() => hospitalApi.listNurses(), []);
  const doctorWards = useApi(() => hospitalApi.listDoctorWards(), []);

  const wardsOf = (doctorId: number) =>
    (doctorWards.data ?? []).filter((dw) => dw.doctor_id === doctorId).map((dw) => dw.ward_id).sort((a, b) => a - b);

  return (
    <>
      <PageHeader title="Doctors & nurses" subtitle="Staff directory" />
      <Stack>
        <Panel title="Doctors">
          <SearchableTable<Doctor>
            rows={doctors.data}
            loading={doctors.loading}
            error={doctors.error ?? doctorWards.error}
            rowKey={(d) => d.doctor_id}
            searchFields={['doctor_name', 'department']}
            searchLabel="Search name or department"
            emptyText="No doctors."
            columns={[
              { header: 'ID', render: (d) => d.doctor_id },
              { header: 'Name', render: (d) => d.doctor_name },
              { header: 'Department', render: (d) => d.department ?? '—' },
              { header: 'Wards', render: (d) => wardsOf(d.doctor_id).join(', ') || '—' },
              { header: 'Contact', render: (d) => d.contact ?? '—' },
            ]}
          />
        </Panel>

        <Panel title="Nurses">
          <SearchableTable<Nurse>
            rows={nurses.data}
            loading={nurses.loading}
            error={nurses.error}
            rowKey={(n) => n.nurse_id}
            searchFields={['nurse_name', 'ward_id']}
            searchLabel="Search name or ward"
            emptyText="No nurses."
            columns={[
              { header: 'ID', render: (n) => n.nurse_id },
              { header: 'Name', render: (n) => n.nurse_name },
              { header: 'Ward', render: (n) => n.ward_id ?? 'Unassigned' },
              { header: 'Contact', render: (n) => n.contact ?? '—' },
            ]}
          />
        </Panel>
      </Stack>
    </>
  );
}
