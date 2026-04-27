import { ReactNode } from 'react';

const inputClasses = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100 placeholder:text-slate-400';

type FieldProps = {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  placeholder?: string;
  required?: boolean;
  type?: string;
  min?: number;
  step?: string;
};

export function TextField({
  label,
  name,
  defaultValue,
  placeholder,
  required,
  type = 'text',
  min,
  step,
}: FieldProps) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <input
        name={name}
        type={type}
        min={min}
        step={step}
        defaultValue={defaultValue ?? ''}
        placeholder={placeholder}
        required={required}
        className={inputClasses}
      />
    </label>
  );
}

export function TextAreaField({
  label,
  name,
  defaultValue,
  placeholder,
  rows = 4,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <textarea
        name={name}
        defaultValue={defaultValue ?? ''}
        placeholder={placeholder}
        rows={rows}
        className={inputClasses}
      />
    </label>
  );
}

export function SelectField({
  label,
  name,
  options,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  options: { value: string; label: string; thaiLabel?: string }[];
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <select
        name={name}
        defaultValue={defaultValue ?? options[0]?.value}
        className={inputClasses}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
            {option.thaiLabel ? ` • ${option.thaiLabel}` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FormGrid({ children, columns = 2 }: { children: ReactNode; columns?: 1 | 2 | 3 }) {
  const className =
    columns === 1
      ? 'grid grid-cols-1 gap-4'
      : columns === 3
        ? 'grid grid-cols-1 gap-4 lg:grid-cols-3'
        : 'grid grid-cols-1 gap-4 md:grid-cols-2';

  return <div className={className}>{children}</div>;
}
