// Flow 2 · doctors (with their wards from doctorwards) and nurses.
// HTA 2.4: admins can add and edit staff, assign wards, and mark staff as resigned or reinstate them.
// Resigned staff stay in the list (their past work still points at them); the database
// (db/staff.sql) takes them off their wards and refuses to give them new work.
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { getSession } from '../auth/session';
import { formatDate, todayIsoDate } from '../lib/format';
import type { Doctor, Nurse } from '../types';
import SearchableTable from '../components/common/SearchableTable';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import Button from '../components/common/Button';
import Notice from '../components/common/Notice';
import StatusBadge from '../components/common/StatusBadge';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Field from '../components/common/Field';
import StaffForm from '../components/staff/StaffForm';
import DoctorWardsForm from '../components/staff/DoctorWardsForm';

type Editing =
  | { kind: 'doctor'; doctor?: Doctor }
  | { kind: 'nurse'; nurse?: Nurse }
  | { kind: 'wards'; doctor: Doctor }
  | null;
type Resign = { kind: 'doctor' | 'nurse'; id: number; name: string; resign: boolean } | null;
type Show = 'all' | 'working' | 'resigned';

const statusCell = (resignedOn: string | null) => (resignedOn
  ? <StatusBadge status={`Resigned ${formatDate(resignedOn)}`} tone="neutral" />
  : <StatusBadge status="Working" tone="good" />);

const shows = (show: Show) => (row: { resigned_on: string | null }) =>
  show === 'all' || (show === 'working') === (row.resigned_on === null);

