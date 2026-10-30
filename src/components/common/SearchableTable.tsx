import { useState, type ReactNode } from 'react';
import DataTable, { type Column } from './DataTable';
import SearchBox from './SearchBox';
import StatusMessage from './StatusMessage';
import Toolbar from './Toolbar';
import { matchesQuery } from '../../lib/filter';

interface SearchableTableProps<T> {
  rows: T[] | null;
  loading: boolean;
  error: string | null;
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  /** Fields the search box matches against. */
  searchFields: (keyof T)[];
  searchLabel?: string;
  /** Extra filter applied before search (e.g. a status dropdown). */
  filter?: (row: T) => boolean;
  /** Extra filter controls shown next to the search box. */
  filters?: ReactNode;
  emptyText?: string;
}

/** List + client-side search, the read side of Flow 2 ("Managing any record"). */
export default function SearchableTable<T>({
  rows, loading, error, columns, rowKey, searchFields, searchLabel, filter, filters, emptyText,
}: SearchableTableProps<T>) {
  const [query, setQuery] = useState('');
  const shown = (rows ?? []).filter((r) => (!filter || filter(r)) && matchesQuery(r, query, searchFields));

  return (
    <>
      <Toolbar>
        <SearchBox value={query} onChange={setQuery} label={searchLabel} />
        {filters}
      </Toolbar>
      <StatusMessage loading={loading} error={error} isEmpty={rows !== null && shown.length === 0}
        emptyText={query ? 'No matches.' : emptyText} />
      {shown.length > 0 && <DataTable rows={shown} columns={columns} rowKey={rowKey} />}
    </>
  );
}
