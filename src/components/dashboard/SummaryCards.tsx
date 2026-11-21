import { Link } from 'react-router';
import type { DashboardSummary } from '../../types';
import { ROUTES } from '../../routes';
import styles from './SummaryCards.module.css';

interface SummaryCardsProps {
  summary: DashboardSummary | null;
}

/** The four headline numbers from the "Dashboard summary" requirement. */
export default function SummaryCards({ summary }: SummaryCardsProps) {
  const fmt = (n: number | undefined) => (n === undefined ? '—' : n.toLocaleString('en-SG'));

  const tiles = [
    { label: 'Active admissions', value: fmt(summary?.active_admissions), sub: summary ? `${fmt(summary.pending_admissions)} pending` : 'patients currently admitted', to: ROUTES.beds },
    {
      label: 'Available beds',
      value: fmt(summary?.available_beds),
      sub: summary ? `of ${fmt(summary.total_beds)} beds in total` : 'of — beds in total',
      to: ROUTES.beds,
    },
    { label: "Today's appointments", value: fmt(summary?.appointments_today), sub: 'still scheduled today', to: ROUTES.appointments },
    { label: 'Scheduled operations', value: fmt(summary?.scheduled_operations), sub: 'awaiting surgery', to: ROUTES.operations },
  ];

  return (
    <div className={styles.grid}>
      {tiles.map((t) => (
        <section key={t.label} className={styles.tile}>
          <h2 className={styles.label}>{t.label}</h2>
          <p className={styles.value}>{t.value}</p>
          <p className={styles.sub}>{t.sub}</p>
          <Link to={t.to} className={styles.link}>View →</Link>
        </section>
      ))}
    </div>
  );
}
