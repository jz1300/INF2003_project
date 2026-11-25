// HTA 2.4 · choose the wards a doctor covers (doctorwards, admin only)
import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Doctor, Ward } from '../../types';
import Button from '../common/Button';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

interface Props {
  doctor: Doctor;
  wards: Ward[];
  /** The doctor's current wards. */
  current: number[];
  onSaved: () => void;
  onCancel: () => void;
}

export default function DoctorWardsForm({ doctor, wards, current, onSaved, onCancel }: Props) {
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(current));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: number) => setChosen((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      for (const id of chosen) if (!current.includes(id)) await hospitalApi.assignDoctorWard(doctor.doctor_id, id);
      for (const id of current) if (!chosen.has(id)) await hospitalApi.unassignDoctorWard(doctor.doctor_id, id);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.choices}>
        <legend className={form.title}>Wards covered by {doctor.doctor_name}</legend>
        <div className={form.choiceRow}>
          {wards.map((w) => (
            <label key={w.ward_id} className={`${form.choice} ${form.plain}`}>
              <input type="checkbox" id={`ward-${w.ward_id}`} checked={chosen.has(w.ward_id)} onChange={() => toggle(w.ward_id)} />
              Ward {w.ward_id} ({w.ward_class})
            </label>
          ))}
        </div>
      </fieldset>
      <Notice message={error} kind="error" />
      <div className={form.actions}>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save wards'}</Button>
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
      </div>
    </form>
  );
}
