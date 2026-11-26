import type { ReactNode } from 'react';
import type { Admission, Patient } from '../../types';
import { formatDate, formatDateTime } from '../../lib/format';
import StatusBadge from '../common/StatusBadge';
import styles from './PatientSummary.module.css';

interface PatientSummaryProps {
  patient: Patient;
  /**
   * The patient's admissions, if loaded. patients has no status column, so the
   * current status is taken from the latest admission.
   */
  admissions?: Admission[] | null;
}

/** The API supplies visits newest first. Prefer the patient's open visit. */
export function currentAdmission(admissions: Admission[]): Admission | null {
  return admissions.find((a) => a.admission_status === 'Admitted')
    ?? admissions.find((a) => a.assessed_at && (a.admission_status === 'Triage' || a.admission_status === 'Pending'))
    ?? admissions[0]
    ?? null;
}

/** Read-only patient details as a definition list. */
export default function PatientSummary({ patient, admissions }: PatientSummaryProps) {
  const current = admissions ? currentAdmission(admissions) : null;
  const rows: { term: string; value: ReactNode; wide?: boolean }[] = [
    { term: 'NRIC', value: patient.nric },
    { term: 'Full name', value: patient.full_name },
    { term: 'Date of birth', value: formatDate(patient.dob) },
    { term: 'Gender', value: patient.gender ?? 'Not stated' },
    { term: 'Blood type', value: patient.blood_type ?? 'Unknown' },
  ];
  if (patient.archived_at) {
    rows.push({ term: 'Record', value: <>Archived {formatDateTime(patient.archived_at)}</> });
  }
  if (admissions !== undefined) {
    rows.push({
      term: 'Visit status',
      value: current
        ? <><StatusBadge status={current.admission_status} />
            {current.bed_id !== null && ` · bed ${current.bed_id}`}
            {(current.datetime_out ?? current.datetime_in ?? current.assessed_at)
              && ` · ${formatDateTime(current.datetime_out ?? current.datetime_in ?? current.assessed_at)}`}
          </>
        : <StatusBadge status={null} emptyLabel="No visits" />,
    });
  }
  rows.push({ term: 'Pre-existing conditions', value: patient.pre_existing_conditions || 'None recorded', wide: true });

  return (
    <dl className={styles.grid}>
      {rows.map((r) => (
        <div key={r.term} className={r.wide ? `${styles.item} ${styles.wide}` : styles.item}>
          <dt className={styles.term}>{r.term}</dt>
          <dd className={styles.value}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}
