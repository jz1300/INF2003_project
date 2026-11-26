// Flows 2, 4 · operation scheduling (HTA 2.5): schedule procedures with room, start, end and cost,
// move them, update their status, and see the operating schedule by room or by surgeon.
import { useState } from 'react';
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession } from '../auth/session';
import { useApi } from '../hooks/useApi';
import { OPERATION_STATUSES, type OperationFilters, type OperationRow, type OperationStatus } from '../types';
import { formatDateTime, formatMoney, todayIsoDate } from '../lib/format';
import { paths } from '../routes';
import Button from '../components/common/Button';
import ConfirmDialog from '../components/common/ConfirmDialog';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';
import OperationForm from '../components/operations/OperationForm';
import styles from '../components/operations/Operations.module.css';

const hhmm = (t: string) => t.slice(11, 16);
const NEXT: Partial<Record<OperationStatus, { status: OperationStatus; label: string }[]>> = {
  Scheduled: [{ status: 'In Progress', label: 'Start' }, { status: 'Cancelled', label: 'Cancel' }],
  'In Progress': [{ status: 'Completed', label: 'Complete' }, { status: 'Cancelled', label: 'Cancel' }],
};

function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const listColumns: Column<OperationRow>[] = [
  { header: 'Start', render: (o) => formatDateTime(o.scheduled_start) },
  { header: 'End', render: (o) => hhmm(o.scheduled_end) },
  { header: 'Procedure', render: (o) => o.procedure_name },
  { header: 'Patient', render: (o) => <Link to={paths.patientRecord(o.nric)}>{o.full_name}</Link> },
  { header: 'Surgeon', render: (o) => o.doctor_name },
  { header: 'Room', render: (o) => o.operating_room ?? '—' },
  { header: 'Cost', align: 'right', render: (o) => (o.cost === null ? '—' : formatMoney(o.cost)) },
  { header: 'Status', render: (o) => <StatusBadge status={o.operation_status} /> },
];

