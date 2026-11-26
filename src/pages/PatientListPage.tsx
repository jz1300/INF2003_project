// Flows 2–3 · list, search, filter and register patients (filters: HTA 2.1)
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import { BLOOD_TYPES, GENDERS, type PatientFilters, type PatientListRow } from '../types';
import { formatDate } from '../lib/format';
import { paths, ROUTES } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusBadge from '../components/common/StatusBadge';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';
import PatientForm from '../components/patients/PatientForm';

const columns: Column<PatientListRow>[] = [
  { header: 'NRIC', render: (p) => <Link to={paths.patientRecord(p.nric)}>{p.nric}</Link> },
  { header: 'Name', render: (p) => p.full_name },
  { header: 'Date of birth', render: (p) => formatDate(p.dob) },
  { header: 'Gender', render: (p) => p.gender ?? '—' },
  { header: 'Blood type', render: (p) => p.blood_type ?? '—' },
  {
    header: 'Now',
    render: (p) => (p.archived_at
      ? <StatusBadge status="Archived" tone="neutral" />
      : <StatusBadge status={p.current_status} emptyLabel="No open visit" tone={p.current_status ? undefined : 'neutral'} />),
  },
  { header: 'Conditions', render: (p) => p.pre_existing_conditions ?? '—' },
];

const EMPTY: PatientFilters = { q: '', blood_type: '', gender: '', status: '', archived: '' };

export default function PatientListPage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<PatientFilters>(EMPTY);    // what is in the form
  const [filters, setFilters] = useState<PatientFilters>(EMPTY); // what was searched
  const [registering, setRegistering] = useState(false);
  const patients = useApi(() => hospitalApi.listPatients(filters), [JSON.stringify(filters)]);

  const set = <K extends keyof PatientFilters>(key: K, value: PatientFilters[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFilters({ ...draft, q: draft.q?.trim() });
  }

  function handleClear() {
    setDraft(EMPTY);
    setFilters(EMPTY);
  }

  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Search, filter, register and open patient records"
        actions={
          <>
            <LinkButton to={ROUTES.triage}>Triage a walk-in</LinkButton>
            <Button variant="primary" onClick={() => setRegistering((r) => !r)}>
              {registering ? 'Close form' : 'Register patient'}
            </Button>
          </>
        }
      />
      <Stack>
        {registering && (
          <Panel>
            <PatientForm onSaved={(p) => navigate(paths.patientRecord(p.nric))} onCancel={() => setRegistering(false)} />
          </Panel>
        )}

        <Panel>
          <form onSubmit={handleSearch} role="search">
            <Toolbar>
              <Field label="Search by NRIC or name">
                <input type="search" value={draft.q} maxLength={100} onChange={(e) => set('q', e.target.value)} />
              </Field>
              <Field label="Blood type">
                <select value={draft.blood_type} onChange={(e) => set('blood_type', e.target.value as PatientFilters['blood_type'])}>
                  <option value="">Any</option>
                  {BLOOD_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Gender">
                <select value={draft.gender} onChange={(e) => set('gender', e.target.value as PatientFilters['gender'])}>
                  <option value="">Any</option>
                  {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="Admission status">
                <select value={draft.status} onChange={(e) => set('status', e.target.value as PatientFilters['status'])}>
                  <option value="">Any</option>
                  <option value="admitted">Admitted now</option>
                  <option value="waiting">Waiting (triage or for a bed)</option>
                  <option value="none">No open visit</option>
                </select>
              </Field>
              <Field label="Archived records">
                <select value={draft.archived} onChange={(e) => set('archived', e.target.value as PatientFilters['archived'])}>
                  <option value="">Hide</option>
                  <option value="include">Show as well</option>
                  <option value="only">Only archived</option>
                </select>
              </Field>
              <Button type="submit">Search</Button>
              {filtered && <Button onClick={handleClear}>Clear</Button>}
            </Toolbar>
          </form>
          <StatusMessage
            loading={patients.loading}
            error={patients.error}
            isEmpty={patients.data?.length === 0}
            emptyText={filtered ? 'No patients match these filters.' : 'No patients yet.'}
          />
          {patients.data && patients.data.length > 0 && (
            <>
              <p>{patients.data.length} patient{patients.data.length === 1 ? '' : 's'}</p>
              <DataTable rows={patients.data} columns={columns} rowKey={(p) => p.nric} />
            </>
          )}
        </Panel>
      </Stack>
    </>
  );
}
