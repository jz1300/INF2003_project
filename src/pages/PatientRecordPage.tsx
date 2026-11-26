// Flows 2–4 · one patient's record, admissions, clinical notes; doctors update conditions here
// HTA 2.1: full history (appointments, operations, prescriptions, bills) and archive / restore.
import { useState } from 'react';
import { useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession } from '../auth/session';
import { useApi } from '../hooks/useApi';
import type { Admission, AssignedNurse, ClinicalNote, PatientOverview, TelemetryReading, VitalKey } from '../types';
import { isOutOfRange, VITAL_LABELS } from '../lib/vitals';
import Field from '../components/common/Field';
import Toolbar from '../components/common/Toolbar';
import NoteForm from '../components/notes/NoteForm';
import { formatDateTime, formatMoney } from '../lib/format';
import { paths } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
import ConfirmDialog from '../components/common/ConfirmDialog';
import DataTable, { type Column } from '../components/common/DataTable';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';
import PatientForm from '../components/patients/PatientForm';
import PatientSummary from '../components/patients/PatientSummary';
import styles from './PatientRecordPage.module.css';

const admissionColumns: Column<Admission>[] = [
  { header: 'Admission', render: (a) => a.admission_id },
  { header: 'Bed', render: (a) => a.bed_id ?? '—' },
  { header: 'In', render: (a) => formatDateTime(a.datetime_in) },
  { header: 'Out', render: (a) => formatDateTime(a.datetime_out) },
  { header: 'Status', render: (a) => <StatusBadge status={a.admission_status} /> },
  {
    header: 'Billing',
    align: 'right',
    render: (a) => (a.admission_status === 'Admitted' || a.admission_status === 'Discharged'
      ? <LinkButton size="sm" variant="ghost" to={paths.checkout(a.admission_id)}>
          {a.admission_status === 'Discharged' ? 'Checkout' : 'Interim bill'}
        </LinkButton>
      : '-'),
  },
];

type Row<K extends keyof PatientOverview> = PatientOverview[K] extends (infer T)[] ? T : never;
const money = (n: number | null) => (n === null ? '—' : formatMoney(n));

