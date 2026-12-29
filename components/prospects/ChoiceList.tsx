import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

export interface Choice<T extends string> { value: T; label: string; hint?: string }

/** One choice out of a few, each on its own full-width row that is easy to tap. */
export function ChoiceList<T extends string>({ label, choices, value, onChange, invalid, describedBy }: {
  label: string; choices: Choice<T>[]; value: T | ''; onChange: (value: T) => void; invalid?: boolean; describedBy?: string;
}) {
  const id = useId();
  return (
    <RadioGroup aria-label={label} aria-invalid={invalid} aria-describedby={describedBy} value={value} onValueChange={v => onChange(v as T)} className="gap-0 divide-y rounded-lg border">
      {choices.map(c => (
        <label key={c.value} htmlFor={`${id}-${c.value}`} className="flex cursor-pointer items-start gap-3 px-3 py-2.5 first:rounded-t-lg last:rounded-b-lg hover:bg-muted has-data-[state=checked]:bg-secondary pointer-coarse:py-3">
          <RadioGroupItem id={`${id}-${c.value}`} value={c.value} className="mt-0.5" aria-describedby={c.hint ? `${id}-${c.value}-hint` : undefined} aria-labelledby={`${id}-${c.value}-label`} />
          <span className="min-w-0">
            <span id={`${id}-${c.value}-label`} className="block font-medium">{c.label}</span>
            {c.hint && <span id={`${id}-${c.value}-hint`} className="block text-muted-foreground">{c.hint}</span>}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
