import { TIME_WINDOWS } from '../../lib/vitals';
import Field from '../common/Field';

interface TimeWindowSelectProps {
  hours: number;
  onChange: (hours: number) => void;
}

export default function TimeWindowSelect({ hours, onChange }: TimeWindowSelectProps) {
  return (
    <Field label="Time window">
      <select value={hours} onChange={(e) => onChange(Number(e.target.value))}>
        {TIME_WINDOWS.map((w) => <option key={w.hours} value={w.hours}>{w.label}</option>)}
      </select>
    </Field>
  );
}
