import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Invoice, PaymentRequest } from '../../types';
import { formatMoney } from '../../lib/format';
import Button from '../common/Button';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

type NewStatus = PaymentRequest['payment_status'];

interface PaymentPanelProps {
  invoice: Invoice;
  totalAmount: number;
  onSaved: (invoice: Invoice) => void;
}

/** Flow 5: "Payment received?" → payment_status = 'Partial' or 'Paid'. */
export default function PaymentPanel({ invoice, totalAmount, onSaved }: PaymentPanelProps) {
  const [status, setStatus] = useState<NewStatus | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onSaved(await hospitalApi.recordPayment(invoice.invoice_id, { payment_status: status as NewStatus }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  // An invoice already marked Partial can only move on to Paid.
  const options: { value: NewStatus; label: string }[] = invoice.payment_status === 'Partial'
    ? [{ value: 'Paid', label: `Remaining balance received: mark as Paid` }]
    : [
        { value: 'Partial', label: 'Part payment received' },
        { value: 'Paid', label: `Full payment of ${formatMoney(totalAmount)} received` },
      ];

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>Record payment</legend>
        <fieldset className={form.choices}>
          <legend>What was received?</legend>
          <div className={form.choiceRow}>
            {options.map((o) => (
              <label key={o.value} className={`${form.choice} ${form.plain}`}>
                <input type="radio" name="payment_status" value={o.value} required
                  checked={status === o.value} onChange={() => setStatus(o.value)} />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : 'Save payment'}</Button>
        </div>
      </fieldset>
    </form>
  );
}
