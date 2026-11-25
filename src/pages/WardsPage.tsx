// Flow 2 · wards with live bed availability and the staff on each ward (HTA 2.4).
// Admins can add a ward and add beds to a ward (bed inventory).
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { getSession } from '../auth/session';
import type { WardStaffing } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import Button from '../components/common/Button';
import Notice from '../components/common/Notice';
import ConfirmDialog from '../components/common/ConfirmDialog';
import WardForm from '../components/wards/WardForm';

/** "Name A, Name B" or a dash when nobody is assigned. */
const names = (list: string[]) => (list.length ? list.join(', ') : '—');

export default function WardsPage() {
  const isAdmin = getSession()?.user.role === 'admin';
  const wards = useApi(() => hospitalApi.listWardStaffing(), []);
  const [adding, setAdding] = useState(false);
  const [bedFor, setBedFor] = useState<WardStaffing | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; kind: 'success' | 'error' } | null>(null);

  async function addBed() {
    if (!bedFor) return;
    setBusy(true);
    try {
      const bed = await hospitalApi.createBed(bedFor.ward_id);
      setNotice({ text: `Added bed ${bed.bed_id} to ward ${bedFor.ward_id}.`, kind: 'success' });
      wards.reload();
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), kind: 'error' });
    } finally {
      setBusy(false);
      setBedFor(null);
    }
  }

  return (
    <>
      <PageHeader title="Wards" subtitle="Ward capacity, live bed availability and the staff on each ward" />
      <Stack>
        {notice && <Notice message={notice.text} kind={notice.kind} />}
        <Panel actions={isAdmin && !adding && <Button variant="primary" size="sm" onClick={() => setAdding(true)}>Add ward</Button>}>
          {adding && (
            <WardForm onCancel={() => setAdding(false)}
              onSaved={(w) => { setAdding(false); setNotice({ text: `Added ward ${w.ward_id}. Add its beds from the table.`, kind: 'success' }); wards.reload(); }} />
          )}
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
              ...(isAdmin ? [{
                header: 'Actions',
                render: (w: WardStaffing) => <Button size="sm" onClick={() => setBedFor(w)}>Add bed</Button>,
              }] : []),
            ]}
          />
        </Panel>
      </Stack>

      <ConfirmDialog open={bedFor !== null} title={`Add a bed to ward ${bedFor?.ward_id ?? ''}?`} confirmLabel="Add bed"
        busy={busy} onConfirm={addBed} onCancel={() => setBedFor(null)}>
        <p>The new bed starts as Available. Ward {bedFor?.ward_id} has {bedFor?.total_beds} bed(s) now, for a capacity of {bedFor?.bed_capacity} patients.</p>
      </ConfirmDialog>
    </>
  );
}
