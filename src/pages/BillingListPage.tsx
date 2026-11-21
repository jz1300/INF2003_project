// Flows 2, 5 · invoices (totals summed from the line tables) and admissions to bill
import { useState } from 'react';
import { Link } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { PAYMENT_STATUSES, type AdmissionWithPatient, type InvoiceSummary, type PaymentStatus } from '../types';
import { formatDateTime, formatMoney } from '../lib/format';
import { paths } from '../routes';
import { LinkButton } from '../components/common/Button';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';

const invoiceColumns: Column<InvoiceSummary>[] = [
  { header: 'Invoice', render: (b) => <Link to={paths.invoice(b.invoice_id)}>#{b.invoice_id}</Link> },
  {
    header: 'Patient',
    render: (b) => (b.nric ? <Link to={paths.patientRecord(b.nric)}>{b.full_name ?? b.nric}</Link> : '—'),
  },
  { header: 'Admission', render: (b) => b.admission_id ?? '—' },
  { header: 'Ward', align: 'right', render: (b) => formatMoney(b.ward_charges) },
  { header: 'Procedures', align: 'right', render: (b) => formatMoney(b.procedure_charges) },
  { header: 'Pharmacy', align: 'right', render: (b) => formatMoney(b.pharmacy_charges) },
  { header: 'Total', align: 'right', render: (b) => <strong>{formatMoney(b.total_amount)}</strong> },
  { header: 'Status', render: (b) => <StatusBadge status={b.payment_status} /> },
];

const dischargedColumns: Column<AdmissionWithPatient>[] = [
  { header: 'Admission', render: (a) => a.admission_id },
  { header: 'Patient', render: (a) => <Link to={paths.patientRecord(a.nric)}>{a.full_name} ({a.nric})</Link> },
  { header: 'Bed', render: (a) => a.bed_id ?? '—' },
  { header: 'Discharged', render: (a) => formatDateTime(a.datetime_out) },
  {
    header: '',
    align: 'right',
    render: (a) => <LinkButton size="sm" variant="primary" to={paths.checkout(a.admission_id)}>Checkout</LinkButton>,
  },
];

export default function BillingListPage() {
  const [status, setStatus] = useState<PaymentStatus | ''>('Unpaid');
  const invoices = useApi(() => hospitalApi.listInvoices(status), [status]);
  const allInvoices = useApi(() => hospitalApi.listInvoices(), []);
  const discharged = useApi(() => hospitalApi.listAdmissions('Discharged'), []);

  // Discharged admissions that have no invoice yet = ready for checkout.
  const invoicedAdmissions = new Set((allInvoices.data ?? []).map((b) => b.admission_id));
  const readyForCheckout = (discharged.data ?? []).filter((a) => !invoicedAdmissions.has(a.admission_id));

  return (
    <>
      <PageHeader title="Billing" subtitle="Compile invoices for discharged patients and record payments" />
      <Stack>
        <Panel title="Ready for checkout" subtitle="Discharged admissions without an invoice">
          <StatusMessage
            loading={discharged.loading || allInvoices.loading}
            error={discharged.error ?? allInvoices.error}
            isEmpty={readyForCheckout.length === 0}
            emptyText="No discharged admissions waiting for an invoice."
          />
          {readyForCheckout.length > 0 && (
            <DataTable rows={readyForCheckout} columns={dischargedColumns} rowKey={(a) => a.admission_id} />
          )}
        </Panel>

        <Panel title="Invoices" subtitle="Totals are summed from each invoice's bed, operation and prescription lines">
          <Toolbar>
            <Field label="Payment status">
              <select value={status} onChange={(e) => setStatus(e.target.value as PaymentStatus | '')}>
                <option value="">All</option>
                {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          </Toolbar>
          <StatusMessage loading={invoices.loading} error={invoices.error}
            isEmpty={invoices.data?.length === 0} emptyText="No invoices." />
          {invoices.data && invoices.data.length > 0 && (
            <DataTable rows={invoices.data} columns={invoiceColumns} rowKey={(b) => b.invoice_id} />
          )}
        </Panel>
      </Stack>
    </>
  );
}
