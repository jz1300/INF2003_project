import type { InvoiceDetail } from '../../types';
import { totalsFromDetail } from '../../lib/billing';
import InvoiceLines from './InvoiceLines';
import InvoiceTotalsTable from './InvoiceTotalsTable';
import Button from '../common/Button';
import StatusBadge from '../common/StatusBadge';
import styles from './Receipt.module.css';

/** Shown once the invoice is Paid; the browser print dialog turns it into paper / PDF. */
export default function Receipt({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <section className={styles.receipt}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>Receipt · invoice {invoice.invoice_id}</h2>
          <p className={styles.meta}>
            {invoice.full_name ? `${invoice.full_name} (${invoice.nric})` : 'No patient linked'}
            {invoice.admission_id !== null && ` · admission ${invoice.admission_id}`}
          </p>
        </div>
        <StatusBadge status={invoice.payment_status} />
      </div>
      <div className={styles.lines}><InvoiceLines invoice={invoice} /></div>
      <InvoiceTotalsTable totals={totalsFromDetail(invoice)} paid={invoice.amount_paid} />
      <Button variant="primary" onClick={() => window.print()}>Print receipt</Button>
    </section>
  );
}
