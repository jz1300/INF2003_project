import Field from './Field';

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}

export default function SearchBox({ value, onChange, label = 'Search', placeholder }: SearchBoxProps) {
  return (
    <Field label={label}>
      <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
