import type { ReactNode } from 'react';
import styles from './DataTable.module.css';

export interface Column<T> {
  header: string;
  render: (row: T) => ReactNode;
  /** 'right' for money / numbers so the digits line up. */
  align?: 'left' | 'right' | 'center';
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  caption?: string;
  /** Grey out + strike through a row (e.g. a voided billing line). */
  isMuted?: (row: T) => boolean;
}

/** Generic table used by every list page (Flow 2). */
export default function DataTable<T>({ rows, columns, rowKey, caption, isMuted }: DataTableProps<T>) {
  const alignClass = (a?: Column<T>['align']) => (a === 'right' ? styles.right : a === 'center' ? styles.center : undefined);
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>{columns.map((c) => <th key={c.header} className={alignClass(c.align)}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={isMuted?.(row) ? styles.muted : undefined}>
              {columns.map((c) => <td key={c.header} className={alignClass(c.align)}>{c.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
