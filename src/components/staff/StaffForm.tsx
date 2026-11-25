// HTA 2.4 · add or edit a doctor or nurse (admin only)
import { useState, type FormEvent } from 'react';
import { hospitalApi } from '../../api/hospitalApi';
import type { Doctor, Nurse, Ward } from '../../types';
import Button from '../common/Button';
import Field from '../common/Field';
import Notice from '../common/Notice';
import form from '../common/Form.module.css';

const PHONE_PATTERN = String.raw`\+?\d[\d \-]{2,18}`; // same rule as the API (express/src/validation.js)

type Props =
  | { kind: 'doctor'; doctor?: Doctor; wards?: undefined; onSaved: (d: Doctor) => void; onCancel: () => void }
  | { kind: 'nurse'; nurse?: Nurse; wards: Ward[]; onSaved: (n: Nurse) => void; onCancel: () => void };

export default function StaffForm(props: Props) {
  const existing = props.kind === 'doctor' ? props.doctor : props.nurse;
  const [name, setName] = useState(props.kind === 'doctor' ? props.doctor?.doctor_name ?? '' : props.nurse?.nurse_name ?? '');
  const [department, setDepartment] = useState(props.kind === 'doctor' ? props.doctor?.department ?? '' : '');
  const [wardId, setWardId] = useState(props.kind === 'nurse' && props.nurse?.ward_id != null ? String(props.nurse.ward_id) : '');
  const [contact, setContact] = useState(existing?.contact ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resigned = existing?.resigned_on != null;
  const what = props.kind === 'doctor' ? 'doctor' : 'nurse';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (props.kind === 'doctor') {
        const body = { doctor_name: name.trim(), department: department.trim() || null, contact: contact.trim() || null };
        props.onSaved(props.doctor
          ? await hospitalApi.updateDoctor(props.doctor.doctor_id, body)
          : await hospitalApi.createDoctor(body));
      } else {
        const body = { nurse_name: name.trim(), contact: contact.trim() || null, ward_id: wardId ? Number(wardId) : null };
        props.onSaved(props.nurse
          ? await hospitalApi.updateNurse(props.nurse.nurse_id, body)
          : await hospitalApi.createNurse(body));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={form.form}>
      <fieldset disabled={saving} className={form.fieldset}>
        <legend className={form.title}>{existing ? `Edit ${what}` : `Add a ${what}`}</legend>
        <div className={form.grid}>
          <Field label="Full name">
            <input id={`${what}-name`} required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {props.kind === 'doctor' ? (
            <Field label="Department" hint="Optional, e.g. Cardiology">
              <input id="doctor-department" maxLength={50} value={department} onChange={(e) => setDepartment(e.target.value)} />
            </Field>
          ) : (
            <Field label="Ward" hint={resigned ? 'Reinstate this nurse before assigning a ward' : 'Optional'}>
              <select id="nurse-ward" value={wardId} disabled={resigned} onChange={(e) => setWardId(e.target.value)}>
                <option value="">Unassigned</option>
                {props.wards.map((w) => (
                  <option key={w.ward_id} value={w.ward_id}>Ward {w.ward_id} · class {w.ward_class}, floor {w.floor}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Contact" hint="Optional, e.g. +6591234567">
            <input id={`${what}-contact`} type="tel" pattern={PHONE_PATTERN} title="A phone number, e.g. +6591234567"
              maxLength={20} value={contact} onChange={(e) => setContact(e.target.value)} />
          </Field>
        </div>
        <Notice message={error} kind="error" />
        <div className={form.actions}>
          <Button type="submit" variant="primary">{saving ? 'Saving…' : existing ? 'Save changes' : `Add ${what}`}</Button>
          <Button onClick={props.onCancel}>Cancel</Button>
        </div>
      </fieldset>
    </form>
  );
}
