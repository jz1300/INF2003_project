import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import { ApiError } from '../../api/client';
import type { Patient } from '../../types';
import { NRIC_PATTERN, NRIC_TITLE, normaliseNric } from '../../lib/validation';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import Toolbar from '../common/Toolbar';

interface PatientLookupProps {
  initialNric?: string;
  onFound: (patient: Patient) => void;
  onNotFound: (nric: string) => void;
}

/** "Search patient by NRIC → found? / not found?" (Flow 3, first decision). */
export default function PatientLookup({ initialNric = '', onFound, onNotFound }: PatientLookupProps) {
  const [nric, setNric] = useState(initialNric);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = normaliseNric(nric);
    setBusy(true);
    setError(null);
    try {
      onFound(await hospitalApi.getPatient(value));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) onNotFound(value);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Toolbar>
        <Field label="Patient NRIC">
          <input required pattern={NRIC_PATTERN} title={NRIC_TITLE} maxLength={9} value={nric}
            onChange={(e) => setNric(e.target.value.toUpperCase())} />
        </Field>
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Searching…' : 'Find patient'}</Button>
      </Toolbar>
      <Notice message={error} kind="error" />
    </form>
  );
}
