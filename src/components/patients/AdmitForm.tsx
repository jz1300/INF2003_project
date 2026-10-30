import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import { ApiError } from '../../api/client';
import type { Admission, Bed, Ward } from '../../types';
import { NRIC_PATTERN, NRIC_TITLE, normaliseNric } from '../../lib/validation';
import { datetimeLocalToIso, toDatetimeLocal } from '../../lib/format';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import Panel from '../common/Panel';
import form from '../common/Form.module.css';

interface AdmitFormProps {
  bed: Bed;
  ward: Ward | undefined;
  initialNric?: string;
  onAdmitted: (admission: Admission) => void;
  onCancel: () => void;
}

/**
 * Admit a patient to an available bed (Flow 4).
 * Status checks before POST: the patient must exist and must not have an 'Admitted' admission.
 * The API inserts the admission and sets the bed to 'Occupied' in one transaction,
 * and returns 409 if the bed is no longer 'Available'.
 */
export default function AdmitForm({ bed, ward, initialNric = '', onAdmitted, onCancel }: AdmitFormProps) {
  const [nric, setNric] = useState(initialNric);
  const [datetimeIn, setDatetimeIn] = useState(() => toDatetimeLocal(new Date()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = normaliseNric(nric);
    setSaving(true);
    setError(null);
    try {
      const patient = await hospitalApi.getPatient(value);
      // patients has no status column: check the patient's admissions instead.
      const admissions = await hospitalApi.listPatientAdmissions(value);
      const active = admissions.find((a) => a.admission_status === 'Admitted');
      if (active) {
        setError(`${patient.full_name} is already admitted (admission ${active.admission_id}${active.bed_id !== null ? `, bed ${active.bed_id}` : ''}). Discharge them first.`);
        return;
      }
      const admission = await hospitalApi.admitPatient({
        nric: value,
        bed_id: bed.bed_id,
        datetime_in: datetimeLocalToIso(datetimeIn),
      });
      onAdmitted(admission);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setError('No patient with that NRIC. Register them first.');
      else if (err instanceof ApiError && err.status === 409) setError('That bed was just taken. Pick another bed.');
      else setError(err instanceof Error ? err.message : String(err));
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
            <Field label="Patient NRIC" hint="The patient must already be registered">
              <input required pattern={NRIC_PATTERN} title={NRIC_TITLE} maxLength={9} value={nric}
                onChange={(e) => setNric(e.target.value.toUpperCase())} />
            </Field>
            <Field label="Check-in time">
              <input type="datetime-local" required max={toDatetimeLocal(new Date())} value={datetimeIn}
                onChange={(e) => setDatetimeIn(e.target.value)} />
            </Field>
          </div>
          <Notice message={error} kind="error" />
          <div className={form.actions}>
            <Button type="submit" variant="primary">{saving ? 'Admitting…' : 'Admit patient'}</Button>
            <Button onClick={onCancel}>Cancel</Button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}
