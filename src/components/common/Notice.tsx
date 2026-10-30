import type { ReactNode } from 'react';
import styles from './Alert.module.css';

interface NoticeProps {
  message: string | null;
  kind?: 'success' | 'error';
  /** Optional follow-up action shown after the message (e.g. a link). */
  children?: ReactNode;
}

/** Success / error banner after a form action (Flow 2's "toast"). */
export default function Notice({ message, kind = 'success', children }: NoticeProps) {
  if (!message) return null;
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`${styles.alert} ${styles[kind]}`}>
      <span className={styles.icon} aria-hidden="true">{kind === 'error' ? '!' : '✓'}</span>
      <span>{message} {children}</span>
    </div>
  );
}
