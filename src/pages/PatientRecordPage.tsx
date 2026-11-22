// Flows 2–4 · one patient's record, admissions, clinical notes; doctors update conditions here
import { useState } from 'react';
import { useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { Admission, AssignedNurse, ClinicalNote } from '../types';
import { formatDateTime } from '../lib/format';
import { paths } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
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
      ) : (
        <pre className={styles.json}>{JSON.stringify(note.content, null, 2)}</pre>
      )}
    </li>
  );
}

export default function PatientRecordPage() {
  const { nric = '' } = useParams<{ nric: string }>();
  const patient = useApi(() => hospitalApi.getPatient(nric), [nric]);
  const admissions = useApi(() => hospitalApi.listPatientAdmissions(nric), [nric]);
  const notes = useApi(() => hospitalApi.listNotes(nric), [nric]);
  const nurses = useApi(() => hospitalApi.listPatientNurses(nric), [nric]);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  if (patient.loading || patient.error || !patient.data) {
    return (
      <>
        <PageHeader title={`Patient ${nric}`} />
        <StatusMessage loading={patient.loading} error={patient.error} />
      </>
    );
  }
  const p = patient.data;
  const isAdmitted = (admissions.data ?? []).some((a) => a.admission_status === 'Admitted');
  const waitingVisit = admissions.data?.find((a) => a.admission_status === 'Pending' && a.assessed_at);
  const assessments = admissions.data?.filter((a) => a.assessed_at && a.assessed_condition !== null) ?? [];

  return (
    <>
      <PageHeader
        title={p.full_name}
        subtitle={`NRIC ${p.nric}`}
        actions={
          <>
            <LinkButton to={paths.triageForPatient(p.nric)}>Triage</LinkButton>
            {isAdmitted && <LinkButton variant="primary" to={paths.vitalsForPatient(p.nric)}>View vitals</LinkButton>}
            {waitingVisit && (
              <LinkButton variant="primary" to={paths.bedsForPatient(p.nric, waitingVisit.admission_id)}>
                Choose a bed
              </LinkButton>
            )}
          </>
        }
      />
      <Stack>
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

        <Panel title="Visit history">
          <StatusMessage loading={admissions.loading} error={admissions.error}
            isEmpty={admissions.data?.length === 0} emptyText="No visits." />
          {admissions.data && admissions.data.length > 0 && (
            <DataTable rows={admissions.data} columns={admissionColumns} rowKey={(a) => a.admission_id} />
          )}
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

        <Panel title="Clinical notes" subtitle="Stored in MongoDB">
          <StatusMessage loading={notes.loading} error={notes.error}
            isEmpty={notes.data?.length === 0} emptyText="No clinical notes." />
          {notes.data && notes.data.length > 0 && (
            <ul className={styles.notes}>{notes.data.map((n) => <NoteItem key={n._id} note={n} />)}</ul>
          )}
        </Panel>
      </Stack>
    </>
  );
}
