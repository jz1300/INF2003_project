import type { ReactNode } from 'react';
import { getSession } from '../../auth/session';
import { ROUTES, rolesFor } from '../../routes';
import { LinkButton } from '../common/Button';
import PageHeader from '../common/PageHeader';
import Panel from '../common/Panel';

/**
 * HTA 1.7: shows a module only to the roles in its menu entry (routes.ts NAV_ITEMS).
 * Someone who types the address of a module outside their menu gets a short message instead.
 * The API checks every request on its own as well (express/src/auth.js).
 */
export default function RequireRole({ module, children }: { module: string; children: ReactNode }) {
  const role = getSession()?.user.role;
  if (role && rolesFor(module).includes(role)) return children;
  return (
    <>
      <PageHeader title="Not available for your role" />
      <Panel>
        <p>This module is not part of the {role ?? 'current'} menu. Ask an admin if you need it.</p>
        <LinkButton to={ROUTES.dashboard}>Back to the dashboard</LinkButton>
      </Panel>
    </>
  );
}
