import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Mail, MessageCircle, MoreHorizontal, Pencil, Phone, SearchX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { Prospect, ProspectUpdateBody, UserRole } from '../types';
import { apiCall } from '../services/apiClient';
import { formatMoney } from '../utils/format';
import { fullPhone, localPhone } from '../utils/phone';
import { appointmentOf, MEETING_PARTS, metUpdate, noMeetingUpdate, partsCovered, prospectStep, ProspectStep, totalAce } from '../utils/prospectFlow';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { confirm } from '@/components/app/confirm';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, LoadError } from '@/components/app/states';
import { AppointmentDialog } from '../components/prospects/AppointmentDialog';
import { ContactDialog } from '../components/prospects/ContactDialog';
import { NoMeetingDialog } from '../components/prospects/NoMeetingDialog';
import { OutcomeDialog } from '../components/prospects/OutcomeDialog';
import { StageBadge, STATUS } from '../components/prospects/StageBadge';

type OpenDialog = 'contact' | 'appointment' | 'no-meeting' | 'outcome' | null;

const DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
const localDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "tomorrow", "Mon 5 Oct", or "Mon 5 Oct 2025" in another year. */
function dayWord(date: Date, now: Date): string {
  const days = Math.round((localDay(date) - localDay(now)) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return date.toLocaleDateString('en-GB', date.getFullYear() === now.getFullYear() ? DAY : { ...DAY, year: 'numeric' }).replace(',', '');
}

const longDate = (value?: string | null) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
};

