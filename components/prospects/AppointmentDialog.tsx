import { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { Prospect, ProspectUpdateBody } from '../../types';
import { checkConflict, useCalendarConflicts } from '../../hooks/useCalendarConflicts';
import { appointmentOf, appointmentUpdate, prospectStep } from '../../utils/prospectFlow';
import type { AppointmentValues } from '../../utils/prospectFlow';
import { retryHint, withReference } from '../../services/apiClient';
import { FormDialog } from '@/components/app/FormDialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

type Errors = Partial<Record<'date' | 'start' | 'end', string>>;
const CONFLICT_LABEL: Record<string, string> = { coaching: 'a coaching session', event: 'an event' };

const pad = (n: number) => String(n).padStart(2, '0');
const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const clock = (total: number) => `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;

/** Books a first appointment, or changes the one there is. */
export function AppointmentDialog({ prospect: current, onSave, onClose, onCloseAutoFocus }: {
  prospect: Prospect;
  onSave: (body: ProspectUpdateBody) => Promise<void>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  // The record as it was when this opened. It changes underneath just before the dialog closes.
  const [prospect] = useState(current);
  const { occupiedSlots } = useCalendarConflicts();
  const initial = appointmentOf(prospect);
  const [values, setValues] = useState<AppointmentValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refs = { date: useRef<HTMLInputElement>(null), start: useRef<HTMLInputElement>(null), end: useRef<HTMLInputElement>(null) };

  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const changing = prospectStep(prospect) === 'booked' || prospectStep(prospect) === 'met';
  const moved = values.date !== initial.date || values.start !== initial.start || values.end !== initial.end;
  const passedToday = moved && values.date === today && values.start !== '' && values.start < `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  // Clashes are worth knowing about but don't block the booking.
  const clash = checkConflict(occupiedSlots, values.date, values.start, values.end, changing ? `Appt: ${prospect.prospect_name}` : undefined);

  const change = (patch: Partial<AppointmentValues>) => { setValues(v => ({ ...v, ...patch })); setErrors({}); };
  const changeStart = (start: string) => {
    if (!start) return change({ start });
    // The end moves along and keeps the length, one hour to begin with. It stays on the same day.
    const length = values.start && values.end > values.start ? minutes(values.end) - minutes(values.start) : 60;
    change({ start, end: clock(Math.min(minutes(start) + length, 23 * 60 + 59)) });
  };

  const save = async () => {
    const found: Errors = {};
    if (!values.date) found.date = 'Choose a date.';
    else if (values.date !== initial.date && values.date < today) found.date = 'Choose today or a later date.';
    else if (!changing && values.date < today) found.date = 'That date has passed. Choose a new one.';
    if (!values.start) found.start = 'Choose a start time.';
    if (!values.end) found.end = 'Choose an end time.';
    else if (values.start && values.end <= values.start) found.end = 'Must be after the start.';
    setErrors(found);
    const first = (['date', 'start', 'end'] as const).find(key => found[key]);
    if (first) { refs[first].current?.focus(); return; }

    setSaving(true);
    setError(null);
    try {
      await onSave(appointmentUpdate(prospect, values));
      onClose();
    } catch (e) {
      setError(withReference(`The appointment wasn't saved. ${retryHint(e)}`, e));
      setSaving(false);
    }
  };

  const timeProps = (key: 'date' | 'start' | 'end') => ({
    id: `appointment-${key}`,
    ref: refs[key],
    value: values[key],
    'aria-invalid': !!errors[key],
    'aria-describedby': errors[key] ? `appointment-${key}-error` : undefined,
  });

  return (
    <FormDialog
      title={changing ? 'Change appointment' : 'Book appointment'}
      description={prospect.prospect_name}
      dirty={moved || values.location.trim() !== initial.location}
      saving={saving} error={error}
      submitLabel={changing ? 'Save changes' : 'Book appointment'}
      onSubmit={save} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}
    >
      <Field data-invalid={!!errors.date}>
        <FieldLabel htmlFor="appointment-date">Date</FieldLabel>
        <Input {...timeProps('date')} type="date" min={today} onChange={e => change({ date: e.target.value })} />
        <FieldError id="appointment-date-error">{errors.date}</FieldError>
      </Field>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field data-invalid={!!errors.start}>
          <FieldLabel htmlFor="appointment-start">Start</FieldLabel>
          <Input {...timeProps('start')} type="time" onChange={e => changeStart(e.target.value)} />
          <FieldError id="appointment-start-error">{errors.start}</FieldError>
        </Field>
        <Field data-invalid={!!errors.end}>
          <FieldLabel htmlFor="appointment-end">End</FieldLabel>
          <Input {...timeProps('end')} type="time" onChange={e => change({ end: e.target.value })} />
          <FieldError id="appointment-end-error">{errors.end}</FieldError>
        </Field>
        <div role="status" className="col-span-full empty:hidden">
          {clash.hasConflict ? (
            <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">You already have {CONFLICT_LABEL[clash.conflictType] ?? 'an appointment'} then: &ldquo;{clash.conflictWith.replace(/^Appt: /, '')}&rdquo;. You can still save this time.</span>
            </p>
          ) : passedToday ? <FieldDescription>This start time has already passed today.</FieldDescription> : null}
        </div>
      </div>
      <Field>
        <FieldLabel htmlFor="appointment-location">Location <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
        <Input id="appointment-location" value={values.location} onChange={e => change({ location: e.target.value })} placeholder="e.g. Starbucks KLCC" autoComplete="off" />
      </Field>
    </FormDialog>
  );
}
