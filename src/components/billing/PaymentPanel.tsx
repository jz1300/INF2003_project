import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Invoice, InvoiceSummary } from '../../types';
import { formatMoney } from '../../lib/format';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

interface PaymentPanelProps {
  invoice: InvoiceSummary;
  onSaved: (invoice: Invoice) => void;
}

/**
 * Flow 5 / HTA 2.7: "Payment received?" Record an amount (part payment) or settle the whole balance.
 * The API keeps amount_paid and sets the status: part paid = Partial, all paid = Paid.
 */
export default function PaymentPanel({ invoice, onSaved }: PaymentPanelProps) {
  const [amount, setAmount] = useState(invoice.balance.toFixed(2));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(settle: boolean) {
    setSaving(true);
    setError(null);
    try {
      onSaved(await hospitalApi.recordPayment(invoice.invoice_id, settle ? { payment_status: 'Paid' } : { amount: Number(amount) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void save(false);
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>Record payment</legend>
        <p className={form.hint}>
          Total {formatMoney(invoice.total_amount)} · paid {formatMoney(invoice.amount_paid)} ·{' '}
          <strong>balance {formatMoney(invoice.balance)}</strong>
        </p>
        <Field label="Amount received (SGD)" hint="A part payment leaves the invoice Partial">
          <input type="number" required min="0.01" max={invoice.balance} step="0.01" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : 'Record payment'}</Button>
          <Button onClick={() => void save(true)}>Settle full balance ({formatMoney(invoice.balance)})</Button>
        </div>
      </fieldset>
    </form>
  );
}
