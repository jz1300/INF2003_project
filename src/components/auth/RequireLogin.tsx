import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { getSession } from '../../auth/session';
import { ROUTES } from '../../routes';

/** Shows its children only when logged in; otherwise goes to the login page and back afterwards. */
export default function RequireLogin({ children }: { children: ReactNode }) {
  const location = useLocation();
  if (!getSession()) {
    const next = location.pathname + location.search;
    return <Navigate to={`${ROUTES.login}?next=${encodeURIComponent(next)}`} replace />;
  }
  return children;
}
