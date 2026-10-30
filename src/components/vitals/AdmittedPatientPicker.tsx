import type { AdmissionWithPatient } from '../../types';
import Field from '../common/Field';

interface AdmittedPatientPickerProps {
  admissions: AdmissionWithPatient[];
  value: string;
  onChange: (nric: string) => void;
}

/** Dropdown of currently admitted patients (vitals only exist for admitted patients). */
export default function AdmittedPatientPicker({ admissions, value, onChange }: AdmittedPatientPickerProps) {
  // A patient can have more than one 'Admitted' row; list each patient once.
  const unique = admissions.filter((a, i) => admissions.findIndex((b) => b.nric === a.nric) === i);
  return (
    <Field label="Patient">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select an admitted patient</option>
        {/* Keep a patient opened by URL selectable even if they are no longer admitted */}
        {value && !admissions.some((a) => a.nric === value) && <option value={value}>{value}</option>}
        {unique.map((a) => (
          <option key={a.admission_id} value={a.nric}>
            {a.full_name} ({a.nric}){a.bed_id !== null ? `, bed ${a.bed_id}` : ''}
          </option>
        ))}
      </select>
    </Field>
  );
}
