import type { InvoiceTotals } from '../../lib/billing';
import { formatMoney } from '../../lib/format';
import styles from './InvoiceTotalsTable.module.css';

/** The three ERD charge columns + Total_amount. */
export default function InvoiceTotalsTable({ totals }: { totals: InvoiceTotals }) {
  const rows = [
    ['Ward charges', totals.ward_charges],
    ['Procedure charges', totals.procedure_charges],
    ['Pharmacy charges', totals.pharmacy_charges],
  ] as const;
  return (
    <dl className={styles.totals}>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.row}><dt>{label}</dt><dd>{formatMoney(value)}</dd></div>
      ))}
      <div className={`${styles.row} ${styles.total}`}><dt>Total</dt><dd>{formatMoney(totals.total_amount)}</dd></div>
    </dl>
  );
}
