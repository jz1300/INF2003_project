import { roundMoney, type InvoiceTotals } from '../../lib/billing';
import { formatMoney } from '../../lib/format';
import styles from './InvoiceTotalsTable.module.css';

/** The three ERD charge columns + Total_amount; with `paid`, also what was paid and the balance (HTA 2.7). */
export default function InvoiceTotalsTable({ totals, paid }: { totals: InvoiceTotals; paid?: number }) {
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
      {paid !== undefined && (
        <>
          <div className={styles.row}><dt>Paid</dt><dd>{formatMoney(paid)}</dd></div>
          <div className={`${styles.row} ${styles.total}`}>
            <dt>Balance</dt><dd>{formatMoney(roundMoney(totals.total_amount - paid))}</dd>
          </div>
        </>
      )}
    </dl>
  );
}