export default function StaffPage() {
  const isAdmin = getSession()?.user.role === 'admin';
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const nurses = useApi(() => hospitalApi.listNurses(), []);
  const doctorWards = useApi(() => hospitalApi.listDoctorWards(), []);
  const wards = useApi(() => hospitalApi.listWards(), []);
  const [editing, setEditing] = useState<Editing>(null);
  const [resign, setResign] = useState<Resign>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; kind: 'success' | 'error' } | null>(null);
  const [showDoctors, setShowDoctors] = useState<Show>('all');
  const [showNurses, setShowNurses] = useState<Show>('all');

  const wardsOf = (doctorId: number) =>
    (doctorWards.data ?? []).filter((dw) => dw.doctor_id === doctorId).map((dw) => dw.ward_id).sort((a, b) => a - b);

  function done(text: string) {
    setEditing(null);
    setNotice({ text, kind: 'success' });
    doctors.reload();
    nurses.reload();
    doctorWards.reload();
  }

  async function confirmResign() {
    if (!resign) return;
    setBusy(true);
    const resigned_on = resign.resign ? todayIsoDate() : null;
    try {
      if (resign.kind === 'doctor') await hospitalApi.updateDoctor(resign.id, { resigned_on });
      else await hospitalApi.updateNurse(resign.id, { resigned_on });
      done(resign.resign
        ? `${resign.name} is marked as resigned and has been taken off their wards.`
        : `${resign.name} is working again. Assign their wards if needed.`);
    } catch (err) {
      setNotice({ text: err instanceof Error ? err.message : String(err), kind: 'error' });
    } finally {
      setBusy(false);
      setResign(null);
    }
  }

  const showSelect = (id: string, value: Show, set: (s: Show) => void) => (
    <Field label="Show">
      <select id={id} value={value} onChange={(e) => set(e.target.value as Show)}>
        <option value="all">Everyone</option>
        <option value="working">Working</option>
        <option value="resigned">Resigned</option>
      </select>
    </Field>
  );

  return (
    <>
      <PageHeader title="Doctors & nurses" subtitle={isAdmin ? 'Staff directory · add, edit, assign wards, mark resigned' : 'Staff directory'} />
      <Stack>
        {notice && <Notice message={notice.text} kind={notice.kind} />}

        <Panel title="Doctors"
          actions={isAdmin && <Button variant="primary" size="sm" onClick={() => setEditing({ kind: 'doctor' })}>Add doctor</Button>}>
          {editing?.kind === 'doctor' && (
            <StaffForm kind="doctor" doctor={editing.doctor} onCancel={() => setEditing(null)}
              onSaved={(d) => done(editing.doctor ? `Saved ${d.doctor_name}.` : `Added ${d.doctor_name} (doctor ${d.doctor_id}).`)} />
          )}
          {editing?.kind === 'wards' && (
            <DoctorWardsForm doctor={editing.doctor} wards={wards.data ?? []} current={wardsOf(editing.doctor.doctor_id)}
              onCancel={() => setEditing(null)} onSaved={() => done(`Updated the wards of ${editing.doctor.doctor_name}.`)} />
          )}
          <SearchableTable<Doctor>
            rows={doctors.data}
            loading={doctors.loading}
            error={doctors.error ?? doctorWards.error}
            rowKey={(d) => d.doctor_id}
            searchFields={['doctor_name', 'department']}
            searchLabel="Search name or department"
            filter={shows(showDoctors)}
            filters={showSelect('show-doctors', showDoctors, setShowDoctors)}
            emptyText="No doctors."
            columns={[
              { header: 'ID', render: (d) => d.doctor_id },
              { header: 'Name', render: (d) => d.doctor_name },
              { header: 'Department', render: (d) => d.department ?? '—' },
              { header: 'Wards', render: (d) => wardsOf(d.doctor_id).join(', ') || '—' },
              { header: 'Contact', render: (d) => d.contact ?? '—' },
              { header: 'Status', render: (d) => statusCell(d.resigned_on) },
              ...(isAdmin ? [{
                header: 'Actions',
                render: (d: Doctor) => (
                  <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                    <Button size="sm" onClick={() => setEditing({ kind: 'doctor', doctor: d })}>Edit</Button>
                    {d.resigned_on === null && (
                      <Button size="sm" onClick={() => setEditing({ kind: 'wards', doctor: d })}>Wards</Button>
                    )}
                    <Button size="sm" variant={d.resigned_on === null ? 'danger' : 'secondary'}
                      onClick={() => setResign({ kind: 'doctor', id: d.doctor_id, name: d.doctor_name, resign: d.resigned_on === null })}>
                      {d.resigned_on === null ? 'Mark resigned' : 'Reinstate'}
                    </Button>
                  </span>
                ),
              }] : []),
            ]}
          />
        </Panel>

        <Panel title="Nurses"
          actions={isAdmin && <Button variant="primary" size="sm" onClick={() => setEditing({ kind: 'nurse' })}>Add nurse</Button>}>
          {editing?.kind === 'nurse' && (
            <StaffForm kind="nurse" nurse={editing.nurse} wards={wards.data ?? []} onCancel={() => setEditing(null)}
              onSaved={(n) => done(editing.nurse ? `Saved ${n.nurse_name}.` : `Added ${n.nurse_name} (nurse ${n.nurse_id}).`)} />
          )}
          <SearchableTable<Nurse>
            rows={nurses.data}
            loading={nurses.loading}
            error={nurses.error}
            rowKey={(n) => n.nurse_id}
            searchFields={['nurse_name', 'ward_id']}
            searchLabel="Search name or ward"
            filter={shows(showNurses)}
            filters={showSelect('show-nurses', showNurses, setShowNurses)}
            emptyText="No nurses."
            columns={[
              { header: 'ID', render: (n) => n.nurse_id },
              { header: 'Name', render: (n) => n.nurse_name },
              { header: 'Ward', render: (n) => n.ward_id ?? 'Unassigned' },
              { header: 'Contact', render: (n) => n.contact ?? '—' },
              { header: 'Status', render: (n) => statusCell(n.resigned_on) },
              ...(isAdmin ? [{
                header: 'Actions',
                render: (n: Nurse) => (
                  <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                    <Button size="sm" onClick={() => setEditing({ kind: 'nurse', nurse: n })}>Edit</Button>
                    <Button size="sm" variant={n.resigned_on === null ? 'danger' : 'secondary'}
                      onClick={() => setResign({ kind: 'nurse', id: n.nurse_id, name: n.nurse_name, resign: n.resigned_on === null })}>
                      {n.resigned_on === null ? 'Mark resigned' : 'Reinstate'}
                    </Button>
                  </span>
                ),
              }] : []),
            ]}
          />
        </Panel>
      </Stack>

      <ConfirmDialog
        open={resign !== null}
        title={resign?.resign ? `Mark ${resign.name} as resigned?` : `Reinstate ${resign?.name ?? ''}?`}
        confirmLabel={resign?.resign ? 'Mark resigned' : 'Reinstate'}
        tone={resign?.resign ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={confirmResign}
        onCancel={() => setResign(null)}
      >
        {resign?.resign
          ? <p>They stay on record with today as their last day. They are taken off their wards and can't be given new appointments, operations, prescriptions or patients.</p>
          : <p>They can be given new work again. Their old ward assignments are not restored.</p>}
      </ConfirmDialog>
    </>
  );
}
