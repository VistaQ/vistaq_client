import React, { useState, useEffect } from 'react';
import { Check, Lock, MessageCircle, Plus, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { Prospect, ProspectStage, UserRole, ProspectProduct } from '../types';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useCalendarConflicts, checkConflict } from '../hooks/useCalendarConflicts';
import { formatRM } from '../utils/format';
import { cn } from '@/lib/utils';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { confirm } from '@/components/app/confirm';
import { LoadError } from '@/components/app/states';

interface Props {
  prospect: Prospect | Partial<Prospect>;
  onClose: () => void;
  /** Set when the full record didn't load and `prospect` is the copy from the list. */
  loadError?: string | null;
}

type StepId = 'basic' | 'appointment' | 'meeting' | 'outcome';
type StepState = 'done' | 'current' | 'locked';
type FormErrors = { prospect_name?: string; prospect_phone?: string; prospect_email?: string };

const STANDARD_REASONS = ['Unable to afford', 'Unable to decide', 'Due to Health / Occupation', 'Needs more time'];

const PRODUCT_OPTIONS = [
  { label: 'Guaranteed Acceptance Plan', options: ['Takaful Al-Shams', 'Takaful Mumtaz', 'Takaful SureCover'] },
  { label: 'Investment-Linked Plan', options: ['Takaful Single Invest', 'Takaful ProInvest'] },
  { label: 'Ordinary Family Takaful Plan', options: ['Takaful Term80', 'Takaful ProEssential', 'Takaful Family Hero', 'Takaful ProSecure', 'Executive20', 'Takaful ProAspire'] },
  { label: 'Personal Accident & Critical Illness Plan', options: ['PATINA2016', 'CancerCare'] },
  { label: 'Other Plans', options: ['Medical Card', 'Term Plan'] }
];

const APPOINTMENT_STATUSES = [
  { value: 'not_done', label: 'Not done' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'rescheduled', label: 'Rescheduled' },
  { value: 'done', label: 'Completed' },
  { value: 'kiv', label: 'KIV' },
  { value: 'declined', label: 'Declined' },
];

const MEETING_PARTS = [
  { key: 'social', label: 'Social' },
  { key: 'factFind', label: 'Fact find' },
  { key: 'presentation', label: 'Presentation' },
] as const;

const OUTCOMES = {
  successful: { label: 'Successful', tone: 'bg-success-soft text-success' },
  unsuccessful: { label: 'Non-successful', tone: 'bg-destructive-soft text-destructive' },
  kiv: { label: 'KIV', tone: 'bg-warning-soft text-warning' },
};

const CONFLICT_LABEL: Record<string, string> = { coaching: 'a coaching session', event: 'an event' };

/** Whole ringgit, with sen only when there are some. */
const money = (v: number) => formatRM(v, Number.isInteger(v) ? 0 : 2);

