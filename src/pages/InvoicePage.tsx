// Flow 5 · one issued invoice: its lines, record payment, then receipt
import { useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { totalsFromDetail } from '../lib/billing';
import { formatDateTime } from '../lib/format';
import { paths, ROUTES } from '../routes';
import InvoiceLines from '../components/billing/InvoiceLines';
import InvoiceTotalsTable from '../components/billing/InvoiceTotalsTable';
import PaymentPanel from '../components/billing/PaymentPanel';
import Receipt from '../components/billing/Receipt';
import { LinkButton } from '../components/common/Button';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';

export default function InvoicePage() {
  const { invoiceId = '' } = useParams<{ invoiceId: string }>();
  const id = Number(invoiceId);
  const invoice = useApi(() => hospitalApi.getInvoice(id), [id]);
  const inv = invoice.data;

  return (
    <>
      <PageHeader
        title={`Invoice #${invoiceId}`}
        subtitle={inv?.full_name ? `${inv.full_name} (${inv.nric})` : undefined}
        actions={
          <>
            {inv?.nric && <LinkButton variant="ghost" to={paths.patientRecord(inv.nric)}>Patient record</LinkButton>}
            <LinkButton variant="ghost" to={ROUTES.billing}>← All invoices</LinkButton>
          </>
        }
      />
      <StatusMessage loading={invoice.loading} error={invoice.error} />
      {inv && (
        inv.payment_status === 'Paid' ? (
          <Panel><Receipt invoice={inv} /></Panel>
        ) : (
          <Stack>
            <Panel
              title="Invoice lines"
              subtitle={inv.admission
                ? `Admission ${inv.admission.admission_id} · ${formatDateTime(inv.admission.datetime_in)} → ${formatDateTime(inv.admission.datetime_out)}`
                : 'Not linked to an admission'}
              actions={<StatusBadge status={inv.payment_status} />}
            >
              <InvoiceLines invoice={inv} />
            </Panel>
            <Stack columns>
              <Panel title="Amount due"><InvoiceTotalsTable totals={totalsFromDetail(inv)} /></Panel>
              <Panel>
                <PaymentPanel invoice={inv} totalAmount={totalsFromDetail(inv).total_amount} onSaved={invoice.reload} />
              </Panel>
            </Stack>
          </Stack>
        )
      )}
    </>
  );
}
