import styles from './StatusBadge.module.css';

export type Tone = 'good' | 'info' | 'warn' | 'bad' | 'neutral';

/** Every value in the schema's status CHECK constraints (+ triage urgency), lowercased → tone. */
const TONES: Record<string, Tone> = {
  // beds.occupancy_status
  available: 'good', occupied: 'warn', maintenance: 'neutral',
  // admissions.admission_status
  admitted: 'info', discharged: 'neutral', pending: 'warn',
  // appointments.appointment_status / operations.operation_status
  scheduled: 'info', 'in progress': 'warn', completed: 'good', cancelled: 'neutral', 'no-show': 'bad',
  // invoices.payment_status
  unpaid: 'bad', partial: 'warn', paid: 'good',
  // triage urgency (MongoDB note)
  low: 'neutral', medium: 'info', high: 'warn', critical: 'bad',
};

interface StatusBadgeProps {
  status: string | null;
  /** Text shown when status is null. */
  emptyLabel?: string;
  /** Override the automatic tone. */
  tone?: Tone;
}

export default function StatusBadge({ status, emptyLabel = 'none', tone }: StatusBadgeProps) {
  const t = tone ?? (status ? TONES[status.toLowerCase()] ?? 'neutral' : 'neutral');
  const text = status ?? emptyLabel;
  return <span className={`${styles.badge} ${styles[t]}`}>{text.charAt(0).toUpperCase() + text.slice(1)}</span>;
}