/** Where the prospect is on the way to a sale. It shows progress and isn't a way to move between steps. */
const Progress: React.FC<{ prospect: Prospect; step: ProspectStep }> = ({ prospect, step }) => {
  const decided = prospect.sales_outcome === 'successful' || prospect.sales_outcome === 'unsuccessful';
  const met = step === 'met' || step === 'closed';
  const steps = [
    { label: 'Contact', done: true },
    { label: 'Appointment', done: met },
    { label: 'Meeting', done: step === 'closed' || partsCovered(prospect).length === MEETING_PARTS.length },
    { label: 'Outcome', done: decided },
  ];
  const current = steps.findIndex(s => !s.done);
  return (
    <ol aria-label="Progress" className="grid grid-cols-4 gap-2">
      {steps.map((s, i) => (
        <li key={s.label} aria-current={i === current ? 'step' : undefined} className="min-w-0">
          <span aria-hidden className={cn('block h-1.5 rounded-full', s.done ? 'bg-primary' : i === current ? 'bg-primary/35' : 'bg-border')} />
          <span className={cn('mt-2 flex items-center gap-1 text-xs sm:text-sm', i === current ? 'font-semibold' : 'text-muted-foreground')}>
            {s.done && <Check className="size-3.5 shrink-0 text-primary max-sm:hidden" aria-hidden />}
            <span className="truncate">{s.label}</span>
            <span className="sr-only">{s.done ? ', done' : i === current ? ', current' : ', not reached yet'}</span>
          </span>
        </li>
      ))}
    </ol>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-3 py-3 first:pt-0 last:pb-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </div>
);

const ProspectDetail: React.FC = () => {
  const { prospectId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, showNotification } = useAuth();
  const { prospects, users, updateProspect, deleteProspect } = useData();

  const [loaded, setLoaded] = useState<Prospect | null>(null);
  const [loadError, setLoadError] = useState<'missing' | 'failed' | null>(null);
  const [dialog, setDialog] = useState<OpenDialog>(() => (location.state?.book ? 'appointment' : null));
  const [busy, setBusy] = useState(false);
  const nextStep = useRef<HTMLHeadingElement>(null);
  const justSaved = useRef(false);

  const load = () => {
    setLoadError(null);
    apiCall<{ data: Prospect }>(`/prospects/${prospectId}`)
      .then(res => setLoaded(res.data))
      .catch((e: { status?: number }) => setLoadError(e?.status === 404 ? 'missing' : 'failed'));
  };
  useEffect(() => { setLoaded(null); load(); }, [prospectId]);

  // "Book appointment" on the list opens the form once. Coming back to this page later doesn't.
  // A layout effect, because it has to run before the form adds its own history entry.
  useLayoutEffect(() => {
    if (location.state?.book) window.history.replaceState({ ...window.history.state, usr: { ...location.state, book: undefined } }, '');
  }, []);

  // The copy from the list shows straight away. The full record replaces it when it arrives.
  const prospect = loaded?.id === prospectId ? loaded : prospects.find(p => p.id === prospectId) ?? null;

  // The list says where it was, with its filter, so this goes back to that rather than to a fresh list.
  const back = { label: 'Prospects', ...(location.state?.fromList ? { onClick: () => navigate(-1) } : { to: '/prospects' }) };

  if (!currentUser) return null;
  if (loadError === 'missing' || (loadError === 'failed' && !prospect)) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Prospect" back={back} />
        {loadError === 'failed' ? <LoadError title="This prospect didn't load" onRetry={load} /> : (
          <Card><EmptyState icon={SearchX} title="Prospect not found">They may have been deleted, or belong to an agent outside your groups.</EmptyState></Card>
        )}
      </div>
    );
  }
  if (!prospect) {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading prospect">
        <PageHeader title={<Skeleton className="h-8 w-56" />} back={back} />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }

  // The backend only lets agents and group leaders change prospects, and only their own.
  const canEdit = prospect.agent_id === currentUser.id && (currentUser.role === UserRole.AGENT || currentUser.role === UserRole.GROUP_LEADER);
  const agentName = users.find(u => u.id === prospect.agent_id)?.name;

  const step = prospectStep(prospect);
  const now = new Date();
  const appointment = appointmentOf(prospect);
  const start = appointment.date ? new Date(`${appointment.date}T${appointment.start || '00:00'}`) : null;
  const day = start ? dayWord(start, now) : '';
  const when = start ? [day.charAt(0).toUpperCase() + day.slice(1), [appointment.start, appointment.end].filter(Boolean).join(' to ')].filter(Boolean).join(', ') : '';
  const dayReached = start !== null && localDay(start) <= localDay(now);
  const started = start !== null && start <= now;
  const covered = partsCovered(prospect);
  const products = (prospect.products_sold ?? []).filter(p => p.productName || p.amount);
  const ace = totalAce(prospect);
  const phone = fullPhone(prospect.prospect_phone);

  /** One action, one save. An empty body means nothing changed. The page itself shows the result, so there is no message on top. */
  const save = async (body: ProspectUpdateBody) => {
    if (Object.keys(body).length === 0) return;
    setLoaded(await updateProspect(prospect.id, body));
    justSaved.current = true;
  };
  /** After a save the button that opened the form may be gone, so focus goes to the next step instead. */
  const focusNextStep = (e?: Event) => {
    if (!justSaved.current) return;
    justSaved.current = false;
    e?.preventDefault();
    nextStep.current?.focus();
  };
  const saveNow = async (body: ProspectUpdateBody) => {
    if (busy) return;
    setBusy(true);
    try {
      await save(body);
      requestAnimationFrame(() => focusNextStep());
    } catch {
      showNotification('Not saved', 'Check your connection and try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Delete prospect?',
      description: <><span className="font-medium break-words text-foreground">{prospect.prospect_name}</span> will be deleted. This can't be undone.</>,
      action: 'Delete prospect',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProspect(prospect.id);
      showNotification('Deleted', `${prospect.prospect_name} was deleted.`, 'success');
      navigate('/prospects', { replace: true });
    } catch {
      showNotification('Not deleted', 'Check your connection and try again.', 'error');
    }
  };

  const inviteText = `Hi ${prospect.prospect_name}, confirming our appointment for ${start ? `${longDate(appointment.date)} at ${appointment.start}` : 'our upcoming meeting'}. Location: ${appointment.location || 'TBD'}. Looking forward to discussing your financial goals!`;
  const invite = phone && (
    <Button asChild variant={dayReached ? 'outline' : 'default'}>
      <a href={`https://wa.me/60${localPhone(phone)}?text=${encodeURIComponent(inviteText)}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden /> Send WhatsApp invite</a>
    </Button>
  );
  const weMet = <Button onClick={() => saveNow(metUpdate(prospect))} disabled={busy}>{busy && <Spinner />}We met</Button>;
  const open = (name: OpenDialog, label: string, primary = false) => <Button variant={primary ? 'default' : 'outline'} onClick={() => setDialog(name)}>{label}</Button>;

  const next: Record<ProspectStep, { title: string; text?: React.ReactNode; actions: React.ReactNode; tone?: string }> = {
    new: {
      title: 'Book an appointment',
      text: 'No appointment yet.',
      actions: <>{open('appointment', 'Book appointment', true)}{open('no-meeting', 'Not now')}</>,
    },
    unconfirmed: {
      title: 'Is this appointment going ahead?',
      text: `${when} was saved, but never marked as scheduled.`,
      actions: <>{open('appointment', 'Book appointment', true)}{started && <Button variant="outline" onClick={() => saveNow(metUpdate(prospect))} disabled={busy}>We met</Button>}{open('no-meeting', 'Not now')}</>,
    },
    booked: {
      title: started ? 'What happened?' : `Meeting ${day}${appointment.start && `, ${appointment.start}`}`,
      text: started ? `${when}${appointment.location && `, ${appointment.location}`}` : appointment.location || 'No location yet.',
      actions: dayReached
        ? <>{weMet}{open('appointment', 'Reschedule')}{open('no-meeting', "Didn't happen")}{!started && invite}</>
        : <>{invite}{open('appointment', 'Reschedule')}{open('no-meeting', 'Called off')}</>,
    },
    paused: {
      title: prospect.appointment_status === 'kiv' ? 'Kept in view' : 'Declined',
      text: prospect.appointment_status === 'kiv' ? 'Book a new appointment when they are ready.' : 'They declined the appointment. You can still book a new one.',
      actions: <>{open('appointment', 'Book appointment', true)}{prospect.appointment_status === 'kiv' && <Button variant="outline" onClick={() => saveNow(noMeetingUpdate(prospect, 'declined'))} disabled={busy}>They declined</Button>}</>,
    },
    met: {
      title: covered.length ? 'How did it end?' : 'How did the meeting go?',
      text: covered.length ? `Covered so far: ${MEETING_PARTS.filter(m => covered.includes(m.key)).map(m => m.label.toLowerCase()).join(', ')}.` : 'Record what you covered and how it ended.',
      actions: open('outcome', covered.length ? 'Record the outcome' : 'Record the meeting', true),
    },
    closed: prospect.sales_outcome === 'successful' ? {
      title: `Congratulations! You secured a sale of ${formatMoney(ace)}.`, text: 'Remember to ask for referrals.', tone: 'bg-success-soft text-success', actions: open('outcome', 'Change outcome'),
    } : prospect.sales_outcome === 'kiv' ? {
      title: 'Kept in view', text: 'Check in with them later, then record how it ended.', tone: 'bg-warning-soft text-warning', actions: open('outcome', 'Change outcome'),
    } : {
      title: 'Non-successful', text: <>Every &ldquo;No&rdquo; brings you one step closer to a &ldquo;Yes&rdquo;. Keep pushing forward!</>, tone: 'bg-muted', actions: open('outcome', 'Change outcome'),
    },
  };
  const { title, text, actions, tone } = next[step];

  // The card above already says when and where a coming appointment is.
  const showAppointment = !canEdit || (step !== 'booked' && step !== 'new' && step !== 'unconfirmed');
  const appointmentWord = { kiv: 'KIV', declined: 'Declined', done: 'Completed', scheduled: 'Scheduled', rescheduled: 'Rescheduled', not_done: STATUS.appt_not_scheduled.label }[prospect.appointment_status ?? 'not_done'];
  const showRecord = showAppointment || covered.length > 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={<span className="break-words">{prospect.prospect_name}</span>}
        back={back}
        actions={
          <>
            <StageBadge prospect={prospect} />
            {canEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal aria-hidden /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setDialog('contact')}>Edit contact details</DropdownMenuItem>
                  {step === 'met' && <DropdownMenuItem onSelect={() => setDialog('appointment')}>Change appointment</DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={remove}>Delete prospect</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      {loadError === 'failed' && (
        <LoadError title="The latest details didn't load" onRetry={load}>This is the copy from your list, so check it before you change anything.</LoadError>
      )}

      <Progress prospect={prospect} step={step} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {canEdit && (
          <Card role="region" aria-labelledby="next-step" className={tone}>
            <CardContent className="flex flex-col gap-5">
              <div>
                <h2 id="next-step" ref={nextStep} tabIndex={-1} className="text-lg leading-snug font-semibold text-balance outline-none">{title}</h2>
                {text && <p className={cn('mt-1 max-w-prose break-words', !tone && 'text-muted-foreground')}>{text}</p>}
              </div>
              <div className="flex flex-wrap gap-2 text-foreground max-sm:[&>*]:grow">{actions}</div>
            </CardContent>
          </Card>
        )}

        <Card className={cn(canEdit && 'lg:col-start-2 lg:row-span-2 lg:row-start-1', !canEdit && 'lg:col-start-2 lg:row-start-1')}>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Contact</CardTitle>
            {canEdit && <CardAction><Button variant="ghost" size="sm" className="-my-1.5 -mr-2" aria-label="Edit contact details" onClick={() => setDialog('contact')}><Pencil aria-hidden /> Edit</Button></CardAction>}
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Phone">{phone ? <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 font-medium text-primary tabular-nums hover:underline pointer-coarse:py-1.5"><Phone className="size-3.5" aria-hidden />{phone}</a> : 'Not given'}</Row>
              <Row label="Email">{prospect.prospect_email ? <a href={`mailto:${prospect.prospect_email}`} className="inline-flex max-w-full items-center gap-1.5 font-medium text-primary hover:underline pointer-coarse:py-1.5"><Mail className="size-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-all">{prospect.prospect_email}</span></a> : 'Not given'}</Row>
              {!canEdit && agentName && <Row label="Agent">{agentName}</Row>}
              {longDate(prospect.created_at) && <Row label="Added">{longDate(prospect.created_at)}</Row>}
            </dl>
          </CardContent>
        </Card>

        {showRecord && (
          <Card className="lg:col-start-1">
            <CardHeader><CardTitle role="heading" aria-level={2}>{canEdit ? 'So far' : 'Details'}</CardTitle></CardHeader>
            <CardContent>
              <dl className="divide-y">
                {showAppointment && (
                  <Row label="Appointment">
                    {appointmentWord}
                    {when && <span className="block text-muted-foreground">{when}{appointment.location && `, ${appointment.location}`}</span>}
                  </Row>
                )}
                {(!canEdit || step === 'met' || step === 'closed') && (
                  <Row label="Meeting">
                    {covered.length === 0 ? 'Nothing recorded yet' : (
                      <ul className="flex flex-col gap-1">
                        {MEETING_PARTS.map(({ key, label }) => (
                          <li key={key} className={cn('flex items-center gap-2', !covered.includes(key) && 'text-muted-foreground')}>
                            {covered.includes(key) ? <Check className="size-4 text-success" aria-hidden /> : <span aria-hidden className="mx-1.5 h-px w-1 bg-current" />}
                            {label}<span className="sr-only">{covered.includes(key) ? ', done' : ', not done'}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Row>
                )}
                {(!canEdit || step === 'closed') && (
                  <Row label="Outcome">
                    {prospect.sales_outcome === 'successful' ? STATUS.successful.label : prospect.sales_outcome === 'kiv' ? STATUS.kiv.label : prospect.sales_outcome === 'unsuccessful' ? STATUS.non_successful.label : 'Not decided yet'}
                    {prospect.sales_outcome === 'unsuccessful' && <span className="block text-muted-foreground">{prospect.unsuccessful_reason || 'No reason given'}</span>}
                  </Row>
                )}
                {products.length > 0 && (
                  <Row label="Products">
                    <ul className="flex flex-col gap-1">
                      {products.map((p, i) => (
                        <li key={i} className="flex justify-between gap-4">
                          <span className="min-w-0 break-words">{p.productName || 'No product recorded'}</span>
                          {prospect.sales_outcome === 'successful' && <span className="font-medium whitespace-nowrap tabular-nums">{formatMoney(p.amount || 0)}</span>}
                        </li>
                      ))}
                    </ul>
                  </Row>
                )}
              </dl>
            </CardContent>
          </Card>
        )}
      </div>

      {canEdit && dialog === 'contact' && <ContactDialog prospect={prospect} onSave={async body => { await save(body); justSaved.current = false; }} onClose={() => setDialog(null)} />}
      {canEdit && dialog === 'appointment' && <AppointmentDialog prospect={prospect} onSave={save} onClose={() => setDialog(null)} onCloseAutoFocus={focusNextStep} />}
      {canEdit && dialog === 'no-meeting' && <NoMeetingDialog prospect={prospect} title={step === 'booked' ? "The meeting didn't happen" : 'Not meeting for now'} onSave={save} onClose={() => setDialog(null)} onCloseAutoFocus={focusNextStep} />}
      {canEdit && dialog === 'outcome' && <OutcomeDialog prospect={prospect} onSave={save} onClose={() => setDialog(null)} onCloseAutoFocus={focusNextStep} />}
    </div>
  );
};

export default ProspectDetail;
