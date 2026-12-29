import { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Prospect, ProspectUpdateBody } from '../../types';
import { formatMoney } from '../../utils/format';
import { MEETING_PARTS, needsWholeMeeting, outcomeUpdate, partsCovered } from '../../utils/prospectFlow';
import type { MeetingPart, Outcome } from '../../utils/prospectFlow';
import { retryHint, withReference } from '../../services/apiClient';
import { FormDialog } from '@/components/app/FormDialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { ChoiceList } from './ChoiceList';
import type { Choice } from './ChoiceList';

const PRODUCT_OPTIONS = [
  { label: 'Guaranteed Acceptance Plan', options: ['Takaful Al-Shams', 'Takaful Mumtaz', 'Takaful SureCover'] },
  { label: 'Investment-Linked Plan', options: ['Takaful Single Invest', 'Takaful ProInvest'] },
  { label: 'Ordinary Family Takaful Plan', options: ['Takaful Term80', 'Takaful ProEssential', 'Takaful Family Hero', 'Takaful ProSecure', 'Executive20', 'Takaful ProAspire'] },
  { label: 'Personal Accident & Critical Illness Plan', options: ['PATINA2016', 'CancerCare'] },
  { label: 'Other Plans', options: ['Medical Card', 'Term Plan'] },
];
const KNOWN_PRODUCTS = PRODUCT_OPTIONS.flatMap(g => g.options);
const STANDARD_REASONS = ['Unable to afford', 'Unable to decide', 'Due to Health / Occupation', 'Needs more time'];
const OTHER = 'Others';

type Pick = Outcome | 'none';
/** The amount stays text while it is typed. */
interface Row { id: number; productName: string; amount: string }
interface Errors { parts?: string; outcome?: string; products?: string; reason?: string }

