import type { ReactNode } from 'react';
import styles from './Form.module.css';

interface FieldProps {
  label: string;
  hint?: string;
  /** Span both columns of a form grid (e.g. textareas). */
  full?: boolean;
  children: ReactNode;
}

/** Label above its input. The <label> wraps the input, so clicking the text focuses it. */
export default function Field({ label, hint, full, children }: FieldProps) {
  return (
    <label className={full ? `${styles.field} ${styles.full}` : styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}
