// Fallback for unknown URLs
import { ROUTES } from '../routes';
import { LinkButton } from '../components/common/Button';
import PageHeader from '../components/common/PageHeader';

export default function NotFoundPage() {
  return (
    <PageHeader
      title="Page not found"
      subtitle="That address doesn't match any page."
      actions={<LinkButton variant="primary" to={ROUTES.dashboard}>Go to dashboard</LinkButton>}
    />
  );
}
