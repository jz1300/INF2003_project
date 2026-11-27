// Flows 2–3 · appointments (HTA 2.3): search and filter, book into a doctor's free slot,
// reschedule, cancel, record the outcome, and see one doctor's day.
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession } from '../auth/session';
import { useApi } from '../hooks/useApi';
import {
  APPOINTMENT_STATUSES, APPOINTMENT_TYPES, URGENCIES,
  type AppointmentFilters, type AppointmentRow,
} from '../types';
import { formatDateTime, todayIsoDate } from '../lib/format';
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
import BookingForm, { nextClinicDay } from '../components/appointments/BookingForm';
import DoctorDayView from '../components/appointments/DoctorDayView';
import styles from '../components/appointments/Appointments.module.css';

const WRITERS = ['admin', 'doctor', 'staff'];   // auth.js POLICY.WRITE.appointments

function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Pending = { kind: 'cancel' | 'Completed' | 'No-show'; appt: AppointmentRow } | null;

export default function AppointmentsPage() {
  const [params] = useSearchParams();
  const user = getSession()?.user;
  const canWrite = WRITERS.includes(user?.role ?? '');
  const ownDoctor: number | '' = user?.role === 'doctor' ? user.doctor_id ?? '' : '';
  const start: AppointmentFilters = {
    q: '', status: 'Scheduled', doctor_id: ownDoctor, from: todayIsoDate(), to: '', type: '', urgency: '',
  };
  const [draft, setDraft] = useState<AppointmentFilters>(start);
  const [filters, setFilters] = useState<AppointmentFilters>(start);
  const appointments = useApi(() => hospitalApi.listAppointments(filters), [JSON.stringify(filters)]);
  const doctors = useApi(() => hospitalApi.listDoctors(), []);

  const [booking, setBooking] = useState<{ appt?: AppointmentRow } | null>(params.get('nric') && canWrite ? {} : null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [dayDoctor, setDayDoctor] = useState<number | ''>(ownDoctor);
  const [day, setDay] = useState(() => nextClinicDay(new Date(Date.now() - 864e5)));   // today, or Monday at weekends
  const [dayVersion, setDayVersion] = useState(0);

  const set = <K extends keyof AppointmentFilters>(key: K, value: AppointmentFilters[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  function refresh(msg: string) {
    setMessage(msg);
    setBooking(null);
    appointments.reload();
    setDayVersion((v) => v + 1);
  }

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    setActionError(null);
    try {
      const { appt } = pending;
      if (pending.kind === 'cancel') await hospitalApi.cancelAppointment(appt.appointment_id);
      else await hospitalApi.setAppointmentOutcome(appt.appointment_id, pending.kind);
      refresh(pending.kind === 'cancel'
        ? `Cancelled appointment ${appt.appointment_id}. The slot is free again.`
        : `Appointment ${appt.appointment_id} marked ${pending.kind}.`);
      setPending(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const now = Date.now();
  const columns: Column<AppointmentRow>[] = [
    { header: 'When', render: (a) => formatDateTime(a.scheduled_time) },
    { header: 'Patient', render: (a) => <Link to={paths.patientRecord(a.nric)}>{a.full_name}</Link> },
    { header: 'Doctor', render: (a) => `${a.doctor_name}${a.department ? ` (${a.department})` : ''}` },
    { header: 'Type', render: (a) => a.appointment_type },
    { header: 'Urgency', render: (a) => <StatusBadge status={a.urgency} /> },
    { header: 'Status', render: (a) => <StatusBadge status={a.appointment_status} /> },
  ];
  if (canWrite) {
    columns.push({
      header: 'Actions',
      align: 'right',
      render: (a) => {
        if (a.appointment_status !== 'Scheduled') return '—';
        const started = new Date(a.scheduled_time).getTime() <= now;
        return (
          <span className={styles.rowActions}>
            {started ? (
              <>
                <Button size="sm" onClick={() => setPending({ kind: 'Completed', appt: a })}>Completed</Button>
                <Button size="sm" onClick={() => setPending({ kind: 'No-show', appt: a })}>No-show</Button>
              </>
            ) : (
              <Button size="sm" onClick={() => { setMessage(null); setBooking({ appt: a }); window.scrollTo({ top: 0 }); }}>
                Reschedule
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setPending({ kind: 'cancel', appt: a })}>Cancel</Button>
          </span>
        );
      },
    });
  }

  function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFilters({ ...draft, q: draft.q?.trim() });
  }

  function showAll() {
    const all: AppointmentFilters = { q: '', status: '', doctor_id: '', from: '', to: '', type: '', urgency: '' };
    setDraft(all);
    setFilters(all);
  }

  return (
    <>
      <PageHeader
        title="Appointments"
        subtitle="Book into a doctor's free slots, reschedule, cancel and see a doctor's day"
        actions={canWrite && !booking && (
          <Button variant="primary" onClick={() => { setMessage(null); setBooking({}); }}>Book appointment</Button>
        )}
      />
      <ConfirmDialog
        open={pending !== null}
        title={pending?.kind === 'cancel' ? 'Cancel this appointment?' : `Mark as ${pending?.kind}?`}
        confirmLabel={pending?.kind === 'cancel' ? 'Cancel appointment' : `Mark ${pending?.kind}`}
        tone={pending?.kind === 'cancel' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={confirmPending}
        onCancel={() => { setPending(null); setActionError(null); }}
      >
        {pending && (
          <p>{pending.appt.full_name} with {pending.appt.doctor_name}, {formatDateTime(pending.appt.scheduled_time)}.
            {pending.kind === 'cancel' && ' The record is kept as Cancelled and the slot becomes free.'}</p>
        )}
        {actionError && <StatusMessage error={actionError} />}
      </ConfirmDialog>
      <Stack>
        <Notice message={message} />
        {booking && doctors.data && (
          <Panel>
            <BookingForm
              key={booking.appt?.appointment_id ?? 'new'}
              doctors={doctors.data}
              appointment={booking.appt}
              initialNric={params.get('nric') ?? ''}
              initialDoctorId={ownDoctor === '' ? undefined : ownDoctor}
              onDone={refresh}
              onCancel={() => setBooking(null)}
            />
          </Panel>
        )}

        <Panel title="Find appointments">
          <form onSubmit={handleSearch} role="search">
            <Toolbar>
              <Field label="Patient name or NRIC">
                <input type="search" maxLength={100} value={draft.q} onChange={(e) => set('q', e.target.value)} />
              </Field>
              <Field label="Doctor">
                <select value={draft.doctor_id} onChange={(e) => set('doctor_id', e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Any</option>
                  {(doctors.data ?? []).map((d) => <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select value={draft.status} onChange={(e) => set('status', e.target.value as AppointmentFilters['status'])}>
                  <option value="">Any</option>
                  {APPOINTMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field label="From">
                <input type="date" value={draft.from} onChange={(e) => set('from', e.target.value)} />
              </Field>
              <Field label="To">
                <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set('to', e.target.value)} />
              </Field>
              <Field label="Type">
                <select value={draft.type} onChange={(e) => set('type', e.target.value as AppointmentFilters['type'])}>
                  <option value="">Any</option>
                  {APPOINTMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Urgency">
                <select value={draft.urgency} onChange={(e) => set('urgency', e.target.value as AppointmentFilters['urgency'])}>
                  <option value="">Any</option>
                  {URGENCIES.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
              <Button type="submit">Search</Button>
              <Button onClick={showAll}>Show all</Button>
            </Toolbar>
          </form>
          <StatusMessage
            loading={appointments.loading}
            error={appointments.error ?? doctors.error}
            isEmpty={appointments.data?.length === 0}
            emptyText="No appointments match these filters."
          />
          {appointments.data && appointments.data.length > 0 && (
            <>
              <p className={styles.summary}>{appointments.data.length} appointment{appointments.data.length === 1 ? '' : 's'}</p>
              <DataTable rows={appointments.data} columns={columns} rowKey={(a) => a.appointment_id} />
            </>
          )}
        </Panel>

        <Panel
          title="Doctor's day"
          subtitle="Every 30-minute slot from 09:00 to 17:00, with appointments and operations"
          actions={
            <Toolbar>
              <Field label="Doctor">
                <select value={dayDoctor} onChange={(e) => setDayDoctor(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Choose a doctor</option>
                  {(doctors.data ?? []).map((d) => <option key={d.doctor_id} value={d.doctor_id}>{d.doctor_name}</option>)}
                </select>
              </Field>
              <Field label="Date">
                <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
              </Field>
              <Button size="sm" aria-label="Previous day" onClick={() => setDay((d) => shiftDay(d, -1))}>‹</Button>
              <Button size="sm" aria-label="Next day" onClick={() => setDay((d) => shiftDay(d, 1))}>›</Button>
            </Toolbar>
          }
        >
          {dayDoctor === ''
            ? <p className={styles.summary}>Choose a doctor to see their day.</p>
            : <DoctorDayView key={`${dayDoctor}-${day}-${dayVersion}`} doctorId={dayDoctor} date={day} />}
        </Panel>
      </Stack>
    </>
  );
}
