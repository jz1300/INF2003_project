// Flow 5 · compile and issue an invoice for one admission
import { Link, useNavigate, useParams } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { formatMoney } from '../lib/format';
import { paths, ROUTES } from '../routes';
import BillingCheckout from '../components/billing/BillingCheckout';
import { LinkButton } from '../components/common/Button';
import Notice from '../components/common/Notice';
import PageHeader from '../components/common/PageHeader';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';
import styles from './CheckoutPage.module.css';

export default function CheckoutPage() {
  const { admissionId = '' } = useParams<{ admissionId: string }>();
  const id = Number(admissionId);
  const navigate = useNavigate();
  const preview = useApi(() => hospitalApi.getBillingPreview(id), [id]);
  const existing = preview.data?.existing_invoices ?? [];

  return (
    <>
      <PageHeader
        title="Billing checkout"
        subtitle="Enter a cost for each item, void anything wrong, then issue the invoice"
        actions={<LinkButton variant="ghost" to={ROUTES.billing}>← Billing</LinkButton>}
      />
      {!Number.isInteger(id) ? <Notice kind="error" message="Invalid admission id." /> : (
        <Stack>
          <StatusMessage loading={preview.loading} error={preview.error} />
          {existing.length > 0 && (
            <div className={styles.existing} role="note">
              <strong>Already invoiced for this admission:</strong>
              <ul>
                {existing.map((inv) => (
                  <li key={inv.invoice_id}>
                    <Link to={paths.invoice(inv.invoice_id)}>Invoice #{inv.invoice_id}</Link>
                    {' · '}{formatMoney(inv.total_amount)}{' '}
                    <StatusBadge status={inv.payment_status} />
                  </li>
                ))}
              </ul>
              <span>Items already on those invoices are not listed below.</span>
            </div>
          )}
          {preview.data && (
            <BillingCheckout key={id} preview={preview.data} onIssued={(inv) => navigate(paths.invoice(inv.invoice_id))} />
          )}
        </Stack>
      )}
    </>
  );
}
