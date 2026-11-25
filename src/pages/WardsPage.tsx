// Flow 2 · wards with live bed availability and the staff on each ward (HTA 2.4)
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { WardStaffing } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

/** "Name A, Name B" or a dash when nobody is assigned. */
const names = (list: string[]) => (list.length ? list.join(', ') : '—');

export default function WardsPage() {
  const wards = useApi(() => hospitalApi.listWardStaffing(), []);

  return (
    <>
      <PageHeader title="Wards" subtitle="Ward capacity, live bed availability and the staff on each ward" />
      <Panel>
        <SearchableTable<WardStaffing>
          rows={wards.data}
          loading={wards.loading}
          error={wards.error}
          rowKey={(w) => w.ward_id}
          searchFields={['ward_class', 'unit', 'floor']}
          searchLabel="Search class, unit or floor"
          emptyText="No wards."
          columns={[
            { header: 'Ward', render: (w) => w.ward_id },
            { header: 'Class', render: (w) => w.ward_class },
            { header: 'Floor', align: 'right', render: (w) => w.floor },
            { header: 'Unit', align: 'right', render: (w) => w.unit },
            { header: 'Capacity', align: 'right', render: (w) => w.bed_capacity },
            { header: 'Beds', align: 'right', render: (w) => w.total_beds },
            { header: 'Available', align: 'right', render: (w) => w.available },
            { header: 'Occupied', align: 'right', render: (w) => w.occupied },
            { header: 'Maintenance', align: 'right', render: (w) => w.maintenance },
            { header: 'Doctors', render: (w) => names(w.doctors.map((d) => d.doctor_name)) },
            { header: 'Nurses', render: (w) => names(w.nurses.map((n) => n.nurse_name)) },
          ]}
        />
      </Panel>
    </>
  );
}
