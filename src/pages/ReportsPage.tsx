// HTA 4.2 · complex queries: pick one, see what it shows, its SQL and its result on the live data.
// The queries live in db/complex_queries.sql; the API runs them read-only.
import { useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';
import Button from '../components/common/Button';
import styles from './PatientRecordPage.module.css';

const label = (name: string) => name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

function show(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return value.toLocaleString('en-SG', { maximumFractionDigits: 2 });
  return String(value);
}

export default function ReportsPage() {
  const list = useApi(() => hospitalApi.listReports(), []);
  const [name, setName] = useState('');
  const [version, setVersion] = useState(0);
  const chosen = name || list.data?.[0]?.name || '';
  const result = useApi(() => (chosen ? hospitalApi.runReport(chosen) : Promise.resolve(null)), [chosen, version]);
  const [showSql, setShowSql] = useState(false);

  const data = result.data;
  const columns: Column<Record<string, unknown>>[] = (data?.columns ?? []).map((c) => ({
    header: label(c),
    align: data?.rows.some((r) => typeof r[c] === 'number') ? 'right' : 'left',
    render: (row) => show(row[c]),
  }));

  return (
    <>
      <PageHeader title="Reports" subtitle="Aggregate, nested and window-function queries, run on the live data" />
      <Stack>
        <Panel>
          <Toolbar>
            <Field label="Query">
              <select value={chosen} onChange={(e) => setName(e.target.value)}>
                {(list.data ?? []).map((r, i) => <option key={r.name} value={r.name}>{i + 1}. {label(r.name)}</option>)}
              </select>
            </Field>
            <Button onClick={() => setVersion((v) => v + 1)}>Run again</Button>
            <Button variant="ghost" onClick={() => setShowSql((s) => !s)}>{showSql ? 'Hide SQL' : 'Show SQL'}</Button>
          </Toolbar>
          <StatusMessage loading={list.loading} error={list.error} />
        </Panel>
        {chosen && (
          <Panel title={label(chosen)} subtitle={data?.about}>
            {showSql && data && <pre className={styles.json}>{data.sql}</pre>}
            <StatusMessage loading={result.loading} error={result.error} isEmpty={data?.rows.length === 0} emptyText="No rows." />
            {data && data.rows.length > 0 && (
              <>
                <p>{data.rows.length} row{data.rows.length === 1 ? '' : 's'}</p>
                <DataTable rows={data.rows} columns={columns} rowKey={(row) => JSON.stringify(row)} />
              </>
            )}
          </Panel>
        )}
      </Stack>
    </>
  );
}
