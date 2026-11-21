import styles from './Alert.module.css';

interface StatusMessageProps {
  loading?: boolean;
  error?: string | null;
  /** Shown when not loading, no error, and `isEmpty` is true. */
  isEmpty?: boolean;
  emptyText?: string;
}

/** Loading / error / empty states for any data view. Renders nothing when there is data. */
export default function StatusMessage({ loading, error, isEmpty, emptyText = 'No records yet.' }: StatusMessageProps) {
  if (loading) return <p className={styles.loading} aria-busy="true">Loading…</p>;
  if (error) {
    return (
      <p role="alert" className={`${styles.alert} ${styles.error}`}>
        <span className={styles.icon} aria-hidden="true">!</span>
        <span>Error: {error}</span>
      </p>
    );
  }
  if (isEmpty) return <p className={styles.empty}>{emptyText}</p>;
  return null;
}
