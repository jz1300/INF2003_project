import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import { BLOOD_TYPES, GENDERS, type BloodType, type Gender, type Patient } from '../../types';
import { NRIC_PATTERN, NRIC_TITLE, normaliseNric } from '../../lib/validation';
import { todayIsoDate } from '../../lib/format';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

interface PatientFormProps {
  /** Omit to register a new patient; pass to edit an existing one. */
  patient?: Patient;
  /** Pre-fill the NRIC when registering (e.g. from a failed lookup). */
  initialNric?: string;
  onSaved: (patient: Patient) => void;
  onCancel?: () => void;
}

interface FormValues {
  nric: string;
  full_name: string;
  dob: string;
  gender: Gender | '';
  blood_type: BloodType | '';
  pre_existing_conditions: string;
}

function toValues(p: Patient | undefined, initialNric: string): FormValues {
  return {
    nric: p?.nric ?? initialNric,
    full_name: p?.full_name ?? '',
    dob: p?.dob?.slice(0, 10) ?? '',
    gender: p?.gender ?? '',
    blood_type: p?.blood_type ?? '',
    pre_existing_conditions: p?.pre_existing_conditions ?? '',
  };
}

/**
 * Register (create) or edit a row in `patients`. Browser HTML5 validation runs first:
 * onSubmit only fires once every `required` / `pattern` / `max` rule passes.
 * Columns: nric CHAR(9), full_name VARCHAR(100), dob DATE, blood_type (nullable), pre_existing_conditions (nullable).
 */
export default function PatientForm({ patient, initialNric = '', onSaved, onCancel }: PatientFormProps) {
  const isEdit = patient !== undefined;
  const [values, setValues] = useState<FormValues>(() => toValues(patient, initialNric));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      full_name: values.full_name.trim(),
      dob: values.dob,
      gender: values.gender || null,
      blood_type: values.blood_type || null,
      pre_existing_conditions: values.pre_existing_conditions.trim() || null,
    };
    try {
      const saved = isEdit
        ? await hospitalApi.updatePatient(patient.nric, body)
        : await hospitalApi.createPatient({ nric: normaliseNric(values.nric), ...body });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>{isEdit ? 'Edit patient' : 'Register patient'}</legend>

        <div className={form.grid}>
          <Field label="NRIC" hint={isEdit ? 'NRIC cannot be changed' : 'e.g. S1234567D'}>
            <input name="nric" required pattern={NRIC_PATTERN} title={NRIC_TITLE} maxLength={9}
              readOnly={isEdit} value={values.nric}
              onChange={(e) => set('nric', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Full name">
            <input name="full_name" required maxLength={100} value={values.full_name}
              onChange={(e) => set('full_name', e.target.value)} />
          </Field>
          <Field label="Date of birth">
            <input type="date" name="dob" required max={todayIsoDate()} value={values.dob}
              onChange={(e) => set('dob', e.target.value)} />
          </Field>
          <Field label="Gender" hint="Optional">
            <select name="gender" value={values.gender}
              onChange={(e) => set('gender', e.target.value as Gender | '')}>
              <option value="">Not stated</option>
              {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </Field>
          <Field label="Blood type" hint="Leave as Unknown if not yet tested">
            <select name="blood_type" value={values.blood_type}
              onChange={(e) => set('blood_type', e.target.value as BloodType | '')}>
              <option value="">Unknown</option>
              {BLOOD_TYPES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Pre-existing conditions" hint="Optional. Doctors update this as treatment progresses." full>
            <textarea name="pre_existing_conditions" rows={3} maxLength={1000}
              value={values.pre_existing_conditions}
              onChange={(e) => set('pre_existing_conditions', e.target.value)} />
          </Field>
        </div>

        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : isEdit ? 'Save changes' : 'Register'}</Button>
          {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        </div>
      </fieldset>
    </form>
  );
}