/** Records what a meeting covered and how it ended, or corrects that later. */
export function OutcomeDialog({ prospect: current, onSave, onClose, onCloseAutoFocus }: {
  prospect: Prospect;
  onSave: (body: ProspectUpdateBody) => Promise<void>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  // The record as it was when this opened. It changes underneath just before the dialog closes.
  const [prospect] = useState(current);
  const decided = Boolean(prospect.sales_outcome);
  const nextId = useRef(0);
  const row = (productName = '', amount = 0): Row => ({ id: nextId.current++, productName, amount: amount ? String(amount) : '' });

  const [initial] = useState(() => {
    const saved = (prospect.products_sold ?? []).filter(p => p.productName || p.amount).map(p => row(p.productName, p.amount));
    const reason = prospect.unsuccessful_reason ?? '';
    return {
      parts: partsCovered(prospect),
      pick: (prospect.sales_outcome ?? 'none') as Pick,
      rows: saved.length > 0 ? saved : [row()],
      reason: !reason ? '' : STANDARD_REASONS.includes(reason) ? reason : OTHER,
      otherReason: reason && !STANDARD_REASONS.includes(reason) ? reason : '',
    };
  });
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);

  const change = (patch: Partial<typeof form>) => { setForm(f => ({ ...f, ...patch })); setErrors({}); };
  const changeRow = (id: number, patch: Partial<Row>) => change({ rows: form.rows.map(r => (r.id === id ? { ...r, ...patch } : r)) });

  const outcome = form.pick === 'none' ? null : form.pick;
  const won = outcome === 'successful';
  const total = form.rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const reason = form.reason === OTHER ? form.otherReason.trim() : form.reason;

  const choices: Choice<Pick>[] = [
    // A saved outcome can be replaced, but the API has no way to remove it.
    ...(decided ? [] : [{ value: 'none' as const, label: 'No decision yet', hint: 'Save what you covered and record the outcome later.' }]),
    { value: 'successful', label: 'Successful', hint: 'They bought a plan.' },
    { value: 'kiv', label: 'KIV', hint: 'Keep them in view and follow up later.' },
    { value: 'unsuccessful', label: 'Non-successful', hint: 'They said no.' },
  ];

  const save = async () => {
    const found: Errors = {};
    if (needsWholeMeeting(outcome) && form.parts.length < MEETING_PARTS.length) found.parts = `Tick all three parts to record ${won ? 'a sale' : 'KIV'}.`;
    if (won && form.rows.some(r => !r.productName)) found.products = 'Select a product for every entry.';
    else if (won && (total <= 0 || form.rows.some(r => Number(r.amount) < 0))) found.products = 'Total ACE must be more than RM 0.';
    if (outcome === 'unsuccessful' && !reason) found.reason = 'Give a reason. It helps plan what to do next time.';
    const update = outcomeUpdate(prospect, { parts: form.parts, outcome, reason, products: form.rows.map(r => ({ productName: r.productName, amount: Number(r.amount) || 0 })) });
    if (!outcome && Object.keys(update).length === 0) found.outcome = 'Tick what you covered, or choose how it ended.';
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([role="radiogroup"]), [aria-invalid="true"] button, [data-parts-invalid] button')?.focus());
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(update);
      onClose();
    } catch (e) {
      setError(withReference(`The outcome wasn't saved. ${retryHint(e)}`, e));
      setSaving(false);
    }
  };

  return (
    <FormDialog
      title={decided ? 'Change outcome' : 'Record the meeting'}
      description={prospect.prospect_name}
      className="sm:max-w-lg"
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      saving={saving} error={error} submitLabel={decided ? 'Save changes' : 'Save'}
      onSubmit={save} onClose={onClose} onCloseAutoFocus={onCloseAutoFocus}
    >
      <div ref={body} className="flex flex-col gap-6">
        <div role="group" aria-labelledby="parts-label" aria-describedby={errors.parts ? 'parts-error' : undefined} data-parts-invalid={errors.parts ? '' : undefined}>
          <h3 id="parts-label" className="mb-1 font-medium">What did you cover?</h3>
          {MEETING_PARTS.map(({ key, label }) => {
            const checked = form.parts.includes(key);
            return (
              <div key={key} className="flex items-center gap-3">
                <Checkbox
                  id={`part-${key}`} checked={checked} aria-invalid={Boolean(errors.parts) && !checked}
                  onCheckedChange={() => change({ parts: checked ? form.parts.filter((p: MeetingPart) => p !== key) : [...form.parts, key] })}
                />
                <label htmlFor={`part-${key}`} className="flex-1 cursor-pointer py-2 pointer-coarse:py-3">{label}</label>
              </div>
            );
          })}
          <FieldError id="parts-error">{errors.parts}</FieldError>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="font-medium">How did it end?</h3>
          <ChoiceList label="How did it end?" choices={choices} value={form.pick} onChange={pick => change({ pick })} invalid={!!errors.outcome} describedBy={errors.outcome ? 'outcome-error' : undefined} />
          <FieldError id="outcome-error">{errors.outcome}</FieldError>
        </div>

        {outcome === 'unsuccessful' && (
          <Field data-invalid={!!errors.reason}>
            <FieldLabel htmlFor="fail-reason">Reason</FieldLabel>
            <NativeSelect id="fail-reason" value={form.reason} onChange={e => change({ reason: e.target.value })} aria-invalid={!!errors.reason && !form.reason} aria-describedby={errors.reason ? 'fail-reason-error' : undefined}>
              <NativeSelectOption value="">Select a reason</NativeSelectOption>
              {STANDARD_REASONS.map(r => <NativeSelectOption key={r} value={r}>{r}</NativeSelectOption>)}
              <NativeSelectOption value={OTHER}>Others (please state)</NativeSelectOption>
            </NativeSelect>
            {form.reason === OTHER && (
              <Input aria-label="Other reason" placeholder="State the reason" value={form.otherReason} onChange={e => change({ otherReason: e.target.value })} aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'fail-reason-error' : undefined} />
            )}
            <FieldError id="fail-reason-error">{errors.reason}</FieldError>
          </Field>
        )}

        {outcome && (
          <div role="group" aria-labelledby="products-label" className="flex flex-col gap-3">
            <h3 id="products-label" className="font-medium">{won ? 'Products sold' : <>Products proposed <span className="font-normal text-muted-foreground">(optional)</span></>}</h3>
            <FieldError id="products-error" className="-mt-2">{errors.products}</FieldError>
            {form.rows.map((r, index) => {
              const n = form.rows.length > 1 ? ` ${index + 1}` : '';
              return (
                <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-3 not-first-of-type:border-t not-first-of-type:pt-3">
                  <Field className={form.rows.length > 1 ? undefined : 'col-span-2'}>
                    <FieldLabel htmlFor={`product-${r.id}`}>Product{n}</FieldLabel>
                    <NativeSelect id={`product-${r.id}`} value={r.productName} onChange={e => changeRow(r.id, { productName: e.target.value })} aria-invalid={!!errors.products && !r.productName} aria-describedby={errors.products ? 'products-error' : undefined}>
                      <NativeSelectOption value="">Select a product</NativeSelectOption>
                      {r.productName && !KNOWN_PRODUCTS.includes(r.productName) && <NativeSelectOption value={r.productName}>{r.productName}</NativeSelectOption>}
                      {PRODUCT_OPTIONS.map(g => (
                        <NativeSelectOptGroup key={g.label} label={g.label}>
                          {g.options.map(o => <NativeSelectOption key={o} value={o}>{o}</NativeSelectOption>)}
                        </NativeSelectOptGroup>
                      ))}
                    </NativeSelect>
                  </Field>
                  {form.rows.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label={`Remove product ${index + 1}`} onClick={() => change({ rows: form.rows.filter(x => x.id !== r.id) })}><X aria-hidden /></Button>}
                  {won && (
                    <Field className="col-span-2">
                      <FieldLabel htmlFor={`amount-${r.id}`}>ACE amount{n}</FieldLabel>
                      <InputGroup>
                        <InputGroupAddon><InputGroupText>RM</InputGroupText></InputGroupAddon>
                        <InputGroupInput id={`amount-${r.id}`} type="number" inputMode="decimal" min="0" step="any" value={r.amount} onChange={e => changeRow(r.id, { amount: e.target.value })} className="tabular-nums" aria-invalid={!!errors.products && !!r.productName && !(Number(r.amount) > 0)} aria-describedby={errors.products ? 'products-error' : undefined} />
                      </InputGroup>
                    </Field>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => change({ rows: [...form.rows, row()] })}><Plus aria-hidden /> Add product</Button>
              {won && <p>Total ACE <span className="ml-1 text-base font-semibold tabular-nums">{formatMoney(total)}</span></p>}
            </div>
          </div>
        )}
      </div>
    </FormDialog>
  );
}
