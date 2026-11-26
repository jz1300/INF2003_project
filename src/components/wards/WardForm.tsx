// HTA 2.4 · add a ward (admin only); beds are added per ward from the Wards table
import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Ward } from '../../types';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

const CLASSES = ['A', 'B1', 'B2', 'C'];
/** Suggested bed charge per day for each class (the seed data uses the same rates). */
const RATE: Record<string, string> = { A: '498', B1: '275', B2: '79', C: '35' };

interface Props {
  onSaved: (w: Ward) => void;
  onCancel: () => void;
}

export default function WardForm({ onSaved, onCancel }: Props) {
  const [floor, setFloor] = useState('');
  const [unit, setUnit] = useState('');
  const [wardClass, setWardClass] = useState('B1');
  const [capacity, setCapacity] = useState('6');
  const [rate, setRate] = useState(RATE.B1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onSaved(await hospitalApi.createWard({
        floor: Number(floor), unit: Number(unit), ward_class: wardClass, bed_capacity: Number(capacity), daily_rate: Number(rate),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>Add a ward</legend>
        <div className={form.grid}>
          <Field label="Floor">
            <input id="ward-floor" type="number" required min={-5} max={200} value={floor} onChange={(e) => setFloor(e.target.value)} />
          </Field>
          <Field label="Unit">
            <input id="ward-unit" type="number" required min={0} max={9999} value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
          <Field label="Class" hint="A, B1, B2 or C">
            <select id="ward-class" value={wardClass} onChange={(e) => { setWardClass(e.target.value); setRate(RATE[e.target.value]); }}>
              {CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Capacity" hint="Most patients the ward may hold">
            <input id="ward-capacity" type="number" required min={0} max={1000} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
          <Field label="Daily rate ($)" hint="Bed charge per day; filled in from the class">
            <input id="ward-rate" type="number" required min={0} step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
        </div>
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : 'Add ward'}</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
