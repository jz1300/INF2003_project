import type { ReactNode } from 'react';
import styles from './Stack.module.css';

/** Stacks page sections with even spacing. `columns` puts them side by side when wide. */
export default function Stack({ children, columns }: { children: ReactNode; columns?: boolean }) {
  return <div className={columns ? styles.row : styles.stack}>{children}</div>;
}
