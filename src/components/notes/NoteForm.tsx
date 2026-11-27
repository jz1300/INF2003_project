import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

export const NOTE_CATEGORIES = ['Progress', 'Observation', 'Medication', 'Plan', 'Discharge'] as const;

interface NoteFormProps {
  nric: string;
  /** The patient's current stay, if any: the note can be linked to it. */
  admissionId?: number;
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * HTA 1.7 note-writing screen: a doctor or nurse writes a clinical note for this patient.
 * Stored in MongoDB (Clinical_Notes_Collection) as { note_type: 'clinical', content: { category, text } };
 * the API sets the author from the login, so nobody can write as someone else.
 */
export default function NoteForm({ nric, admissionId, onSaved, onCancel }: NoteFormProps) {
  const [category, setCategory] = useState<string>('Progress');
  const [text, setText] = useState('');
  const [linkStay, setLinkStay] = useState(admissionId !== undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await hospitalApi.createNote({
        nric,
        note_type: 'clinical',
        content: { category, text: text.trim() },
        ...(linkStay && admissionId !== undefined ? { admission_id: admissionId } : {}),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>Write a clinical note</legend>
        <div className={form.grid}>
          <Field label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {NOTE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          {admissionId !== undefined && (
            <label className={form.check}>
              <input type="checkbox" checked={linkStay} onChange={(e) => setLinkStay(e.target.checked)} />
              Link to the current stay (admission {admissionId})
            </label>
          )}
          <Field label="Note" full hint="Up to 4000 characters">
            <textarea required maxLength={4000} rows={5} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </div>
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary" disabled={!text.trim()}>{saving ? 'Saving…' : 'Save note'}</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
