import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { BillingPreview, Invoice } from '../../types';
import {
  buildBillableLines, computeTotals, setCost, toggleVoid, toInvoiceRequest,
  type BillableLine, type LineKind,
} from '../../lib/billing';
import { formatDateTime, formatMoney } from '../../lib/format';
import InvoiceTotalsTable from './InvoiceTotalsTable';
import Button from '../common/Button';
import DataTable, { type Column } from '../common/DataTable';
import Notice from '../common/Notice';
import Panel from '../common/Panel';
import Stack from '../common/Stack';
import StatusMessage from '../common/StatusMessage';
import form from '../common/Form.module.css';
import styles from './BillingCheckout.module.css';

const KIND_LABEL: Record<LineKind, string> = {
  bed: 'Ward / bed',
  operation: 'Operation',
  prescription: 'Prescription',
};

interface BillingCheckoutProps {
  preview: BillingPreview;
  onIssued: (invoice: Invoice) => void;
}

/**
 * Flow 5: compile billable items → enter each cost → void wrong lines → issue invoice (Unpaid).
 * Operations and prescriptions have no stored price, so staff type the cost for each line.
 * One POST creates the invoices row and its invoicebeds / invoiceoperations / invoiceprescriptions rows.
 */
export default function BillingCheckout({ preview, onIssued }: BillingCheckoutProps) {
  const [lines, setLines] = useState<BillableLine[]>(() => buildBillableLines(preview));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totals = computeTotals(lines);
  const { admission } = preview;
  const billedCount = lines.filter((l) => !l.voided).length;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // the browser has already checked every required cost
    setSaving(true);
    setError(null);
    try {
      onIssued(await hospitalApi.createInvoice(toInvoiceRequest(admission.admission_id, lines)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<BillableLine>[] = [
    { header: 'Type', render: (l) => KIND_LABEL[l.kind] },
    { header: 'Item', render: (l) => l.description },
    {
      header: 'Cost (SGD)',
      align: 'right',
      render: (l) => (
        <input
          className={styles.cost}
          type="number"
          inputMode="decimal"
          min={0}
          max={99999999.99}
          step={0.01}
          required={!l.voided}
          disabled={l.voided || saving}
          aria-label={`Cost for ${l.description}`}
          value={l.cost ?? ''}
          onChange={(e) => setLines((ls) => setCost(ls, l.key, e.target.value === '' ? null : Number(e.target.value)))}
        />
      ),
    },
    {
      header: 'Void',
      align: 'center',
      render: (l) => (
        <input type="checkbox" aria-label={`Void ${l.description}`} checked={l.voided}
          disabled={saving} onChange={() => setLines((ls) => toggleVoid(ls, l.key))} />
      ),
    },
  ];

  return (
    <form onSubmit={handleSubmit}>
      <Stack>
        {admission.admission_status !== 'Discharged' && (
          <Notice kind="error"
            message={`This admission is still ${admission.admission_status}. Issuing now creates an interim invoice; the stay is counted up to today.`} />
        )}
        <Panel
          title="Billable items"
          subtitle={`${admission.full_name} (${admission.nric}) · admission ${admission.admission_id} · ${formatDateTime(admission.datetime_in)} → ${formatDateTime(admission.datetime_out)}`}
        >
          {lines.length === 0
            ? <StatusMessage isEmpty emptyText="Nothing left to bill for this admission." />
            : <DataTable rows={lines} columns={columns} rowKey={(l) => l.key} isMuted={(l) => l.voided} />}
        </Panel>

        <Panel title="Invoice totals" subtitle="Voided lines are left off the invoice.">
          <InvoiceTotalsTable totals={totals} />
          <Notice message={error} kind="error" />
          <div className={form.actions}>
            <Button type="submit" variant="primary" disabled={saving || billedCount === 0}>
              {saving ? 'Issuing…' : `Issue invoice (${formatMoney(totals.total_amount)})`}
            </Button>
          </div>
        </Panel>
      </Stack>
    </form>
  );
}
