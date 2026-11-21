import { Link } from 'react-router';
import type { VitalsAlert } from '../../types';
import { formatDateTime } from '../../lib/format';
import { VITAL_LABELS } from '../../lib/vitals';
import { paths } from '../../routes';
import StatusBadge from '../common/StatusBadge';
import styles from './VitalsAlertsList.module.css';

interface VitalsAlertsListProps {
  alerts: VitalsAlert[];
}

export default function VitalsAlertsList({ alerts }: VitalsAlertsListProps) {
  if (alerts.length === 0) return <p className={styles.none}>No vitals outside the safe range.</p>;
  return (
    <ul className={styles.list}>
      {alerts.map((a) => (
        <li key={`${a.nric}-${a.vital}-${a.timestamp}`} className={styles.item}>
          <StatusBadge status="alert" tone="bad" />
          <span className={styles.vital}>{VITAL_LABELS[a.vital]}</span>
          <span className={styles.value}>{a.value}</span>
          <Link to={paths.vitalsForPatient(a.nric)}>{a.nric}</Link>
          <span className={styles.meta}>bed {a.bed_id} · {formatDateTime(a.timestamp)}</span>
        </li>
      ))}
    </ul>
  );
}
