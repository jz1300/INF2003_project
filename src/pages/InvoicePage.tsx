// Flow 5 · one issued invoice: its lines, void a wrong charge, record payments, then receipt (HTA 2.7)
import { useState } from 'react';
import { useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { getSession } from '../auth/session';
import { useApi } from '../hooks/useApi';
import { totalsFromDetail } from '../lib/billing';
import { formatDateTime, formatMoney } from '../lib/format';
import { paths, ROUTES } from '../routes';
import InvoiceLines, { type InvoiceLine } from '../components/billing/InvoiceLines';
import InvoiceTotalsTable from '../components/billing/InvoiceTotalsTable';
import PaymentPanel from '../components/billing/PaymentPanel';
import Receipt from '../components/billing/Receipt';
import { LinkButton } from '../components/common/Button';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Notice from '../components/common/Notice';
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
  const role = getSession()?.user.role;
  const canBill = role === 'admin' || role === 'staff';   // auth.js POLICY.WRITE.invoices

  const [voiding, setVoiding] = useState<InvoiceLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function confirmVoid() {
    if (!voiding) return;
    setBusy(true);
    setError(null);
    try {
      await hospitalApi.voidInvoiceLine(id, { kind: voiding.kind, id: voiding.id });
      setMessage(`Voided ${voiding.item} (${formatMoney(voiding.cost)}). It can be billed again at checkout.`);
      setVoiding(null);
      invoice.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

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
      <ConfirmDialog
        open={voiding !== null}
        title="Void this charge?"
        confirmLabel="Void charge"
        tone="danger"
        busy={busy}
        onConfirm={confirmVoid}
        onCancel={() => { setVoiding(null); setError(null); }}
      >
        {voiding && <p>{voiding.type}: {voiding.item}, {formatMoney(voiding.cost)}. It comes off this invoice and can be billed again.</p>}
        {error && <StatusMessage error={error} />}
      </ConfirmDialog>
      <StatusMessage loading={invoice.loading} error={invoice.error} />
      {inv && (
        inv.payment_status === 'Paid' ? (
          <Panel><Receipt invoice={inv} /></Panel>
        ) : (
          <Stack>
            <Notice message={message} />
            <Panel
              title="Invoice lines"
              subtitle={inv.admission
                ? `Admission ${inv.admission.admission_id} · ${formatDateTime(inv.admission.datetime_in)} → ${formatDateTime(inv.admission.datetime_out)}`
                : 'Not linked to an admission'}
              actions={<StatusBadge status={inv.payment_status} />}
            >
              <InvoiceLines invoice={inv} onVoid={canBill ? (line) => { setMessage(null); setVoiding(line); } : undefined} />
            </Panel>
            <Stack columns>
              <Panel title="Amount due"><InvoiceTotalsTable totals={totalsFromDetail(inv)} paid={inv.amount_paid} /></Panel>
              {canBill && inv.balance > 0 && (
                <Panel>
                  <PaymentPanel key={`${inv.amount_paid}-${inv.balance}`} invoice={inv}
                    onSaved={() => { setMessage('Payment recorded.'); invoice.reload(); }} />
                </Panel>
              )}
            </Stack>
          </Stack>
        )
      )}
    </>
  );
}
