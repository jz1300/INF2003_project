// Flow 2 · wards with live bed availability
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { WardAvailability } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';

export default function WardsPage() {
  const wards = useApi(() => hospitalApi.listWardAvailability(), []);

  return (
    <>
      <PageHeader title="Wards" subtitle="Ward capacity and live bed availability" />
      <Panel>
        <SearchableTable<WardAvailability>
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
          ]}
        />
      </Panel>
    </>
  );
}
