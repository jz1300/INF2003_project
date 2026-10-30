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

/** The admission that describes the patient now: an 'Admitted' one first, then the newest. */
export function currentAdmission(admissions: Admission[]): Admission | null {
  const admitted = admissions.filter((a) => a.admission_status === 'Admitted');
  const pool = admitted.length > 0 ? admitted : admissions;
  return pool.reduce<Admission | null>(
    (latest, a) => (!latest || Date.parse(a.datetime_in) > Date.parse(latest.datetime_in) ? a : latest), null);
}

/** Read-only patient details as a definition list. */
export default function PatientSummary({ patient, admissions }: PatientSummaryProps) {
  const current = admissions ? currentAdmission(admissions) : null;
  const rows: { term: string; value: ReactNode; wide?: boolean }[] = [
    { term: 'NRIC', value: patient.nric },
    { term: 'Full name', value: patient.full_name },
    { term: 'Date of birth', value: formatDate(patient.dob) },
    { term: 'Blood type', value: patient.blood_type ?? 'Unknown' },
  ];
  if (admissions !== undefined) {
    rows.push({
      term: 'Current admission',
      value: current
        ? <><StatusBadge status={current.admission_status} /> {current.bed_id !== null && `bed ${current.bed_id} · `}since {formatDateTime(current.datetime_in)}</>
        : <StatusBadge status={null} emptyLabel="never admitted" />,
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