const appointmentColumns: Column<Row<'appointments'>>[] = [
  { header: 'When', render: (a) => formatDateTime(a.scheduled_time) },
  { header: 'Doctor', render: (a) => `${a.doctor_name ?? `#${a.doctor_id}`}${a.department ? ` · ${a.department}` : ''}` },
  { header: 'Type', render: (a) => a.appointment_type },
  { header: 'Urgency', render: (a) => <StatusBadge status={a.urgency} /> },
  { header: 'Status', render: (a) => <StatusBadge status={a.appointment_status} /> },
];

const operationColumns: Column<Row<'operations'>>[] = [
  { header: 'Procedure', render: (o) => o.procedure_name },
  { header: 'Surgeon', render: (o) => o.doctor_name ?? `#${o.doctor_id}` },
  { header: 'Room', render: (o) => o.operating_room ?? '—' },
  { header: 'Start', render: (o) => formatDateTime(o.scheduled_start) },
  { header: 'End', render: (o) => formatDateTime(o.scheduled_end) },
  { header: 'Cost', align: 'right', render: (o) => money(o.cost) },
  { header: 'Status', render: (o) => <StatusBadge status={o.operation_status} /> },
];

const prescriptionColumns: Column<Row<'prescriptions'>>[] = [
  { header: 'Rx', render: (p) => p.prescription_id },
  { header: 'Medication', render: (p) => p.medication },
  { header: 'Doctor', render: (p) => p.doctor_name ?? `#${p.doctor_id}` },
  { header: 'Cost', align: 'right', render: (p) => money(p.cost) },
  { header: 'Billed', render: (p) => (p.invoice_id ? `Invoice #${p.invoice_id}` : 'Not yet') },
];

const billColumns: Column<Row<'bills'>>[] = [
  { header: 'Invoice', render: (b) => <LinkButton size="sm" variant="ghost" to={paths.invoice(b.invoice_id)}>#{b.invoice_id}</LinkButton> },
  { header: 'Visit', render: (b) => b.admission_id ?? '—' },
  { header: 'Ward', align: 'right', render: (b) => money(b.ward_charges) },
  { header: 'Procedures', align: 'right', render: (b) => money(b.procedure_charges) },
  { header: 'Pharmacy', align: 'right', render: (b) => money(b.pharmacy_charges) },
  { header: 'Total', align: 'right', render: (b) => <strong>{money(b.total_amount)}</strong> },
  { header: 'Paid', align: 'right', render: (b) => money(b.amount_paid) },
  { header: 'Balance', align: 'right', render: (b) => money(b.balance) },
  { header: 'Payment', render: (b) => <StatusBadge status={b.payment_status} /> },
];

const HISTORY_TABS = [
  { key: 'appointments', label: 'Appointments' },
  { key: 'operations', label: 'Operations' },
  { key: 'prescriptions', label: 'Prescriptions' },
  { key: 'bills', label: 'Bills' },
] as const;
type HistoryTab = (typeof HISTORY_TABS)[number]['key'];

function HistoryTable({ overview, tab }: { overview: PatientOverview; tab: HistoryTab }) {
  const empty = <StatusMessage isEmpty emptyText={`No ${tab} on record.`} />;
  switch (tab) {
    case 'appointments':
      return overview.appointments.length
        ? <DataTable rows={overview.appointments} columns={appointmentColumns} rowKey={(a) => a.appointment_id} /> : empty;
    case 'operations':
      return overview.operations.length
        ? <DataTable rows={overview.operations} columns={operationColumns} rowKey={(o) => o.operation_id} /> : empty;
    case 'prescriptions':
      return overview.prescriptions.length
        ? <DataTable rows={overview.prescriptions} columns={prescriptionColumns} rowKey={(p) => p.prescription_id} /> : empty;
    case 'bills':
      return overview.bills.length
        ? <DataTable rows={overview.bills} columns={billColumns} rowKey={(b) => b.invoice_id} /> : empty;
  }
}

const nurseColumns: Column<AssignedNurse>[] = [
  { header: 'Nurse', render: (n) => n.nurse_name },
  { header: 'Ward', render: (n) => n.ward_id ?? 'Unassigned' },
  { header: 'Contact', render: (n) => n.contact ?? '—' },
];

function NoteItem({ note }: { note: ClinicalNote }) {
  return (
    <li className={styles.note}>
      <div className={styles.noteHead}>
        <span className={styles.noteType}>{note.note_type}</span>
        {note.note_type === 'triage' && <StatusBadge status={note.content.urgency} />}
        <span>by {note.author_role} {note.author_id} · {formatDateTime(note.created_at)}</span>
      </div>
      {note.note_type === 'triage' ? (
        <dl className={styles.noteBody}>
          <dt>Reported</dt><dd>{note.content.reported_condition}</dd>
          <dt>Assessed</dt><dd>{note.content.assessed_condition}</dd>
        </dl>
      ) : typeof note.content.text === 'string' ? (
        // written on the note screen: { category, text }
        <dl className={styles.noteBody}>
          <dt>{String(note.content.category ?? 'Note')}</dt><dd className={styles.noteText}>{note.content.text}</dd>
        </dl>
      ) : (
        <pre className={styles.json}>{JSON.stringify(note.content, null, 2)}</pre>
      )}
    </li>
  );
}

/** The newest vitals reading, with out-of-range values marked (HTA 1.7 patient overview). */
function LatestVitals({ reading }: { reading: TelemetryReading }) {
  const keys = Object.keys(VITAL_LABELS) as VitalKey[];
  return (
    <dl className={styles.vitals}>
      {keys.map((k) => (
        <div key={k} className={isOutOfRange(k, reading[k]) ? `${styles.vital} ${styles.vitalBad}` : styles.vital}>
          <dt>{VITAL_LABELS[k]}</dt><dd>{reading[k]}</dd>
        </div>
      ))}
      <div className={styles.vital}><dt>Taken</dt><dd>{formatDateTime(reading.timestamp)}</dd></div>
    </dl>
  );
}

export default function PatientRecordPage() {
  const { nric = '' } = useParams<{ nric: string }>();
  const patient = useApi(() => hospitalApi.getPatient(nric), [nric]);
  const admissions = useApi(() => hospitalApi.listPatientAdmissions(nric), [nric]);
  const role = getSession()?.user.role;
  const clinical = role === 'admin' || role === 'doctor' || role === 'nurse';   // may read notes and vitals
  const canWriteNote = role === 'doctor' || role === 'nurse';                     // notes are written as oneself
  const [noteDraft, setNoteDraft] = useState('');
  const [noteQuery, setNoteQuery] = useState('');
  const [writingNote, setWritingNote] = useState(false);
  const notes = useApi(
    () => (clinical ? hospitalApi.listNotes(nric, noteQuery || undefined) : Promise.resolve([])),
    [nric, noteQuery, clinical],
  );
  const nurses = useApi(() => hospitalApi.listPatientNurses(nric), [nric]);
  const overview = useApi(() => hospitalApi.getPatientOverview(nric), [nric]);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [tab, setTab] = useState<HistoryTab>('appointments');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const isAdmin = role === 'admin';

  async function toggleArchive(archived: boolean) {
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      if (archived) await hospitalApi.restorePatient(nric);
      else await hospitalApi.archivePatient(nric);
      setArchiveOpen(false);
      setSaved(archived ? 'Patient record restored.' : 'Patient record archived. Their history is kept.');
      patient.reload();
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : String(err));
    } finally {
      setArchiveBusy(false);
    }
  }

  if (patient.loading || patient.error || !patient.data) {
    return (
      <>
        <PageHeader title={`Patient ${nric}`} />
        <StatusMessage loading={patient.loading} error={patient.error} />
      </>
    );
  }
  const p = patient.data;
  const archived = p.archived_at !== null;
  const isAdmitted = (admissions.data ?? []).some((a) => a.admission_status === 'Admitted');
  const waitingVisit = admissions.data?.find((a) => a.admission_status === 'Pending' && a.assessed_at);
  const assessments = admissions.data?.filter((a) => a.assessed_at && a.assessed_condition !== null) ?? [];
  const currentStay = admissions.data?.find((a) => a.admission_status === 'Admitted');
  const latestVitals = overview.data?.vitals.at(-1);

  return (
    <>
      <PageHeader
        title={p.full_name}
        subtitle={`NRIC ${p.nric}${archived ? ' · archived record' : ''}`}
        actions={
          <>
            {isAdmin && (archived
              ? <Button onClick={() => toggleArchive(true)} disabled={archiveBusy}>Restore record</Button>
              : <Button variant="danger" onClick={() => { setArchiveError(null); setArchiveOpen(true); }}>Archive</Button>)}
            {!archived && <LinkButton to={paths.bookAppointmentFor(p.nric)}>Book appointment</LinkButton>}
            {!archived && <LinkButton to={paths.triageForPatient(p.nric)}>Triage</LinkButton>}
            {isAdmitted && clinical && <LinkButton variant="primary" to={paths.vitalsForPatient(p.nric)}>View vitals</LinkButton>}
            {waitingVisit && (
              <LinkButton variant="primary" to={paths.bedsForPatient(p.nric, waitingVisit.admission_id)}>
                Choose a bed
              </LinkButton>
            )}
          </>
        }
      />
      <ConfirmDialog
        open={archiveOpen}
        title={`Archive ${p.full_name}?`}
        confirmLabel="Archive"
        tone="danger"
        busy={archiveBusy}
        onConfirm={() => toggleArchive(false)}
        onCancel={() => setArchiveOpen(false)}
      >
        <p>The record is hidden from the patient list and can't get new visits, appointments, operations
          or prescriptions. Nothing is deleted: visits, bills and notes stay, and an admin can restore it.</p>
        {archiveError && <StatusMessage error={archiveError} />}
      </ConfirmDialog>
      <Stack>
        {archiveError && !archiveOpen && <StatusMessage error={archiveError} />}
        <Notice message={saved} />
        <Panel
          title="Patient details"
          actions={!editing && (
            <Button size="sm" onClick={() => { setSaved(null); setEditing(true); }}>Edit / update conditions</Button>
          )}
        >
          {editing ? (
            <PatientForm
              patient={p}
              onSaved={() => { setEditing(false); setSaved('Patient updated.'); patient.reload(); }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <PatientSummary patient={p} admissions={admissions.data} />
          )}
        </Panel>

        {clinical && latestVitals && (
          <Panel title="Latest vitals" subtitle="Newest reading from MongoDB telemetry; values out of range are marked"
            actions={<LinkButton size="sm" variant="ghost" to={paths.vitalsForPatient(p.nric)}>Chart</LinkButton>}>
            <LatestVitals reading={latestVitals} />
          </Panel>
        )}

        <Panel title="Visit history">
          <StatusMessage loading={admissions.loading} error={admissions.error}
            isEmpty={admissions.data?.length === 0} emptyText="No visits." />
          {admissions.data && admissions.data.length > 0 && (
            <DataTable rows={admissions.data} columns={admissionColumns} rowKey={(a) => a.admission_id} />
          )}
        </Panel>

        <Panel
          title="Full history"
          subtitle="Appointments, operations, prescriptions and bills"
          actions={
            <span role="tablist" aria-label="History">
              {HISTORY_TABS.map((t) => (
                <Button key={t.key} size="sm" role="tab" aria-selected={tab === t.key}
                  variant={tab === t.key ? 'primary' : 'ghost'} onClick={() => setTab(t.key)}>
                  {t.label}{overview.data ? ` (${overview.data[t.key].length})` : ''}
                </Button>
              ))}
            </span>
          }
        >
          <StatusMessage loading={overview.loading} error={overview.error} />
          {overview.data && <HistoryTable overview={overview.data} tab={tab} />}
        </Panel>

        {assessments.length > 0 && (
          <Panel title="Triage assessments">
            <ul className={styles.notes}>
              {assessments.map((visit) => (
                <li className={styles.note} key={visit.admission_id}>
                  <div className={styles.noteHead}>
                    <strong>Visit #{visit.admission_id}</strong>
                    <StatusBadge status={visit.urgency} />
                    <span>{visit.nurse_name} · {formatDateTime(visit.assessed_at)}</span>
                  </div>
                  <dl className={styles.noteBody}>
                    <dt>Reported</dt><dd>{visit.reported_condition}</dd>
                    <dt>Assessed</dt><dd>{visit.assessed_condition}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel title="Assigned nurses">
          <StatusMessage loading={nurses.loading} error={nurses.error}
            isEmpty={nurses.data?.length === 0} emptyText="No nurses assigned." />
          {nurses.data && nurses.data.length > 0 && (
            <DataTable rows={nurses.data} columns={nurseColumns} rowKey={(n) => n.nurse_id} />
          )}
        </Panel>

        {clinical && (
          <Panel
            title="Clinical notes"
            subtitle="Stored in MongoDB"
            actions={canWriteNote && !writingNote && !archived && (
              <Button size="sm" variant="primary" onClick={() => { setSaved(null); setWritingNote(true); }}>Write note</Button>
            )}
          >
            <Stack>
              {writingNote && (
                <NoteForm
                  nric={p.nric}
                  admissionId={currentStay?.admission_id}
                  onSaved={() => { setWritingNote(false); setSaved('Note saved.'); setNoteQuery(''); setNoteDraft(''); notes.reload(); }}
                  onCancel={() => setWritingNote(false)}
                />
              )}
              <form role="search" onSubmit={(e) => { e.preventDefault(); setNoteQuery(noteDraft.trim()); }}>
                <Toolbar>
                  <Field label="Search notes">
                    <input type="search" maxLength={200} value={noteDraft} placeholder="e.g. chest pain"
                      onChange={(e) => setNoteDraft(e.target.value)} />
                  </Field>
                  <Button type="submit">Search</Button>
                  {noteQuery && <Button onClick={() => { setNoteDraft(''); setNoteQuery(''); }}>Clear</Button>}
                </Toolbar>
              </form>
              <StatusMessage loading={notes.loading} error={notes.error} isEmpty={notes.data?.length === 0}
                emptyText={noteQuery ? `No notes mention "${noteQuery}".` : 'No clinical notes.'} />
              {notes.data && notes.data.length > 0 && (
                <ul className={styles.notes}>{notes.data.map((n) => <NoteItem key={n._id} note={n} />)}</ul>
              )}
            </Stack>
          </Panel>
        )}
      </Stack>
    </>
  );
}
