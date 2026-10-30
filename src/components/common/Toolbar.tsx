import type { ReactNode } from 'react';
import styles from './Toolbar.module.css';

export default function Toolbar({ children }: { children: ReactNode }) {
  return <div className={styles.toolbar} role="group" aria-label="Filters">{children}</div>;
}

export function ToolbarSpacer() {
  return <span className={styles.spacer} />;
}