const toLocalDateString = (date: Date): string => {
  if (isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toLocalISOString = (date: Date): string => {
  if (isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const formatDay = (date: string) =>
  new Date(`${date}T00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });

const STATE_WORD: Record<StepState, { word: string; className: string }> = {
  done: { word: 'Done', className: 'text-success' },
  current: { word: 'Current', className: 'text-primary' },
  locked: { word: 'Locked', className: 'text-muted-foreground' },
};

/** One stage of the sale. A locked step says what unlocks it and only opens when it already holds something to read. */
const Step: React.FC<{
  id: StepId;
  title: string;
  state: StepState;
  note: React.ReactNode;
  /** The note sums the step up while it is closed. Set this when it also helps with the step open. */
  keepNote?: boolean;
  readable?: boolean;
  children: React.ReactNode;
}> = ({ id, title, state, note, keepNote, readable, children }) => {
  const { word, className } = STATE_WORD[state];
  const heading = (
    <span className="flex min-w-0 flex-1 items-start gap-3" aria-current={state === 'current' ? 'step' : undefined}>
      <span aria-hidden className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full', state === 'done' && 'bg-success-soft text-success', state === 'current' && 'border-2 border-primary', state === 'locked' && 'text-muted-foreground')}>
        {state === 'done' && <Check className="size-3.5" />}
        {state === 'current' && <span className="size-2 rounded-full bg-primary" />}
        {state === 'locked' && <Lock className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={cn('text-base leading-6 font-semibold', state === 'locked' && 'text-muted-foreground')}>{title}</span>
          <span className={cn('text-xs font-medium', className)}>{word}</span>
        </span>
        <span className={cn('block text-sm font-normal break-words text-muted-foreground', state !== 'locked' && !keepNote && 'group-aria-expanded/accordion-trigger:hidden')}>{note}</span>
      </span>
    </span>
  );

  return (
    <AccordionItem value={id}>
      {state === 'locked' && !readable ? (
        <h3 className="flex px-1 py-4 pr-7">{heading}</h3>
      ) : (
        <>
          <AccordionTrigger className="gap-2 px-1 py-4 hover:no-underline [&>svg]:mt-1">{heading}</AccordionTrigger>
          {/* Height follows the content, because warnings and products come and go while a step is open. */}
          <AccordionContent className="h-auto px-1 pb-6 sm:pl-9 [&_p:not(:last-child)]:mb-0">
            <fieldset disabled={state === 'locked'} className="flex min-w-0 flex-col gap-5">{children}</fieldset>
          </AccordionContent>
        </>
      )}
    </AccordionItem>
  );
};

/** What people who can only view see in place of a form control. */
const Detail: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="break-words">{children}</dd>
  </div>
);

const ProspectCard: React.FC<Props> = ({ prospect, onClose, loadError }) => {
  const { updateProspect, addProspect, deleteProspect } = useData();
  const { currentUser, showNotification } = useAuth();
  const { occupiedSlots } = useCalendarConflicts();
  const [formData, setFormData] = useState<Partial<Prospect>>(prospect);

  const todayStr = toLocalDateString(new Date());
  const [dateInput, setDateInput] = useState(todayStr);
  const [startTimeInput, setStartTimeInput] = useState('08:00');
  const [endTimeInput, setEndTimeInput] = useState('09:00');
  const [phoneSuffix, setPhoneSuffix] = useState('');

  const [customFailReason, setCustomFailReason] = useState('');
  const [failReasonSelectValue, setFailReasonSelectValue] = useState('');

  const [productRows, setProductRows] = useState<ProspectProduct[]>([]);

  const [errors, setErrors] = useState<FormErrors>({});
  const [timeNote, setTimeNote] = useState('');
  const [outcomeError, setOutcomeError] = useState<'amount' | 'product' | null>(null);
  const [reasonMissing, setReasonMissing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [appointmentConflict, setAppointmentConflict] = useState<{ has: boolean; with: string; type: string }>({ has: false, with: '', type: '' });

  useEffect(() => {
    if (prospect.appointment_date) {
      const d = new Date(prospect.appointment_date);
      if (!isNaN(d.getTime())) {
        setDateInput(toLocalDateString(d));
      }
    } else {
      setDateInput(toLocalDateString(new Date()));
    }

    if (prospect.appointment_start_time) {
      setStartTimeInput(prospect.appointment_start_time);
    }

    if (prospect.appointment_end_time) {
      setEndTimeInput(prospect.appointment_end_time);
    }

    if (prospect.prospect_phone) {
      const clean = prospect.prospect_phone.replace(/^\+60|^60/, '');
      setPhoneSuffix(clean);
    }

    if (!prospect.appointment_status) {
      setFormData(prev => ({ ...prev, appointment_status: 'not_done' }));
    }

    if (prospect.unsuccessful_reason) {
      if (STANDARD_REASONS.includes(prospect.unsuccessful_reason)) {
        setFailReasonSelectValue(prospect.unsuccessful_reason);
      } else {
        setFailReasonSelectValue('Others');
        setCustomFailReason(prospect.unsuccessful_reason);
      }
    } else {
      setFailReasonSelectValue('');
    }

    if (prospect.products_sold && prospect.products_sold.length > 0) {
      setProductRows(prospect.products_sold);
    } else {
      setProductRows([{ id: Date.now().toString(), productName: '', amount: 0 }]);
    }
  }, [prospect]);

  // Sync date inputs into formData AND run conflict check
  useEffect(() => {
    if (!dateInput) return;
    const d = new Date(`${dateInput}T${startTimeInput || '00:00'}`);
    if (isNaN(d.getTime())) return;
    const combinedDate = toLocalISOString(d);
    setFormData(prev => ({ ...prev, appointment_date: combinedDate, appointment_start_time: startTimeInput, appointment_end_time: endTimeInput }));

    // Real-time conflict detection — exclude the current prospect itself
    const { hasConflict, conflictWith, conflictType } = checkConflict(
      occupiedSlots,
      dateInput,
      startTimeInput,
      endTimeInput,
      prospect.id ? `Appt: ${prospect.prospect_name}` : undefined // skip self when editing
    );
    setAppointmentConflict({ has: hasConflict, with: conflictWith, type: conflictType });
  }, [dateInput, startTimeInput, endTimeInput, occupiedSlots]);

  // Permission logic
  const isNew = !formData.id;
  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const isOwner = isNew || formData.agent_id === currentUser?.id;
  const isViewOnly = currentUser?.role === UserRole.MASTER_TRAINER; // Master Trainer is read-only; Admin can now edit/delete
  const canEdit = isAdmin || (!isViewOnly && isOwner);
  const canDelete = !isNew && (isAdmin || (!isViewOnly && isOwner));
  const isReadOnly = !canEdit;

  // Time helpers
  const isDateToday = dateInput === todayStr;
  const now = new Date();
  const currentHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Update local state only — API is called on Save & Close
  const handleSave = (updates: Partial<Prospect>) => {
    if (isReadOnly) return;
    setFormData(prev => ({ ...prev, ...updates }));
  };

  const handleCreate = async () => {
    if (isReadOnly || isSubmitting) return;
    if (validateStep1()) {
      setIsSubmitting(true);
      try {
        const fullPhone = `+60${phoneSuffix}`;
        const newProspect = await addProspect({
          ...formData,
          prospect_phone: fullPhone,
          current_stage: ProspectStage.PROSPECT,
          products_sold: productRows,
        });
        setFormData(newProspect);
        setOpenSteps(['appointment']);
      } catch {
        showNotification('Error', 'Failed to create prospect. Please try again.', 'error');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleDelete = async () => {
    if (!canDelete || !formData.id) return;
    const ok = await confirm({
      title: 'Delete prospect?',
      description: <><span className="font-medium break-words text-foreground">{formData.prospect_name}</span> will be deleted. This can't be undone.</>,
      action: 'Delete prospect',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProspect(formData.id);
      onClose();
    } catch {
      showNotification('Error', 'Failed to delete prospect. Please try again.', 'error');
    }
  };

  const handleSaveAndClose = async () => {
    if (isReadOnly) {
      onClose();
      return;
    }
    if (isSubmitting) return;

    // Appointment conflict is informational only — does not block save

    // Validate: non-successful outcome requires a reason
    if (formData.sales_outcome === 'unsuccessful' && !formData.unsuccessful_reason?.trim()) {
      setReasonMissing(true);
      setOpenSteps(prev => prev.includes('outcome') ? prev : [...prev, 'outcome']);
      return;
    }

    if (!isNew && formData.id) {
      // Derive currentStage — API enum: prospect | appointment | sales
      let currentStage: 'prospect' | 'appointment' | 'sales' = 'appointment';
      if (formData.sales_outcome) currentStage = 'sales';

      const payload: Record<string, any> = {
        currentStage,
        appointmentStatus: formData.appointment_status || 'not_done',
        appointmentLocation: formData.appointment_location || '',
        appointmentStartTime: startTimeInput,
        appointmentEndTime: endTimeInput,
        salesMeetingStages: formData.sales_parts_completed || [],
        products: productRows.map(({ id: _id, ...rest }) => rest),
      };

      if (formData.prospect_name) payload.fullName = formData.prospect_name;
      if (phoneSuffix) payload.phoneNum = `+60${phoneSuffix}`;
      if (formData.prospect_email) payload.email = formData.prospect_email;

      if (formData.sales_outcome) payload.salesOutcome = formData.sales_outcome;
      if (formData.unsuccessful_reason) payload.unsuccessfulReason = formData.unsuccessful_reason;

      if (dateInput) {
        payload.appointmentDate = dateInput; // YYYY-MM-DD
      }

      setIsSubmitting(true);
      try {
        await updateProspect(formData.id, payload);
      } catch {
        showNotification('Error', 'Failed to save changes. Please try again.', 'error');
        return;
      } finally {
        setIsSubmitting(false);
      }
    }

    onClose();
  };

  // Validation. Leaving one field reports on that field only, not on the ones still to be filled in.
  const validateStep1 = (only?: keyof FormErrors): boolean => {
    const newErrors: FormErrors = {};
    if (!formData.prospect_name) newErrors.prospect_name = "Name is required";
    else if (/\d/.test(formData.prospect_name)) newErrors.prospect_name = "Name cannot contain numbers";

    if (!phoneSuffix) newErrors.prospect_phone = "Phone is required";
    else if (/\D/.test(phoneSuffix)) newErrors.prospect_phone = "Only numbers allowed";

    if (formData.prospect_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.prospect_email)) {
      newErrors.prospect_email = "Invalid email format";
    }

    if (only) {
      setErrors(({ [only]: _old, ...others }) => newErrors[only] ? { ...others, [only]: newErrors[only] } : others);
    } else {
      setErrors(newErrors);
    }
    return Object.keys(newErrors).length === 0;
  };

  // Workflow state
  const isStep1Complete = !!formData.id && !!formData.prospect_name && !!formData.prospect_phone && Object.keys(errors).length === 0;
  const isStep2Unlocked = isStep1Complete;
  const isStep3Unlocked = isStep1Complete && formData.appointment_status === 'done';
  const meetingParts: string[] = Array.isArray(formData.sales_parts_completed) ? formData.sales_parts_completed : [];
  const allMeetingDone = MEETING_PARTS.every(p => meetingParts.includes(p.key));
  const isStep4Unlocked = isStep3Unlocked && allMeetingDone;
  const isOutcomeDecided = !!formData.sales_outcome;

  const sendWhatsAppInvite = () => {
    if (!phoneSuffix) return;
    const dateStr = dateInput ? `${dateInput} at ${startTimeInput}` : 'our upcoming meeting';
    const text = `Hi ${formData.prospect_name}, confirming our appointment for ${dateStr}. Location: ${formData.appointment_location || 'TBD'}. Looking forward to discussing your financial goals!`;
    const url = `https://wa.me/60${phoneSuffix}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  const handleOutcomeChange = (outcome: 'successful' | 'unsuccessful' | 'kiv') => {
    if (!isStep4Unlocked) return;

    const totalAmount = productRows.reduce((sum, p) => sum + (p.amount || 0), 0);

    if (outcome === 'successful') {
      if (totalAmount <= 0) {
        setOutcomeError('amount');
        return;
      }
      if (productRows.some(p => !p.productName)) {
        setOutcomeError('product');
        return;
      }
    }

    setOutcomeError(null);

    // If not successful, we should zero out the ACE amounts so they are not captured/accumulated anywhere
    const finalProducts = outcome === 'successful' 
      ? productRows 
      : productRows.map(p => ({ ...p, amount: 0 }));

    if (outcome !== 'successful') {
        setProductRows(finalProducts);
    }

    const updates: Partial<Prospect> = {
      sales_outcome: outcome,
      current_stage: ProspectStage.SALES,
      products_sold: finalProducts,
    };

    handleSave(updates);
  };

  const handleUndo = () => {
    handleSave({
      sales_outcome: undefined,
      unsuccessful_reason: '',
      current_stage: ProspectStage.APPOINTMENT,
    });
    setFailReasonSelectValue('');
    setCustomFailReason('');
    setReasonMissing(false);
  };

  const handleAddProduct = () => {
    setProductRows(prev => [...prev, { id: Date.now().toString(), productName: '', amount: 0 }]);
  };

  const handleRemoveProduct = (id: string) => {
    setOutcomeError(null);
    if (productRows.length === 1) {
      setProductRows([{ id: Date.now().toString(), productName: '', amount: 0 }]);
    } else {
      setProductRows(prev => prev.filter(p => p.id !== id));
    }
  };

  const handleProductChange = (id: string, field: 'productName' | 'amount', value: any) => {
    setOutcomeError(null);
    setProductRows(prev => prev.map(p => {
      if (p.id === id) return { ...p, [field]: value };
      return p;
    }));
  };

  const endFor = (start: string) => {
    const [h, m] = start.split(':').map(Number);
    return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const handleStartChange = (val: string) => {
    // A time that has passed becomes the current time. The end moves with it, so it can't land before the start.
    const passed = isDateToday && val < currentHm;
    const start = passed ? currentHm : val;
    setTimeNote(passed ? 'That time has passed, so the start was set to now.' : '');
    setStartTimeInput(start);
    if (start) setEndTimeInput(endFor(start));
  };

  const handleEndChange = (val: string) => {
    if (!val) return;
    if (val < startTimeInput) {
      setTimeNote('The end time must be after the start time.');
      return;
    }
    setTimeNote('');
    setEndTimeInput(val);
  };

  // What each step shows under its title
  const outcome = formData.sales_outcome ? OUTCOMES[formData.sales_outcome] : null;
  const totalAce = productRows.reduce((sum, p) => sum + (p.amount || 0), 0);
  const productNames = productRows.map(p => p.productName).filter(Boolean).join(', ');
  const status = formData.appointment_status || 'not_done';
  const statusLabel = APPOINTMENT_STATUSES.find(s => s.value === status)?.label ?? status;
  const isBooked = status === 'scheduled' || status === 'rescheduled' || status === 'done';
  const partsDone = MEETING_PARTS.filter(p => meetingParts.includes(p.key)).length;

  const states: Record<StepId, StepState> = {
    basic: isStep1Complete ? 'done' : 'current',
    appointment: !isStep2Unlocked ? 'locked' : status === 'done' ? 'done' : 'current',
    meeting: !isStep3Unlocked ? 'locked' : allMeetingDone ? 'done' : 'current',
    outcome: !isStep4Unlocked ? 'locked' : isOutcomeDecided ? 'done' : 'current',
  };
  const whyLocked = (reason: string) => (isReadOnly ? 'Not reached yet' : reason);
  const needsAppointment = 'Unlocks once the appointment status is Completed';
  const notes: Record<StepId, string> = {
    basic: isStep1Complete ? [`+60${phoneSuffix}`, formData.prospect_email].filter(Boolean).join(', ') : 'Name and phone number are required',
    appointment: states.appointment === 'locked' ? whyLocked('Unlocks once the basic information is saved')
      : isBooked && dateInput && (!isReadOnly || prospect.appointment_date) ? `${statusLabel}, ${formatDay(dateInput)} at ${startTimeInput}`
      : statusLabel,
    meeting: states.meeting === 'locked' ? whyLocked(needsAppointment) : `${partsDone} of ${MEETING_PARTS.length} parts done`,
    outcome: states.outcome === 'locked' ? (outcome && isReadOnly ? outcome.label : whyLocked(allMeetingDone ? needsAppointment : 'Unlocks once all three meeting parts are ticked'))
      : !outcome ? 'Not decided yet'
      : formData.sales_outcome === 'successful' ? `${outcome.label}, ${money(totalAce)} ACE`
      : outcome.label,
  };

  // The current step opens by itself. Steps already open stay open, so nothing closes while someone is using it.
  const current: StepId = !isStep1Complete ? 'basic' : !isStep3Unlocked ? 'appointment' : !allMeetingDone ? 'meeting' : 'outcome';
  const [openSteps, setOpenSteps] = useState<string[]>(isReadOnly ? ['basic', 'appointment', 'meeting', 'outcome'] : [current]);
  useEffect(() => {
    setOpenSteps(prev => prev.includes(current) ? prev : [...prev, current]);
  }, [current]);

  const description = isNew ? 'Save their contact details to start. Each step unlocks the next.'
    : isReadOnly ? 'View only'
    : isAdmin && !isOwner ? `You are editing this for the agent who owns it. Agent ID: ${formData.agent_id}`
    : 'Changes are saved when you select Save and close.';

  const whatsAppButton = (
    <Button variant="outline" className="self-start" onClick={sendWhatsAppInvite} disabled={!phoneSuffix}>
      <MessageCircle aria-hidden /> Send WhatsApp invite
    </Button>
  );

  const outcomeNote = outcome && (
    <div role="status" className={cn('rounded-lg px-4 py-3', outcome.tone)}>
      {formData.sales_outcome === 'successful' && <><p className="font-semibold">Congratulations! You secured a sale of {money(totalAce)}.</p><p>Remember to ask for referrals.</p></>}
      {formData.sales_outcome === 'unsuccessful' && <><p className="font-semibold">Non-successful</p><p>Every &ldquo;No&rdquo; brings you one step closer to a &ldquo;Yes&rdquo;. Keep pushing forward!</p></>}
      {formData.sales_outcome === 'kiv' && <><p className="font-semibold">Kept in view</p><p>Patience is key. Schedule a follow-up or check in later to close this sale.</p></>}
    </div>
  );

  const productList = formData.sales_outcome === 'successful' ? (
    <ul className="flex flex-col divide-y">
      {productRows.map(row => (
        <li key={row.id} className="flex justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <span className="min-w-0 break-words">{row.productName || 'No product recorded'}</span>
          <span className="font-medium whitespace-nowrap tabular-nums">{money(row.amount || 0)}</span>
        </li>
      ))}
    </ul>
  ) : <p>{productNames || 'No product recorded'}</p>;

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      {/* Only the buttons close it, so a stray tap or Escape can't lose what was typed. */}
      <DialogContent
        className="h-[42rem] sm:max-w-2xl"
        onInteractOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
        onOpenAutoFocus={e => { if (!isNew) { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); } }}
      >
        <DialogHeader className="border-b">
          <DialogTitle className="break-words">{isNew ? 'New prospect' : formData.prospect_name}</DialogTitle>
          <DialogDescription className="break-words">{description}</DialogDescription>
        </DialogHeader>

        <DialogBody className="px-4 py-0">
          {loadError && (
            <LoadError title="The latest details didn't load" className="mt-4">
              {loadError} This is the copy from your list, so check it before you change anything.
            </LoadError>
          )}

          <Accordion type="multiple" value={openSteps} onValueChange={setOpenSteps}>
            <Step id="basic" title="Basic information" state={states.basic} note={notes.basic} keepNote={!isStep1Complete}>
              {isReadOnly ? (
                <dl className="flex flex-col gap-2">
                  <Detail label="Phone">{phoneSuffix ? `+60${phoneSuffix}` : 'Not given'}</Detail>
                  <Detail label="Email">{formData.prospect_email || 'Not given'}</Detail>
                </dl>
              ) : (
                <>
                  <Field data-invalid={!!errors.prospect_name}>
                    <FieldLabel htmlFor="prospect-name">Full name</FieldLabel>
                    <Input
                      id="prospect-name"
                      value={formData.prospect_name || ''}
                      onChange={e => {
                        const val = e.target.value;
                        if (!/\d/.test(val)) handleSave({ prospect_name: val });
                      }}
                      onBlur={() => validateStep1('prospect_name')}
                      autoComplete="off"
                      aria-invalid={!!errors.prospect_name}
                      aria-describedby={errors.prospect_name ? 'prospect-name-error' : undefined}
                    />
                    <FieldError id="prospect-name-error">{errors.prospect_name}</FieldError>
                  </Field>
                  <div className="grid items-start gap-5 sm:grid-cols-2">
                    <Field data-invalid={!!errors.prospect_phone}>
                      <FieldLabel htmlFor="prospect-phone">Phone number</FieldLabel>
                      <InputGroup>
                        <InputGroupAddon><InputGroupText>+60</InputGroupText></InputGroupAddon>
                        <InputGroupInput
                          id="prospect-phone"
                          type="tel"
                          value={phoneSuffix}
                          onChange={e => setPhoneSuffix(e.target.value.replace(/\D/g, ''))}
                          onBlur={() => validateStep1('prospect_phone')}
                          placeholder="123456789"
                          autoComplete="off"
                          aria-invalid={!!errors.prospect_phone}
                          aria-describedby={errors.prospect_phone ? 'prospect-phone-error' : undefined}
                        />
                      </InputGroup>
                      <FieldError id="prospect-phone-error">{errors.prospect_phone}</FieldError>
                    </Field>
                    <Field data-invalid={!!errors.prospect_email}>
                      <FieldLabel htmlFor="prospect-email">Email address <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                      <Input
                        id="prospect-email"
                        type="email"
                        value={formData.prospect_email || ''}
                        onChange={e => handleSave({ prospect_email: e.target.value })}
                        onBlur={() => validateStep1('prospect_email')}
                        placeholder="client@email.com"
                        autoComplete="off"
                        aria-invalid={!!errors.prospect_email}
                        aria-describedby={errors.prospect_email ? 'prospect-email-error' : undefined}
                      />
                      <FieldError id="prospect-email-error">{errors.prospect_email}</FieldError>
                    </Field>
                  </div>
                </>
              )}
            </Step>

            <Step id="appointment" title="Appointment" state={states.appointment} note={notes.appointment}>
              {isReadOnly ? (
                <dl className="flex flex-col gap-2">
                  <Detail label="Status">{statusLabel}</Detail>
                  <Detail label="Date">{prospect.appointment_date && dateInput ? formatDay(dateInput) : 'Not set'}</Detail>
                  <Detail label="Time">{prospect.appointment_start_time ? [prospect.appointment_start_time, prospect.appointment_end_time].filter(Boolean).join(' to ') : 'Not set'}</Detail>
                  <Detail label="Location">{formData.appointment_location || 'Not set'}</Detail>
                </dl>
              ) : (
                <>
                  <div className="grid grid-cols-2 items-start gap-x-3 gap-y-5 sm:grid-cols-4">
                    <Field className="col-span-2">
                      <FieldLabel htmlFor="appointment-date">Date</FieldLabel>
                      <Input
                        id="appointment-date"
                        type="date"
                        min={todayStr}
                        value={dateInput}
                        onChange={e => { setTimeNote(''); setDateInput(e.target.value); }}
                        onClick={e => (e.currentTarget as any).showPicker?.()}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="appointment-start">Start</FieldLabel>
                      <Input
                        id="appointment-start"
                        type="time"
                        min={isDateToday ? currentHm : undefined}
                        value={startTimeInput}
                        onChange={e => handleStartChange(e.target.value)}
                        aria-describedby={timeNote ? 'appointment-time-note' : undefined}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="appointment-end">End</FieldLabel>
                      <Input
                        id="appointment-end"
                        type="time"
                        min={startTimeInput}
                        value={endTimeInput}
                        onChange={e => handleEndChange(e.target.value)}
                        aria-describedby={timeNote ? 'appointment-time-note' : undefined}
                      />
                    </Field>
                    <FieldError id="appointment-time-note" className="col-span-full -mt-3">{timeNote}</FieldError>
                  </div>

                  {appointmentConflict.has && (
                    <div role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2.5 text-warning">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <p className="min-w-0 break-words">
                        <span className="font-semibold">Time overlap.</span> You already have {CONFLICT_LABEL[appointmentConflict.type] ?? 'an appointment'} then: &ldquo;{appointmentConflict.with.replace(/^Appt: /, '')}&rdquo;. You can still save this time.
                      </p>
                    </div>
                  )}

                  <Field>
                    <FieldLabel htmlFor="appointment-location">Location</FieldLabel>
                    <Input
                      id="appointment-location"
                      value={formData.appointment_location || ''}
                      onChange={e => handleSave({ appointment_location: e.target.value })}
                      placeholder="e.g. Starbucks KLCC"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="appointment-status">Status</FieldLabel>
                    <NativeSelect
                      id="appointment-status"
                      value={status}
                      onChange={e => handleSave({ appointment_status: e.target.value as any })}
                      aria-describedby="appointment-status-hint"
                    >
                      {APPOINTMENT_STATUSES.map(s => <NativeSelectOption key={s.value} value={s.value}>{s.label}</NativeSelectOption>)}
                    </NativeSelect>
                    <FieldDescription id="appointment-status-hint">Set it to Completed to unlock the sales meeting.</FieldDescription>
                  </Field>
                </>
              )}
              {whatsAppButton}
            </Step>

            <Step id="meeting" title="Sales meeting" state={states.meeting} note={notes.meeting} keepNote={!isReadOnly} readable={partsDone > 0}>
              {isReadOnly ? (
                <dl className="flex flex-col gap-2">
                  {MEETING_PARTS.map(p => <Detail key={p.key} label={p.label}>{meetingParts.includes(p.key) ? 'Done' : 'Not done'}</Detail>)}
                </dl>
              ) : (
                <div role="group" aria-label="Meeting parts" className="-my-2 flex flex-col">
                  {MEETING_PARTS.map(({ key, label }) => {
                    const checked = meetingParts.includes(key);
                    return (
                      <div key={key} className="flex items-center gap-3">
                        <Checkbox
                          id={`meeting-${key}`}
                          checked={checked}
                          onCheckedChange={() => {
                            const next = checked ? meetingParts.filter(p => p !== key) : [...meetingParts, key];
                            handleSave({ sales_parts_completed: next as ('social' | 'factFind' | 'presentation')[] });
                          }}
                        />
                        <label htmlFor={`meeting-${key}`} className="flex-1 cursor-pointer py-2.5 font-medium pointer-coarse:py-3">{label}</label>
                      </div>
                    );
                  })}
                </div>
              )}
            </Step>

            <Step id="outcome" title="Sales outcome" state={states.outcome} note={notes.outcome} readable={isOutcomeDecided}>
              {isReadOnly ? (
                <dl className="flex flex-col gap-2">
                  <Detail label="Outcome">{outcome?.label ?? 'Not decided yet'}</Detail>
                  {formData.sales_outcome === 'unsuccessful' && <Detail label="Reason">{formData.unsuccessful_reason || 'Not given'}</Detail>}
                  <Detail label="Products">{productList}</Detail>
                </dl>
              ) : isOutcomeDecided ? (
                <>
                  {outcomeNote}
                  {formData.sales_outcome === 'unsuccessful' && (
                    <Field data-invalid={reasonMissing}>
                      <FieldLabel htmlFor="fail-reason">Reason</FieldLabel>
                      <NativeSelect
                        id="fail-reason"
                        value={failReasonSelectValue}
                        onChange={e => {
                          const val = e.target.value;
                          setReasonMissing(false);
                          setFailReasonSelectValue(val);
                          if (val === 'Others') {
                            setCustomFailReason('');
                            handleSave({ unsuccessful_reason: '' });
                          } else {
                            handleSave({ unsuccessful_reason: val });
                          }
                        }}
                        aria-invalid={reasonMissing}
                        aria-describedby={reasonMissing ? 'fail-reason-error' : undefined}
                      >
                        <NativeSelectOption value="">Select a reason</NativeSelectOption>
                        {STANDARD_REASONS.map(r => <NativeSelectOption key={r} value={r}>{r}</NativeSelectOption>)}
                        <NativeSelectOption value="Others">Others (please state)</NativeSelectOption>
                      </NativeSelect>
                      {failReasonSelectValue === 'Others' && (
                        <Input
                          aria-label="Other reason"
                          placeholder="State the reason"
                          value={customFailReason}
                          onChange={e => {
                            setReasonMissing(false);
                            setCustomFailReason(e.target.value);
                            handleSave({ unsuccessful_reason: e.target.value });
                          }}
                          aria-invalid={reasonMissing}
                          aria-describedby={reasonMissing ? 'fail-reason-error' : undefined}
                        />
                      )}
                      <FieldError id="fail-reason-error">
                        {reasonMissing && "Give a reason before you save. It shows why the sale didn't go through and helps future planning."}
                      </FieldError>
                    </Field>
                  )}
                  <div className="flex flex-col gap-2">
                    <h4 className="font-medium">Products proposed</h4>
                    {productList}
                  </div>
                  <Button variant="outline" size="sm" className="self-start" onClick={handleUndo}><Undo2 aria-hidden /> Change outcome</Button>
                </>
              ) : (
                <>
                  <div role="group" aria-label="Products proposed" className="flex flex-col gap-4">
                    {productRows.map((row, index) => {
                      const n = productRows.length > 1 ? ` ${index + 1}` : '';
                      return (
                        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-3 not-first:border-t not-first:pt-4 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:not-first:border-0 sm:not-first:pt-0">
                          <Field className="col-span-2 sm:col-span-1">
                            <FieldLabel htmlFor={`product-${row.id}`}>Product{n}</FieldLabel>
                            <NativeSelect
                              id={`product-${row.id}`}
                              value={row.productName || ''}
                              onChange={e => handleProductChange(row.id!, 'productName', e.target.value)}
                              aria-invalid={outcomeError === 'product' && !row.productName}
                            >
                              <NativeSelectOption value="">Select a product</NativeSelectOption>
                              {row.productName && !PRODUCT_OPTIONS.flatMap(g => g.options).includes(row.productName) && (
                                <NativeSelectOption value={row.productName}>{row.productName}</NativeSelectOption>
                              )}
                              {PRODUCT_OPTIONS.map(grp => (
                                <NativeSelectOptGroup key={grp.label} label={grp.label}>
                                  {grp.options.map(opt => <NativeSelectOption key={opt} value={opt}>{opt}</NativeSelectOption>)}
                                </NativeSelectOptGroup>
                              ))}
                            </NativeSelect>
                          </Field>
                          <Field className={productRows.length > 1 ? undefined : 'col-span-2 sm:col-span-1'}>
                            <FieldLabel htmlFor={`amount-${row.id}`}>ACE amount{n}</FieldLabel>
                            <InputGroup>
                              <InputGroupAddon><InputGroupText>RM</InputGroupText></InputGroupAddon>
                              <InputGroupInput
                                id={`amount-${row.id}`}
                                type="number"
                                inputMode="decimal"
                                value={row.amount || ''}
                                onChange={e => handleProductChange(row.id!, 'amount', Number(e.target.value))}
                                placeholder="0"
                                className="tabular-nums"
                                aria-invalid={outcomeError === 'amount'}
                              />
                            </InputGroup>
                          </Field>
                          {productRows.length > 1 && (
                            <Button variant="ghost" size="icon" aria-label={`Remove product ${index + 1}`} onClick={() => handleRemoveProduct(row.id!)}><X aria-hidden /></Button>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Button variant="outline" size="sm" onClick={handleAddProduct}><Plus aria-hidden /> Add product</Button>
                      <p>Total ACE <span className="ml-1 text-base font-semibold tabular-nums">{money(totalAce)}</span></p>
                    </div>
                  </div>

                  <div role="group" aria-labelledby="outcome-label" className="flex flex-col gap-2 border-t pt-5">
                    <h4 id="outcome-label" className="font-medium">How did it end?</h4>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <Button variant="outline" className="max-sm:col-span-2" onClick={() => handleOutcomeChange('successful')}>Successful</Button>
                      <Button variant="outline" onClick={() => handleOutcomeChange('kiv')}>KIV</Button>
                      <Button variant="outline" onClick={() => handleOutcomeChange('unsuccessful')}>Non-successful</Button>
                    </div>
                    <FieldError>
                      {outcomeError === 'amount' && 'Total ACE must be more than RM 0 to mark this as successful.'}
                      {outcomeError === 'product' && 'Select a product for every entry first.'}
                    </FieldError>
                  </div>
                </>
              )}
            </Step>
          </Accordion>
        </DialogBody>

        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          {canDelete ? (
            <Button variant="ghost" className="-ml-3.5 text-destructive hover:text-destructive" onClick={handleDelete}><Trash2 aria-hidden /> Delete prospect</Button>
          ) : isNew ? (
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          ) : <span />}
          {isNew ? (
            <Button onClick={handleCreate} disabled={isSubmitting}>{isSubmitting && <Spinner />}{isSubmitting ? 'Saving' : 'Save and continue'}</Button>
          ) : (
            <Button onClick={handleSaveAndClose} disabled={isSubmitting}>{isSubmitting && <Spinner />}{isReadOnly ? 'Close' : isSubmitting ? 'Saving' : 'Save and close'}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ProspectCard;
