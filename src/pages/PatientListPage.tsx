// Flows 2–3 · list, search, register patients
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { hospitalApi } from '../api/hospitalApi';
import { useApi } from '../hooks/useApi';
import type { Patient } from '../types';
import { formatDate } from '../lib/format';
import { paths, ROUTES } from '../routes';
import Button, { LinkButton } from '../components/common/Button';
import DataTable, { type Column } from '../components/common/DataTable';
import Field from '../components/common/Field';
import PageHeader from '../components/common/PageHeader';
import Panel from '../components/common/Panel';
import Stack from '../components/common/Stack';
import StatusMessage from '../components/common/StatusMessage';
import Toolbar from '../components/common/Toolbar';
import PatientForm from '../components/patients/PatientForm';

const columns: Column<Patient>[] = [
  { header: 'NRIC', render: (p) => <Link to={paths.patientRecord(p.nric)}>{p.nric}</Link> },
  { header: 'Name', render: (p) => p.full_name },
  { header: 'Date of birth', render: (p) => formatDate(p.dob) },
  { header: 'Blood type', render: (p) => p.blood_type ?? '—' },
  { header: 'Conditions', render: (p) => p.pre_existing_conditions ?? '—' },
];

export default function PatientListPage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');   // what is typed
  const [query, setQuery] = useState('');   // what was searched
  const [registering, setRegistering] = useState(false);
  const patients = useApi(() => hospitalApi.listPatients(query), [query]);

  function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQuery(draft.trim());
  }

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Search, register and open patient records"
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
                <input type="search" value={draft} maxLength={100} onChange={(e) => setDraft(e.target.value)} />
              </Field>
              <Button type="submit">Search</Button>
            </Toolbar>
          </form>
          <StatusMessage
            loading={patients.loading}
            error={patients.error}
            isEmpty={patients.data?.length === 0}
            emptyText={query ? `No patients match "${query}".` : 'No patients yet.'}
          />
          {patients.data && patients.data.length > 0 && (
            <DataTable rows={patients.data} columns={columns} rowKey={(p) => p.nric} />
          )}
        </Panel>
      </Stack>
    </>
  );
}
