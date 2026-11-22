import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Admission, AdmissionWithPatient, Bed, Ward } from '../../types';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import Panel from '../common/Panel';
import form from '../common/Form.module.css';

interface AdmitFormProps {
  bed: Bed;
  ward: Ward | undefined;
  waitingVisits: AdmissionWithPatient[];
  onAdmitted: (admission: Admission) => void;
  onCancel: () => void;
}

export default function AdmitForm({ bed, ward, waitingVisits, onAdmitted, onCancel }: AdmitFormProps) {
  const [selectedVisit, setSelectedVisit] = useState(() =>
    waitingVisits.length === 1 ? String(waitingVisits[0].admission_id) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = waitingVisits.find((visit) => String(visit.admission_id) === selectedVisit);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const admission = await hospitalApi.admitPatient({
        admission_id: selected.admission_id,
        bed_id: bed.bed_id,
      });
      onAdmitted(admission);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel
      title={`Admit to bed ${bed.bed_id}`}
      subtitle={ward ? `Ward ${ward.ward_id} · ${ward.ward_class} · floor ${ward.floor}, unit ${ward.unit}` : undefined}
    >
      <form onSubmit={handleSubmit} className={form.form}>
        <fieldset disabled={saving} className={form.fieldset}>
          <div className={form.grid}>
            <Field label="Patient waiting for admission">
              <select required value={selected?.admission_id ?? ''} onChange={(e) => setSelectedVisit(e.target.value)}>
                <option value="">{waitingVisits.length ? 'Select a patient' : 'No visits waiting'}</option>
                {waitingVisits.map((visit) => (
                  <option key={visit.admission_id} value={visit.admission_id}>
                    {visit.full_name} ({visit.nric}) · visit #{visit.admission_id}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Notice message={error} kind="error" />
          <div className={form.actions}>
            <Button type="submit" variant="primary" disabled={!selected}>
              {saving ? 'Admitting…' : 'Admit patient'}
            </Button>
            <Button onClick={onCancel}>Cancel</Button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}