export default function OperationsPage() {
  const user = getSession()?.user;
  const canWrite = user?.role === 'admin' || user?.role === 'doctor';   // auth.js POLICY.WRITE.operations
  const ownDoctor = user?.role === 'doctor' ? user.doctor_id ?? undefined : undefined;
  const doctors = useApi(() => hospitalApi.listDoctors(), []);
  const catalogue = useApi(() => hospitalApi.listProcedures(), []);

  const [date, setDate] = useState(todayIsoDate());
  const [days, setDays] = useState(1);
  const [view, setView] = useState<'room' | 'surgeon'>('room');
  const [version, setVersion] = useState(0);
  const schedule = useApi(() => hospitalApi.getOperatingSchedule(date, days), [date, days, version]);

  const [filters, setFilters] = useState<OperationFilters>({ status: '', doctor_id: '', room: '', from: '', to: '' });
  const list = useApi(() => hospitalApi.listOperations(filters), [JSON.stringify(filters), version]);
  const setFilter = <K extends keyof OperationFilters>(k: K, v: OperationFilters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const [editing, setEditing] = useState<{ op?: OperationRow } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<{ op: OperationRow; status: OperationStatus } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function refresh(msg: string) {
    setMessage(msg);
    setEditing(null);
    setVersion((v) => v + 1);
  }

  async function confirmStatus() {
    if (!pending) return;
    setBusy(true);
    setActionError(null);
    try {
      await hospitalApi.setOperationStatus(pending.op.operation_id, pending.status);
      refresh(`Operation ${pending.op.operation_id} (${pending.op.procedure_name}) is now ${pending.status}.`
        + (pending.status === 'Completed' ? ' It will be offered at checkout.' : ''));
      setPending(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function OpCard({ op, lane }: { op: OperationRow; lane: 'room' | 'surgeon' }) {
    const sameDay = op.scheduled_start.slice(0, 10) === op.scheduled_end.slice(0, 10);
    return (
      <li className={styles.op}>
        <span className={styles.opTime}>
          {days > 1 && `${op.scheduled_start.slice(5, 10)} · `}{hhmm(op.scheduled_start)}–{sameDay ? '' : `${op.scheduled_end.slice(5, 10)} `}{hhmm(op.scheduled_end)}
          {' '}<StatusBadge status={op.operation_status} />
        </span>
        <span><strong>{op.procedure_name}</strong> · <Link to={paths.patientRecord(op.nric)}>{op.full_name}</Link></span>
        <span className={styles.opMeta}>{lane === 'room' ? op.doctor_name : op.operating_room ?? 'No room'}{op.cost !== null && ` · ${formatMoney(op.cost)}`}</span>
        {canWrite && NEXT[op.operation_status] && (
          <span className={styles.opActions}>
            {NEXT[op.operation_status]!.map((n) => (
              <Button key={n.status} size="sm" variant={n.status === 'Cancelled' ? 'ghost' : 'secondary'}
                onClick={() => { setActionError(null); setPending({ op, status: n.status }); }}>{n.label}</Button>
            ))}
            {op.operation_status === 'Scheduled' && (
              <Button size="sm" variant="ghost" onClick={() => { setMessage(null); setEditing({ op }); window.scrollTo({ top: 0 }); }}>Move</Button>
            )}
          </span>
        )}
      </li>
    );
  }

  const lanes = schedule.data
    ? view === 'room'
      ? schedule.data.by_room.map((r) => ({ key: r.room ?? 'none', title: r.room ?? 'No room', sub: '', ops: r.operations }))
      : schedule.data.by_surgeon.map((s) => ({ key: String(s.doctor_id), title: s.doctor_name, sub: s.department ?? '', ops: s.operations }))
    : [];

  return (
    <>
      <PageHeader
        title="Operations"
        subtitle="Schedule procedures without clashes, track their status and see the operating schedule"
        actions={canWrite && !editing && (
          <Button variant="primary" onClick={() => { setMessage(null); setEditing({}); }}>Schedule operation</Button>
        )}
      />
      <ConfirmDialog
        open={pending !== null}
        title={pending ? `${NEXT[pending.op.operation_status]?.find((n) => n.status === pending.status)?.label} this operation?` : ''}
        confirmLabel={pending ? `Mark ${pending.status}` : ''}
        tone={pending?.status === 'Cancelled' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={confirmStatus}
        onCancel={() => { setPending(null); setActionError(null); }}
      >
        {pending && (
          <p>{pending.op.procedure_name} for {pending.op.full_name}, {pending.op.operating_room ?? 'no room'},
            {' '}{formatDateTime(pending.op.scheduled_start)}–{hhmm(pending.op.scheduled_end)}.
            {pending.status === 'Cancelled' && ' The room and surgeon become free again.'}</p>
        )}
        {actionError && <StatusMessage error={actionError} />}
      </ConfirmDialog>
      <Stack>
        <Notice message={message} />
        {editing && doctors.data && catalogue.data && (
          <Panel>
            <OperationForm
              key={editing.op?.operation_id ?? 'new'}
              doctors={doctors.data}
              catalogue={catalogue.data}
              operation={editing.op}
              initialDoctorId={ownDoctor}
              onDone={refresh}
              onCancel={() => setEditing(null)}
            />
          </Panel>
        )}

        <Panel
          title="Operating schedule"
          subtitle={schedule.data ? `${schedule.data.total} operation${schedule.data.total === 1 ? '' : 's'} (cancelled ones hidden)` : undefined}
          actions={
            <Toolbar>
              <Field label="From">
                <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              </Field>
              <Field label="Period">
                <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                  <option value={1}>1 day</option>
                  <option value={7}>7 days</option>
                </select>
              </Field>
              <Field label="View">
                <select value={view} onChange={(e) => setView(e.target.value as 'room' | 'surgeon')}>
                  <option value="room">By room</option>
                  <option value="surgeon">By surgeon</option>
                </select>
              </Field>
              <Button size="sm" aria-label="Earlier" onClick={() => setDate((d) => shiftDay(d, -days))}>‹</Button>
              <Button size="sm" aria-label="Later" onClick={() => setDate((d) => shiftDay(d, days))}>›</Button>
            </Toolbar>
          }
        >
          <StatusMessage loading={schedule.loading} error={schedule.error} />
          {schedule.data && (lanes.length === 0
            ? <p className={styles.empty}>No operations in this period.</p>
            : (
              <div className={styles.board}>
                {lanes.map((lane) => (
                  <section key={lane.key} className={styles.lane} aria-label={lane.title}>
                    <h3 className={styles.laneHead}>{lane.title} <span>{lane.sub || `${lane.ops.length} booked`}</span></h3>
                    {lane.ops.length === 0
                      ? <p className={styles.empty}>Free</p>
                      : <ul className={styles.ops}>{lane.ops.map((op) => <OpCard key={op.operation_id} op={op} lane={view} />)}</ul>}
                  </section>
                ))}
              </div>
            ))}
        </Panel>

        <Panel title="All operations">
          <Toolbar>
            <Field label="Status">
              <select value={filters.status} onChange={(e) => setFilter('status', e.target.value as OperationFilters['status'])}>
                <option value="">Any</option>
                {OPERATION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Surgeon">
              <select value={filters.doctor_id} onChange={(e) => setFilter('doctor_id', e.target.value ? Number(e.target.value) : '')}>
                <option value="">Any</option>
                {(doctors.data ?? []).map((d) => <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}
              </select>
            </Field>
            <Field label="Room">
              <select value={filters.room} onChange={(e) => setFilter('room', e.target.value)}>
                <option value="">Any</option>
                {(catalogue.data?.rooms ?? []).map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="From">
              <input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
            </Field>
            <Field label="To">
              <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter('to', e.target.value)} />
            </Field>
          </Toolbar>
          <StatusMessage loading={list.loading} error={list.error ?? doctors.error}
            isEmpty={list.data?.length === 0} emptyText="No operations match these filters." />
          {list.data && list.data.length > 0 && (
            <>
              <p>{list.data.length} operation{list.data.length === 1 ? '' : 's'}</p>
              <DataTable rows={list.data} columns={listColumns} rowKey={(o) => o.operation_id} />
            </>
          )}
        </Panel>
      </Stack>
    </>
  );
}
