import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import { useApi } from '../../hooks/useApi';
import type { ClinicalNote, Patient, TriageUrgency } from '../../types';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import StatusMessage from '../common/StatusMessage';
import form from '../common/Form.module.css';

const URGENCIES: TriageUrgency[] = ['low', 'medium', 'high', 'critical'];

interface TriageFormProps {
  patient: Patient;
  onDone: (note: ClinicalNote) => void;
}

/**
 * Initial triage by the responding nurse: reported vs assessed condition + urgency.
 * The API assigns the nurse to the patient (PostgreSQL) and saves a triage note (MongoDB).
 */
export default function TriageForm({ patient, onDone }: TriageFormProps) {
  const nurses = useApi(() => hospitalApi.listNurses(), []);
  const [nurseId, setNurseId] = useState('');
  const [reported, setReported] = useState('');
  const [assessed, setAssessed] = useState('');
  const [urgency, setUrgency] = useState<TriageUrgency | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const note = await hospitalApi.createTriage({
        nric: patient.nric,
        nurse_id: Number(nurseId),
        reported_condition: reported.trim(),
        assessed_condition: assessed.trim(),
        urgency: urgency as TriageUrgency,
      });
      onDone(note);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>Triage assessment</legend>

        <StatusMessage loading={nurses.loading} error={nurses.error} />
        <div className={form.grid}>
          <Field label="Responding nurse">
            <select required value={nurseId} onChange={(e) => setNurseId(e.target.value)}>
              <option value="">Select…</option>
              {(nurses.data ?? []).map((n) => (
                <option key={n.nurse_id} value={n.nurse_id}>{n.nurse_name}{n.ward_id !== null ? ` (ward ${n.ward_id})` : ''}</option>
              ))}
            </select>
          </Field>
          <fieldset className={form.choices}>
            <legend>Urgency</legend>
            <div className={form.choiceRow}>
              {URGENCIES.map((u) => (
                <label key={u} className={form.choice}>
                  <input type="radio" name="urgency" value={u} required checked={urgency === u}
                    onChange={() => setUrgency(u)} />
                  {u}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Reported condition" hint="What the patient says" full>
            <textarea required rows={3} minLength={3} maxLength={1000} value={reported}
              onChange={(e) => setReported(e.target.value)} />
          </Field>
          <Field label="Assessed condition" hint="What you observe" full>
            <textarea required rows={3} minLength={3} maxLength={1000} value={assessed}
              onChange={(e) => setAssessed(e.target.value)} />
          </Field>
        </div>

        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : 'Save triage'}</Button>
        </div>
      </fieldset>
    </form>
  );
}
