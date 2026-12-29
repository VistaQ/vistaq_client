import { Link } from 'react-router-dom';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Archive, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Ellipsis, ExternalLink, Link as LinkIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { errorToast } from '@/components/app/errorToast';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { UserRole, Event, CoachingSession, Prospect, Group, User, TRAINING_MODE_LABELS } from '../types';
import { apiCall, retryHint, type ApiError } from '../services/apiClient';
import { useCalendarConflicts, checkConflict } from '../hooks/useCalendarConflicts';
import { ITEM_TYPE_STYLES, CANCELLED_ITEM_STYLE, CalItemType } from '../constants/tokens';
import { formChanged } from '../utils/formChanged';
import { dayLabel } from '../utils/schedule';
import { cn } from '@/lib/utils';
import { ChoiceList as SingleChoiceList } from '../components/prospects/ChoiceList';
import type { Choice } from '../components/prospects/ChoiceList';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/app/PageHeader';
import { FormDialog } from '@/components/app/FormDialog';
import { SearchInput } from '@/components/app/SearchInput';
import { Segmented } from '@/components/app/Segmented';
import { confirm } from '@/components/app/confirm';
import { EmptyState, LoadError } from '@/components/app/states';

/* ─── Unified Calendar Item ─────────────────────────────────── */
interface CalItem {
    id: string;
    /** Used in calendar exports. Appointments read "Appt: name" there. */
    title: string;
    /** Used on screen, where the kind is shown beside it. */
    name: string;
    date: string; // ISO
    /** Appointments can have a day without a time. */
    hasTime: boolean;
    type: CalItemType;
    /** Venue, training mode or appointment location. */
    subType?: string;
    endTime?: string;   // HH:MM
    link?: string;
    cancelled?: boolean;
    raw?: Event | CoachingSession | Prospect;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MAX_NAMES_IN_DAY = 3;

const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth();
/** Browsers disagree on a comma after the weekday, so it is taken out: "Wednesday 30 December 2026". */
const formatDay = (d: Date, options: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', options).replace(',', '');
const fullDate = (d: Date) => formatDay(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const countLabel = (n: number) => (n === 0 ? 'no items' : n === 1 ? '1 item' : `${n} items`);
const isUrl = (s: string) => /^https?:\/\//i.test(s);

const groupByDay = (items: CalItem[]) => {
    const days = new Map<string, CalItem[]>();
    items.forEach(item => {
        const d = new Date(item.date);
        const key = isNaN(d.getTime()) ? '' : dayKey(d);
        days.set(key, [...(days.get(key) ?? []), item]);
    });
    return days;
};

/** Start and end as shown on screen. An end equal to the start is left out. */
const timesOf = (item: CalItem): { start: string; end?: string } => {
    const d = new Date(item.date);
    if (isNaN(d.getTime())) return { start: 'Time not set' };
    if (!item.hasTime) return { start: 'Any time' };
    const start = clock(d);
    const end = item.endTime?.slice(0, 5);
    return { start, end: end && end !== start ? end : undefined };
};

const hasEnded = (item: CalItem, now: Date) => {
    const end = new Date(item.date);
    if (isNaN(end.getTime())) return false;
    if (!item.hasTime) end.setHours(23, 59, 59);
    else if (item.endTime) {
        const [h, m] = item.endTime.split(':').map(Number);
        if (!isNaN(h) && !isNaN(m)) end.setHours(h, m, 0, 0);
        // An end before the start is on the next day.
        if (end < new Date(item.date)) end.setDate(end.getDate() + 1);
    }
    return end < now;
};

const placeOf = (item: CalItem) =>
    item.subType || (item.type === 'event' && (item.raw as Event)?.type === 'Online' ? 'Online' : '');

/** In a list, a map link is shown as the site it opens. */
const shortPlace = (place: string) => {
    if (!isUrl(place)) return place;
    try { return new URL(place).hostname; } catch { return place; }
};

/** Sessions open their link once they start. Events open it any time. */
const isWaitingToStart = (item: CalItem) => item.type === 'coaching' && new Date() < new Date(item.date);

const KindMark: React.FC<{ type: CalItemType; cancelled?: boolean; className?: string }> = ({ type, cancelled, className }) => (
    <span aria-hidden className={cn('inline-block size-2 shrink-0', (cancelled ? CANCELLED_ITEM_STYLE : ITEM_TYPE_STYLES[type]).dot, className)} />
);

const Place: React.FC<{ value: string }> = ({ value }) => isUrl(value)
    ? <a href={value} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4 break-all">{value}</a>
    : <span className="wrap-break-word">{value}</span>;

/* ─── Item details ─────────────────────────────────── */
interface ItemDetailsProps {
    item: CalItem;
    onEdit?: () => void;
    onDelete?: () => void;
    groups: { id: string; name: string }[];
}

const ItemDetails: React.FC<ItemDetailsProps> = ({ item, onEdit, onDelete, groups }) => {
    const d = new Date(item.date);
    const valid = !isNaN(d.getTime());
    const evt = item.type === 'event' ? (item.raw as Event) : null;
    const session = item.type === 'coaching' ? (item.raw as CoachingSession) : null;
    const prospect = item.type === 'appointment' ? (item.raw as Prospect) : null;

    // ── Add to Calendar helpers (all item types) ────────────
    const [copied, setCopied] = useState(false);
    const formatICSDate = (iso: string) => iso.replace(/[-:.]/g, '').slice(0, 15) + 'Z';

    // Resolve title / start / end / location for any item type
    const calTitle = item.type === 'event'
        ? (evt?.event_title || item.title)
        : item.title;
    const calStartISO = item.type === 'event'
        ? (evt?.start_date || item.date)
        : (session?.start_date || item.date);
    const calEndISO = item.type === 'event'
        ? (evt?.end_date || calStartISO)
        : item.type === 'coaching'
            ? (session?.end_date || calStartISO)
            : calStartISO;
    const calDescription = item.type === 'event'
        ? (evt?.description || '')
        : item.type === 'coaching'
            ? (session?.description || '')
            : (prospect ? `Appointment with ${prospect.prospect_name}` : '');
    const calLocation = item.type === 'event'
        ? (evt?.venue || evt?.meeting_link || '')
        : item.type === 'coaching'
            ? (session?.link || '')
            : (prospect?.appointment_location || '');

    const googleUrl = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
        + `&text=${encodeURIComponent(calTitle)}`
        + `&dates=${formatICSDate(calStartISO)}/${formatICSDate(calEndISO)}`
        + `&details=${encodeURIComponent(calDescription)}`
        + `&location=${encodeURIComponent(calLocation)}`;

    const outlookUrl = 'https://outlook.live.com/calendar/0/deeplink/compose'
        + `?subject=${encodeURIComponent(calTitle)}`
        + `&startdt=${calStartISO}&enddt=${calEndISO}`
        + `&body=${encodeURIComponent(calDescription)}`
        + `&location=${encodeURIComponent(calLocation)}`;

    const downloadICS = () => {
        const ics = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VistaQ//EN',
            'BEGIN:VEVENT',
            `SUMMARY:${calTitle}`,
            `DTSTART:${formatICSDate(calStartISO)}`,
            `DTEND:${formatICSDate(calEndISO)}`,
            `DESCRIPTION:${calDescription.replace(/\n/g, '\\n')}`,
            `LOCATION:${calLocation}`,
            'END:VEVENT', 'END:VCALENDAR',
        ].join('\r\n');
        const blob = new Blob([ics], { type: 'text/calendar' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${calTitle.replace(/\s+/g, '_')}.ics`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    // Public link only makes sense for events; for others just copy the app URL
    const publicUrl = item.type === 'event'
        ? `${window.location.origin}/event/${evt?.id || item.id.replace('evt_', '')}`
        : window.location.href;
    // The public page opens only public events that aren't cancelled.
    const canCopyLink = !evt || (evt.visibility === 'public' && !item.cancelled);
    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(publicUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error("The link wasn't copied", { description: publicUrl });
        }
    };

    const times = timesOf(item);
    const place = placeOf(item);
    const sharedWith = evt?.groupIds
        ? (evt.groupNames && evt.groupNames.length > 0)
            ? evt.groupNames.join(', ')
            : evt.groupIds.map(id => groups.find(g => g.id === id)?.name).filter(Boolean).join(', ')
        : '';

    return (
        <>
            <DialogHeader>
                <DialogTitle className="wrap-break-word">{item.name}</DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2">
                    <KindMark type={item.type} cancelled={item.cancelled} />
                    {ITEM_TYPE_STYLES[item.type].label}
                    {item.cancelled && <Badge variant="destructive">Cancelled</Badge>}
                    {evt?.status === 'completed' && <Badge variant="success">Completed</Badge>}
                </DialogDescription>
            </DialogHeader>

            <DialogBody className="flex flex-col gap-5">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3">
                    <dt className="text-muted-foreground">When</dt>
                    <dd>
                        <span className="font-medium">{valid ? fullDate(d) : 'Date not set'}</span>
                        {valid && <span className="block tabular-nums">{times.start}{times.end && ` – ${times.end}`}</span>}
                    </dd>
                    {place && <><dt className="text-muted-foreground">Where</dt><dd><Place value={place} /></dd></>}
                    {session?.created_by_name && <><dt className="text-muted-foreground">Organiser</dt><dd className="wrap-break-word">{session.created_by_name}</dd></>}
                    {sharedWith && <><dt className="text-muted-foreground">Shared with</dt><dd className="wrap-break-word">{sharedWith}</dd></>}
                </dl>

                {item.link && !item.cancelled && (
                    <Button asChild className="w-full">
                        {item.type === 'coaching'
                            ? <Link to="/coaching">Join from Coaching</Link>
                            : <a href={item.link} target="_blank" rel="noreferrer">Join now <ExternalLink aria-hidden /></a>}
                    </Button>
                )}

                {prospect && <Button asChild className="w-full"><Link to={`/prospects/${prospect.id}`}>Open prospect</Link></Button>}

                {evt?.description && <p className="leading-relaxed whitespace-pre-line text-muted-foreground wrap-break-word">{evt.description}</p>}

                <div className="flex flex-wrap gap-2">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm"><CalendarPlus aria-hidden /> Add to calendar</Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-52">
                            <DropdownMenuItem asChild><a href={googleUrl} target="_blank" rel="noopener noreferrer">Google Calendar</a></DropdownMenuItem>
                            <DropdownMenuItem onSelect={downloadICS}>Apple or Outlook (.ics)</DropdownMenuItem>
                            <DropdownMenuItem asChild><a href={outlookUrl} target="_blank" rel="noopener noreferrer">Outlook on the web</a></DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                    {canCopyLink && (
                        <Button variant="outline" size="sm" onClick={copyLink}>
                            {copied ? <Check aria-hidden /> : <LinkIcon aria-hidden />}
                            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
                        </Button>
                    )}
                </div>
            </DialogBody>

            {(onEdit || onDelete) && (
                <DialogFooter>
                    {onDelete && <Button variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={onDelete}>Delete event</Button>}
                    {onEdit && <Button variant="outline" onClick={onEdit}>Edit event</Button>}
                </DialogFooter>
            )}
        </>
    );
};

/* ─── One item in a list ───────────────────────────────────── */
interface ItemRowProps {
    item: CalItem;
    onOpen: (item: CalItem) => void;
    onEdit?: (item: CalItem) => void;
    onDelete?: (item: CalItem) => void;
}

const ItemRow: React.FC<ItemRowProps> = ({ item, onOpen, onEdit, onDelete }) => {
    const times = timesOf(item);
    const place = placeOf(item);

    return (
        <li className="relative flex items-start gap-3 py-3">
            <span className="w-11 shrink-0 text-sm tabular-nums">
                {times.start}
                {times.end && <span className="block text-muted-foreground"><span className="sr-only"> to </span>{times.end}</span>}
            </span>
            <div className="min-w-0 flex-1">
                {/* The whole row opens the item; Join and the menu sit above it. */}
                <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => onOpen(item)}
                    className={cn(
                        'block w-full text-left text-sm font-medium outline-none wrap-break-word after:absolute after:inset-x-0 after:inset-y-1 after:rounded-lg hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50',
                        item.cancelled && 'text-muted-foreground line-through',
                    )}
                >
                    {item.name}
                </button>
                <p className="mt-0.5 flex items-start gap-2 text-sm text-muted-foreground">
                    <KindMark type={item.type} cancelled={item.cancelled} className="mt-1.5" />
                    <span className="line-clamp-2 min-w-0 wrap-break-word">
                        {item.cancelled && <span className="font-medium text-destructive">Cancelled · </span>}
                        {ITEM_TYPE_STYLES[item.type].label}
                        {place && ` · ${shortPlace(place)}`}
                    </span>
                </p>
            </div>
            {/* Once it is over, the link is still in the item's details. */}
            {item.link && !item.cancelled && !isWaitingToStart(item) && !hasEnded(item, new Date()) && (
                <Button asChild variant="outline" size="sm" className="relative z-10">
                    {/* Joining coaching from its own page is what records attendance. */}
                    {item.type === 'coaching'
                        ? <Link to="/coaching">Join<span className="sr-only"> {item.name} from Coaching</span></Link>
                        : <a href={item.link} target="_blank" rel="noreferrer">Join<span className="sr-only"> {item.name}</span></a>}
                </Button>
            )}
            {(onEdit || onDelete) && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Edit or delete ${item.name}`}><Ellipsis aria-hidden /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                        {onEdit && <DropdownMenuItem onSelect={() => onEdit(item)}><Pencil aria-hidden /> Edit event</DropdownMenuItem>}
                        {onDelete && <DropdownMenuItem variant="destructive" onSelect={() => onDelete(item)}><Trash2 aria-hidden /> Delete event</DropdownMenuItem>}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </li>
    );
};

/* ─── Month and the selected day ──────────────────────────────────────── */
interface MonthViewProps {
    items: CalItem[];
    kinds: CalItemType[];
    isAdmin: boolean;
    includeArchived: boolean;
    loading: boolean;
    failed: boolean;
    onOpen: (item: CalItem) => void;
}

const MonthView: React.FC<MonthViewProps> = ({ items, kinds, isAdmin, includeArchived, loading, failed, onOpen }) => {
    const today = new Date();
    const titleId = useId();
    const dayTitleId = useId();
    const gridRef = useRef<HTMLDivElement>(null);

    // The month on screen is always the month of the selected day.
    const [selected, setSelected] = useState(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()));
    const days = useMemo(() => groupByDay(items), [items]);

    const firstMonth = monthIndex(includeArchived && isAdmin
        ? new Date(today.getFullYear() - 5, 0, 1)
        : new Date(today.getFullYear(), today.getMonth() - 3, 1));
    const lastMonth = items.reduce((latest, item) => {
        const d = new Date(item.date);
        return isNaN(d.getTime()) ? latest : Math.max(latest, monthIndex(d));
    }, monthIndex(today));

    const viewYear = selected.getFullYear();
    const viewMonth = selected.getMonth();
    const canGoPrev = monthIndex(selected) > firstMonth;
    const canGoNext = monthIndex(selected) < lastMonth;

    /** Lands on today, else on the first day with something on, else on the 1st. */
    const goToMonth = (delta: number) => {
        const first = new Date(viewYear, viewMonth + delta, 1);
        if (monthIndex(first) === monthIndex(today)) { setSelected(new Date(today.getFullYear(), today.getMonth(), today.getDate())); return; }
        const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const dates = Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
        setSelected(dates.find(d => days.has(dayKey(d))) ?? first);
    };

    /** Arrow keys move by day and week, Home and End within the week, Page Up and Page Down by month. */
    const handleGridKey = (e: React.KeyboardEvent) => {
        const day = selected.getDate();
        const by = (n: number) => new Date(viewYear, viewMonth, day + n);
        const inMonth = (delta: number) => {
            const lastDay = new Date(viewYear, viewMonth + delta + 1, 0).getDate();
            return new Date(viewYear, viewMonth + delta, Math.min(day, lastDay));
        };
        const moves: Record<string, () => Date> = {
            ArrowLeft: () => by(-1), ArrowRight: () => by(1), ArrowUp: () => by(-7), ArrowDown: () => by(7),
            Home: () => by(-selected.getDay()), End: () => by(6 - selected.getDay()),
            PageUp: () => inMonth(-1), PageDown: () => inMonth(1),
        };
        const move = moves[e.key];
        if (!move) return;
        e.preventDefault();
        const next = move();
        if (monthIndex(next) < firstMonth || monthIndex(next) > lastMonth) return;
        flushSync(() => setSelected(next));
        gridRef.current?.querySelector<HTMLElement>('button[tabindex="0"]')?.focus();
    };

    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (Date | null)[] = [
        ...Array(firstDay).fill(null),
        ...Array.from({ length: daysInMonth }, (_, i) => new Date(viewYear, viewMonth, i + 1))
    ];
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

    const selectedItems = days.get(dayKey(selected)) ?? [];
    const near = isSameDay(selected, today) ? 'Today' : isSameDay(selected, new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)) ? 'Tomorrow' : '';
    const known = !loading && !failed;
    const dayNote = [near, selectedItems.length > 0 ? countLabel(selectedItems.length) : ''].filter(Boolean).join(', ');

    return (
        <div className="grid items-start gap-6 md:grid-cols-[21rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_16rem]">
            <Card className="gap-0 py-0">
                <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-4">
                    <h2 id={titleId} aria-live="polite" className="text-base font-semibold">{selected.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
                    <div className="flex items-center gap-1">
                        <Button variant="outline" size="sm" className="mr-1" onClick={() => setSelected(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}>Today</Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Previous month" disabled={!canGoPrev} onClick={() => goToMonth(-1)}><ChevronLeft aria-hidden /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label="Next month" disabled={!canGoNext} onClick={() => goToMonth(1)}><ChevronRight aria-hidden /></Button>
                    </div>
                </div>

                <div role="grid" aria-labelledby={titleId} ref={gridRef} onKeyDown={handleGridKey} className="px-2 pb-2 lg:px-0 lg:pb-0">
                    <div role="row" className="grid grid-cols-7">
                        {WEEKDAYS.map(name => (
                            <div key={name} role="columnheader" aria-label={name} className="py-1.5 text-center text-xs font-medium text-muted-foreground lg:px-2.5 lg:text-left">{name.slice(0, 3)}</div>
                        ))}
                    </div>
                    {weeks.map((week, w) => (
                        <div key={w} role="row" className="grid grid-cols-7 lg:border-t">
                            {week.map((date, i) => {
                                if (!date) return <div key={i} role="gridcell" className="lg:border-l lg:bg-muted/60 lg:first:border-l-0" />;
                                const dayItems = days.get(dayKey(date)) ?? [];
                                const isToday = isSameDay(date, today);
                                const isSelected = isSameDay(date, selected);
                                const more = dayItems.length - MAX_NAMES_IN_DAY;
                                return (
                                    <div
                                        key={i}
                                        role="gridcell"
                                        aria-selected={isSelected}
                                        className={cn(
                                            'relative flex min-h-13 min-w-0 flex-col items-center gap-1 rounded-lg py-1 transition-colors hover:bg-muted lg:min-h-27 lg:items-stretch lg:rounded-none lg:border-l lg:p-1.5 lg:pr-0.5 lg:first:border-l-0',
                                            isSelected && 'lg:bg-secondary lg:hover:bg-secondary',
                                        )}
                                    >
                                        {/* The button covers the whole day. */}
                                        <button
                                            type="button"
                                            tabIndex={isSelected ? 0 : -1}
                                            aria-current={isToday ? 'date' : undefined}
                                            aria-label={[fullDate(date), ...(dayItems.length > 0 || known ? [countLabel(dayItems.length)] : [])].join(', ')}
                                            onClick={() => setSelected(date)}
                                            className={cn(
                                                'grid size-7 shrink-0 place-items-center rounded-full text-sm tabular-nums outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/60 focus-visible:after:ring-inset lg:after:rounded-none',
                                                isToday && 'font-semibold text-primary ring-1 ring-primary ring-inset',
                                                isSelected && 'bg-primary font-semibold text-primary-foreground',
                                            )}
                                        >
                                            {date.getDate()}
                                        </button>

                                        {/* Phones and tablets: marks, because names don't fit. */}
                                        <span aria-hidden className="flex h-3 items-center gap-1 lg:hidden">
                                            {dayItems.slice(0, MAX_NAMES_IN_DAY).map(item => <KindMark key={item.id} type={item.type} cancelled={item.cancelled} className="size-1.5" />)}
                                            {more > 0 && <span className="text-xs leading-none text-muted-foreground">+{more}</span>}
                                        </span>

                                        {/* Desktop: names. Each is a shortcut for the mouse; keyboards and screen readers use the day's list, which has the same items as buttons. */}
                                        <span aria-hidden className="pointer-events-none relative z-10 hidden flex-col gap-1 pl-1 text-xs leading-4 lg:flex">
                                            {dayItems.slice(0, MAX_NAMES_IN_DAY).map(item => (
                                                <span key={item.id} data-item={item.id} title={item.name} onClick={() => { setSelected(date); onOpen(item); }} className="pointer-events-auto flex cursor-pointer items-start gap-1 hover:underline">
                                                    <KindMark type={item.type} cancelled={item.cancelled} className="mt-1.25 size-1.5" />
                                                    <span className={cn('min-w-0 wrap-break-word', more > -1 ? 'line-clamp-2' : 'line-clamp-3', item.cancelled && 'text-muted-foreground line-through')}>{item.name}</span>
                                                </span>
                                            ))}
                                            {more > 0 && <span className="text-muted-foreground">+{more} more</span>}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>

                <ul aria-label="Key" className="flex flex-wrap gap-x-4 gap-y-1.5 border-t px-4 py-3 text-xs text-muted-foreground">
                    {kinds.map(kind => <li key={kind} className="flex items-center gap-1.5"><KindMark type={kind} />{ITEM_TYPE_STYLES[kind].label}</li>)}
                    <li className="flex items-center gap-1.5"><KindMark type="event" cancelled />{CANCELLED_ITEM_STYLE.label}</li>
                </ul>
            </Card>

            <Card role="region" aria-labelledby={dayTitleId} className="gap-1 lg:sticky lg:top-8">
                <CardHeader>
                    <CardTitle id={dayTitleId} role="heading" aria-level={2}>
                        {formatDay(selected, { weekday: 'long', day: 'numeric', month: 'long', ...(viewYear !== today.getFullYear() ? { year: 'numeric' } : {}) })}
                    </CardTitle>
                    {dayNote && <CardDescription>{dayNote}</CardDescription>}
                </CardHeader>
                <CardContent>
                    {selectedItems.length > 0 ? (
                        <ul className="divide-y">{selectedItems.map(item => <ItemRow key={item.id} item={item} onOpen={onOpen} />)}</ul>
                    ) : loading ? (
                        <div className="flex flex-col gap-3 pt-3"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>
                    ) : (
                        <p className="pt-2 pb-1 text-sm text-muted-foreground">{failed ? 'Some of your calendar is missing, so this day may not be free.' : 'Nothing scheduled.'}</p>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

/* ─── List of everything ──────────────────────────────────────── */
interface ListViewProps {
    items: CalItem[];
    loading: boolean;
    failed: boolean;
    canEdit: (item: CalItem) => boolean;
    onOpen: (item: CalItem) => void;
    onEdit: (item: CalItem) => void;
    onDelete: (item: CalItem) => void;
}

const ListView: React.FC<ListViewProps> = ({ items, loading, failed, canEdit, onOpen, onEdit, onDelete }) => {
    const now = new Date();

    if (items.length === 0) {
        if (loading) return <Card><CardContent className="flex flex-col gap-3">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-14 w-full" />)}</CardContent></Card>;
        if (failed) return null;
        return <Card><EmptyState icon={CalendarDays} title="Nothing in your calendar">Appointments, coaching sessions and events show here.</EmptyState></Card>;
    }

    const upcoming = [...groupByDay(items.filter(i => !hasEnded(i, now))).entries()];
    const earlier = [...groupByDay(items.filter(i => hasEnded(i, now))).entries()].reverse();

    const daySections = (days: [string, CalItem[]][], relative: boolean) => (
        <Card className="gap-0 divide-y py-0">
            {days.map(([key, dayItems]) => {
                const d = new Date(dayItems[0].date);
                const date = key ? formatDay(d, { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }) : 'Date not set';
                const label = key && relative ? dayLabel(d, now) : '';
                const isNear = label === 'Today' || label === 'Tomorrow';
                return (
                    <section key={key || 'none'} className="px-4 pt-3 pb-1 md:grid md:grid-cols-[9rem_minmax(0,1fr)] md:gap-4 md:pt-1">
                        <h3 className="flex gap-2 text-sm font-semibold md:flex-col md:gap-0 md:pt-3">
                            {isNear ? <>{label} <span className="font-normal text-muted-foreground">{date}</span></> : date}
                        </h3>
                        <ul className="divide-y">
                            {dayItems.map(item => (
                                <ItemRow key={item.id} item={item} onOpen={onOpen} onEdit={canEdit(item) ? onEdit : undefined} onDelete={canEdit(item) ? onDelete : undefined} />
                            ))}
                        </ul>
                    </section>
                );
            })}
        </Card>
    );

    return (
        <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">Upcoming</h2>
                {upcoming.length > 0 ? daySections(upcoming, true) : <p className="text-sm text-muted-foreground">Nothing coming up.</p>}
            </section>
            {earlier.length > 0 && (
                <section className="flex flex-col gap-3">
                    <h2 className="text-base font-semibold">Earlier</h2>
                    {daySections(earlier, false)}
                </section>
            )}
        </div>
    );
};

/* ─── Create or edit an event ──────────────────────────────────────── */
const EMPTY_FORM = {
    eventTitle: '',
    description: '',
    date: '',
    startTime: '',
    endTime: '',
    eventType: 'online' as 'online' | 'face-to-face',
    venue: '',
    meetingLink: '',
    groupIds: [] as string[],
    targetAgentIds: [] as string[],
    allGroups: false,
    allAgents: false,
    status: 'upcoming' as 'upcoming' | 'completed' | 'cancelled',
    visibility: 'private' as 'private' | 'public',
};
type EventForm = typeof EMPTY_FORM;

const VISIBILITY: Choice<EventForm['visibility']>[] = [
    { value: 'private', label: 'Private', hint: 'Shown only in VistaQ, to the people you choose.' },
    { value: 'public', label: 'Public', hint: "Anyone with its link can also open it without signing in, and sees any meeting link. Copy the link from the event's details." },
];
type FormErrors = Partial<Record<'eventTitle' | 'date' | 'startTime' | 'meetingLink' | 'venue' | 'description' | 'audience', string>>;

const Required = () => <span aria-hidden className="-ml-1 text-destructive">*</span>;

/** A list of people or groups to tick. */
const ChoiceList: React.FC<{ label: string; options: { id: string; name: string; hint?: string }[]; chosen: string[]; onToggle: (id: string) => void; empty: string }> = ({ label, options, chosen, onToggle, empty }) => {
    const id = useId();
    if (options.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
    return (
        <div role="group" aria-label={label} className="grid max-h-60 overflow-y-auto rounded-lg border p-1 sm:grid-cols-2">
            {options.map(o => (
                <label key={o.id} htmlFor={`${id}-${o.id}`} className="flex min-h-9 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-muted pointer-coarse:min-h-11">
                    <Checkbox id={`${id}-${o.id}`} className="mt-0.5" checked={chosen.includes(o.id)} onCheckedChange={() => onToggle(o.id)} />
                    <span className="min-w-0">
                        <span className="block wrap-break-word">{o.name}</span>
                        {o.hint && <span className="block text-xs text-muted-foreground wrap-break-word">{o.hint}</span>}
                    </span>
                </label>
            ))}
        </div>
    );
};

/* ─── Main Page ──────────────────────────────────────────── */
const Calendar: React.FC<{ currentUser: User }> = ({ currentUser }) => {
    const {
        addEvent, deleteEvent, updateEvent, getEventsForUser, isLoadingEvents, eventsError, refetchEvents,
        coachingSessions, isLoadingCoaching, coachingError, refetchCoachingSessions,
        prospects, isLoadingProspects, prospectsError, refetchProspects,
    } = useData();
    const { occupiedSlots } = useCalendarConflicts();

    const [groups, setGroups] = useState<Group[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [audience, setAudience] = useState<'loading' | 'ready' | 'failed'>('loading');
    const [audienceError, setAudienceError] = useState<ApiError | null>(null);

    const loadAudience = () => {
        setAudience('loading');
        Promise.all([
            apiCall('/groups').then(res => setGroups(Array.isArray(res.data) ? res.data : [])),
            apiCall('/users').then(res => setUsers(Array.isArray(res.data) ? res.data : [])),
        ]).then(() => setAudience('ready')).catch(e => { setAudienceError(e); setAudience('failed'); });
    };

    useEffect(() => {
        refetchEvents();
        refetchCoachingSessions();
        loadAudience();
    }, []);

    const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
    const [showArchived, setShowArchived] = useState(false);

    // The item stays set while its dialog fades out.
    const [detailItem, setDetailItem] = useState<CalItem | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    // Editing from the details closes them, and their Edit button with them. Focus then goes back to what opened the details.
    const openedFrom = useRef<Element | null>(null);
    const openDetail = (item: CalItem) => { openedFrom.current = document.activeElement; setDetailItem(item); setIsDetailOpen(true); };

    const [isEventModalOpen, setIsEventModalOpen] = useState(false);
    const [editingEvent, setEditingEvent] = useState<Event | null>(null);
    const [formData, setFormData] = useState<EventForm>(EMPTY_FORM);
    const [openedWith, setOpenedWith] = useState<EventForm>(EMPTY_FORM);
    const [errors, setErrors] = useState<FormErrors>({});
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);
    const [conflictWarning, setConflictWarning] = useState<string | null>(null);
    const [agentSearch, setAgentSearch] = useState('');

    const isAdmin = currentUser.role === UserRole.ADMIN;
    const isManagementOnly =
        isAdmin ||
        currentUser.role === UserRole.MASTER_TRAINER ||
        currentUser.role === UserRole.TRAINER;

    const isAgent = currentUser.role === UserRole.AGENT;
    const isGroupLeader = currentUser.role === UserRole.GROUP_LEADER;
    const canManageEvents = isManagementOnly || isGroupLeader || isAgent;

    // --- Build unified CalItem list ---
    const calItems = useMemo((): CalItem[] => {
        const result: CalItem[] = [];

        // 1. Events & Meetings (all roles)
        const myEvents = getEventsForUser(currentUser);
        myEvents.forEach(e => {
            result.push({
                id: `evt_${e.id}`,
                title: e.event_title,
                name: e.event_title,
                date: e.start_date,
                hasTime: true,
                type: 'event',
                subType: e.venue || undefined,
                endTime: e.end_date ? new Date(e.end_date).toTimeString().slice(0, 5) : undefined,
                link: e.meeting_link || undefined,
                cancelled: e.status === 'cancelled',
                raw: e,
            });
        });

        // 2. Coaching Sessions (RLS-scoped from API)
        coachingSessions.forEach(s => {
            result.push({
                id: `coaching_${s.id}`,
                title: s.title,
                name: s.title,
                date: s.start_date,
                hasTime: true,
                type: 'coaching',
                subType: TRAINING_MODE_LABELS[s.training_mode],
                endTime: s.end_date ? new Date(s.end_date).toTimeString().slice(0, 5) : undefined,
                link: s.training_mode === 'online' ? s.link : undefined,
                cancelled: s.status === 'cancelled',
                raw: s,
            });
        });

        // 3. Prospect Appointments (Agents & Group Leaders only)
        if (!isManagementOnly) {
            const myProspects = prospects.filter(p => p.agent_id === currentUser.id);
            myProspects.forEach(p => {
                if (!p.appointment_date) return;
                // Show all non-declined/non-completed appointments on the calendar
                if (
                    p.appointment_status === 'declined' ||
                    p.appointment_status === 'done' ||
                    p.appointment_status === 'kiv'
                ) return;
                const apptDate = new Date(p.appointment_date);
                if (isNaN(apptDate.getTime())) return;

                // Apply time part so the item shows the correct time
                if (p.appointment_start_time) {
                    const [h, m] = p.appointment_start_time.split(':').map(Number);
                    apptDate.setHours(h, m, 0, 0);
                }

                result.push({
                    id: `appt_${p.id}`,
                    title: `Appt: ${p.prospect_name}`,
                    name: p.prospect_name ?? 'Appointment',
                    date: apptDate.toISOString(),
                    hasTime: Boolean(p.appointment_start_time),
                    type: 'appointment',
                    subType: p.appointment_location || undefined,
                    endTime: p.appointment_end_time || undefined,
                    raw: p,
                });
            });
        }

        return result;
    }, [currentUser, prospects, showArchived, getEventsForUser, coachingSessions]);

    const sortedItems = [...calItems].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const loading = isLoadingEvents || isLoadingCoaching || (!isManagementOnly && isLoadingProspects);
    const loadErrors = [eventsError, coachingError, isManagementOnly ? null : prospectsError];
    const missing = [
        ...(eventsError ? ['events'] : []),
        ...(coachingError ? ['coaching sessions'] : []),
        ...(!isManagementOnly && prospectsError ? ['appointments'] : []),
    ];

    // Groups available to target for event creation — backend RLS already scopes the response
    let targetableGroups = groups;
    if (isGroupLeader) {
        targetableGroups = groups.filter(g => g.id === currentUser.group_id);
    } else if (!isAdmin && currentUser.role !== UserRole.MASTER_TRAINER && currentUser.role !== UserRole.TRAINER) {
        targetableGroups = [];
    }

    const matchesSearch = (u: User) => !agentSearch || Boolean(u.name?.toLowerCase().includes(agentSearch.toLowerCase()));
    const selectableAgents = users.filter(u => {
        if (u.role !== UserRole.AGENT && u.role !== UserRole.GROUP_LEADER) return false;
        if (!matchesSearch(u)) return false;
        if (isGroupLeader) return u.group_id === currentUser.group_id && u.id !== currentUser.id;
        if (isAdmin || currentUser.role === UserRole.MASTER_TRAINER) return true;
        return targetableGroups.some(g => g.id === u.group_id);
    });

    // Event CRUD handlers
    const change = (patch: Partial<EventForm>) => {
        setFormData(prev => ({ ...prev, ...patch }));
        setErrors(prev => ({ ...prev, ...Object.fromEntries(Object.keys(patch).map(k => [k, undefined])) }));
    };
    const changeAudience = (patch: (prev: EventForm) => Partial<EventForm>) => {
        setFormData(prev => ({ ...prev, ...patch(prev) }));
        setErrors(prev => ({ ...prev, audience: undefined }));
    };
    const toggled = (ids: string[], id: string) => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];

    const handleEventStartTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newStart = e.target.value;
        setConflictWarning(null);
        if (newStart) {
            const [h, m] = newStart.split(':').map(Number);
            const endH = (h + 1) % 24;
            const autoEnd = `${endH.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
            change({ startTime: newStart, endTime: autoEnd });
        } else {
            change({ startTime: newStart });
        }
    };

    const handleOpenEventModal = (item?: CalItem) => {
        if (!isDetailOpen) openedFrom.current = document.activeElement;
        let form: EventForm;
        if (item && item.type === 'event') {
            const evt = item.raw as Event;
            const d = new Date(evt.start_date);
            // Local day, to match the local times below. The UTC day is the day before for early events in Malaysia.
            const dateStr = !isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
            const startTimeStr = !isNaN(d.getTime()) ? d.toTimeString().slice(0, 5) : '';
            let endTimeStr = '';
            if (evt.end_date) {
                endTimeStr = new Date(evt.end_date).toTimeString().slice(0, 5);
            } else if (!isNaN(d.getTime())) {
                const endH = (d.getHours() + 1) % 24;
                endTimeStr = `${endH.toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
            }
            const groupIds = evt.groupIds || [];
            setEditingEvent(evt);
            form = { eventTitle: evt.event_title, description: evt.description || '', date: dateStr, startTime: startTimeStr, endTime: endTimeStr, eventType: evt.type === 'Online' ? 'online' : 'face-to-face', venue: evt.venue || '', meetingLink: evt.meeting_link || '', groupIds, targetAgentIds: evt.agentIds || [], allGroups: false, allAgents: isGroupLeader && groupIds.length > 0, status: (evt.status || 'upcoming') as EventForm['status'], visibility: evt.visibility === 'public' ? 'public' : 'private' };
        } else {
            setEditingEvent(null);
            // A leader's event goes to their whole group unless they untick it, so the box starts ticked.
            const initialGroups = (isGroupLeader && currentUser.group_id) ? [currentUser.group_id] : [];
            form = { ...EMPTY_FORM, groupIds: initialGroups, allAgents: initialGroups.length > 0 };
        }
        setFormData(form);
        setOpenedWith(form);
        setErrors({});
        setSaveError('');
        setConflictWarning(null);
        setAgentSearch('');
        setIsEventModalOpen(true);
        setIsDetailOpen(false);
    };

    const handleSaveEvent = async () => {
        const isAgentPersonal = isAgent;
        const found: FormErrors = {};
        if (!formData.eventTitle) found.eventTitle = 'Enter a title.';
        if (!formData.date) found.date = 'Choose a date.';
        if (!formData.startTime) found.startTime = 'Choose a start time.';
        if (formData.eventType === 'online' && !formData.meetingLink) found.meetingLink = 'Enter the meeting link.';
        if (formData.eventType === 'face-to-face' && !formData.venue) found.venue = 'Enter a venue or a map link.';
        if (!formData.description) found.description = 'Enter a description.';
        if (!isAgentPersonal && formData.groupIds.length === 0 && formData.targetAgentIds.length === 0) {
            found.audience = isGroupLeader ? 'Choose your group or at least one agent.' : 'Choose at least one group or agent.';
        }
        const firstError = Object.keys(found)[0];
        if (firstError) {
            setErrors(found);
            document.getElementById(`event-${firstError}`)?.focus();
            return;
        }
        // ── Conflict Check — warning only, does NOT block creation ────
        const { hasConflict, conflictWith } = checkConflict(
            occupiedSlots,
            formData.date,
            formData.startTime,
            formData.endTime || formData.startTime,
            editingEvent ? editingEvent.event_title : undefined
        );
        if (hasConflict && !conflictWarning) {
            // First attempt — surface the warning and stop here.
            // Second call (conflictWarning already set) proceeds through.
            setConflictWarning(`This time overlaps with "${conflictWith}". Change the time, or save it anyway.`);
            return;
        }
        setSaveError('');
        // ──────────────────────────────────────────────────────────────

        // The API refuses a start in the past, so an event that has begun is sent without its times unless they changed.
        const keepTimes = editingEvent !== null
            && new Date(editingEvent.start_date) < new Date()
            && formData.date === openedWith.date && formData.startTime === openedWith.startTime && formData.endTime === openedWith.endTime;
        // It also refuses an empty list of groups when updating.
        const neverHadGroups = editingEvent !== null && formData.groupIds.length === 0 && openedWith.groupIds.length === 0;

        const eventData = {
            event_title: formData.eventTitle,
            description: formData.description,
            date: keepTimes ? undefined : formData.date,
            startTime: keepTimes ? undefined : formData.startTime || undefined,
            endTime: keepTimes ? undefined : formData.endTime || undefined,
            type: (formData.eventType === 'online' ? 'Online' : 'Face to Face') as 'Online' | 'Face to Face',
            venue: formData.eventType === 'face-to-face' ? formData.venue : undefined,
            meeting_link: formData.eventType === 'online' ? formData.meetingLink : undefined,
            groupIds: neverHadGroups ? undefined : formData.groupIds,
            agentIds: isAgentPersonal
                ? [currentUser.id]
                : formData.targetAgentIds.length > 0 ? formData.targetAgentIds : undefined,
            status: editingEvent && formData.status !== openedWith.status ? formData.status : undefined,
            // Agents get no choice: the API decides for them.
            visibility: isAgent || (editingEvent && formData.visibility === openedWith.visibility) ? undefined : formData.visibility,
        };
        setSaving(true);
        try {
            if (editingEvent) {
                await updateEvent(editingEvent.id, eventData);
            } else {
                await addEvent(eventData);
            }
            setIsEventModalOpen(false);
            toast.success(editingEvent ? 'Event updated' : 'Event created');
        } catch (e) {
            setSaveError((e as ApiError)?.message || 'Something went wrong. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteEvent = async (item: CalItem) => {
        if (item.type !== 'event') return;
        const evt = item.raw as Event;
        if (await confirm({ title: 'Delete this event?', description: `"${evt.event_title}" will be deleted. This can't be undone.`, action: 'Delete event', destructive: true })) {
            try {
                await deleteEvent(evt.id);
                setIsDetailOpen(false);
                toast.success('Event deleted');
            } catch (e) {
                errorToast("The event wasn't deleted", e);
            }
        }
    };

    const isAdminOrCreatorOfItem = (item: CalItem) => {
        if (item.type !== 'event') return false;
        const evt = item.raw as Event;
        return isAdmin || evt.created_by === currentUser.id;
    };

    const invalid = (key: keyof FormErrors) => ({
        id: `event-${key}`,
        'aria-invalid': Boolean(errors[key]) || undefined,
        'aria-describedby': errors[key] ? `event-${key}-error` : undefined,
    });
    const errorFor = (key: keyof FormErrors) => <FieldError id={`event-${key}-error`}>{errors[key]}</FieldError>;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Calendar"
                description="Your appointments, coaching sessions and meetings in one place."
                actions={<>
                    {/* Archive toggle — admin only */}
                    {isAdmin && (
                        <label htmlFor="show-archived" className="mr-2 flex min-h-9 cursor-pointer max-sm:order-last items-center gap-2 text-sm font-medium pointer-coarse:min-h-11">
                            <Switch id="show-archived" checked={showArchived} onCheckedChange={setShowArchived} /> Show archived
                        </label>
                    )}
                    <Segmented label="View" value={viewMode} onChange={v => setViewMode(v)} options={[{ value: 'calendar', label: 'Calendar' }, { value: 'list', label: 'List' }]} />
                    {canManageEvents && <Button onClick={() => handleOpenEventModal()}><Plus aria-hidden /> Create event</Button>}
                </>}
            />

            {isAdmin && showArchived && (
                <p className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Archive className="mt-0.5 size-4 shrink-0" aria-hidden /> Showing archived events. Only admins see them.
                </p>
            )}

            {missing.length > 0 && (
                <LoadError
                    title="Some of your calendar didn't load"
                    error={loadErrors}
                    onRetry={() => {
                        if (eventsError) refetchEvents();
                        if (coachingError) refetchCoachingSessions();
                        if (prospectsError) refetchProspects();
                    }}
                >
                    Missing: {missing.join(', ')}. {retryHint(...loadErrors)}
                </LoadError>
            )}

            {viewMode === 'calendar' ? (
                <MonthView
                    items={sortedItems}
                    kinds={isManagementOnly ? ['event', 'coaching'] : ['event', 'coaching', 'appointment']}
                    isAdmin={isAdmin}
                    includeArchived={showArchived}
                    loading={loading}
                    failed={missing.length > 0}
                    onOpen={openDetail}
                />
            ) : (
                <ListView
                    items={sortedItems}
                    loading={loading}
                    failed={missing.length > 0}
                    canEdit={isAdminOrCreatorOfItem}
                    onOpen={openDetail}
                    onEdit={handleOpenEventModal}
                    onDelete={handleDeleteEvent}
                />
            )}

            <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
                <DialogContent>
                    {detailItem && (
                        <ItemDetails
                            key={detailItem.id}
                            item={detailItem}
                            groups={groups}
                            onEdit={isAdminOrCreatorOfItem(detailItem) ? () => handleOpenEventModal(detailItem) : undefined}
                            onDelete={isAdminOrCreatorOfItem(detailItem) ? () => handleDeleteEvent(detailItem) : undefined}
                        />
                    )}
                </DialogContent>
            </Dialog>

            {isEventModalOpen && (
                <FormDialog
                    title={editingEvent ? 'Edit event' : 'Create event'}
                    description={isAgent ? 'This event is added to your personal calendar only.' : editingEvent ? 'Update the details of this event.' : 'Schedule a new event for your team.'}
                    className="sm:max-w-2xl"
                    dirty={formChanged(openedWith, formData)}
                    saving={saving}
                    error={saveError && `The event wasn't saved. ${saveError}`}
                    warning={conflictWarning}
                    submitLabel={conflictWarning ? 'Save anyway' : editingEvent ? 'Update event' : 'Publish event'}
                    onSubmit={handleSaveEvent}
                    onClose={() => setIsEventModalOpen(false)}
                    onCloseAutoFocus={e => {
                        if (!(openedFrom.current instanceof HTMLElement) || !openedFrom.current.isConnected) return;
                        e.preventDefault();
                        openedFrom.current.focus();
                    }}
                >
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor="event-eventTitle">Title <Required /></FieldLabel>
                            <Input type="text" aria-required {...invalid('eventTitle')} value={formData.eventTitle} onChange={e => change({ eventTitle: e.target.value })} placeholder="e.g. Weekly Huddle" />
                            {errorFor('eventTitle')}
                        </Field>

                        <div className="grid grid-cols-2 items-start gap-x-4 gap-y-5 sm:grid-cols-3">
                            <Field className="max-sm:col-span-2">
                                <FieldLabel htmlFor="event-date">Date <Required /></FieldLabel>
                                <Input type="date" aria-required {...invalid('date')} value={formData.date} onChange={e => { setConflictWarning(null); change({ date: e.target.value }); }} />
                                {errorFor('date')}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="event-startTime">Start time <Required /></FieldLabel>
                                <Input type="time" aria-required {...invalid('startTime')} value={formData.startTime} onChange={handleEventStartTimeChange} />
                                {errorFor('startTime')}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="event-endTime">End time</FieldLabel>
                                <Input type="time" id="event-endTime" value={formData.endTime} onChange={e => { setConflictWarning(null); change({ endTime: e.target.value }); }} />
                            </Field>
                        </div>

                        {editingEvent && (
                            <Field>
                                <FieldLabel htmlFor="event-status">Status</FieldLabel>
                                <NativeSelect id="event-status" value={formData.status} onChange={e => change({ status: e.target.value as EventForm['status'] })}>
                                    <NativeSelectOption value="upcoming">Upcoming</NativeSelectOption>
                                    <NativeSelectOption value="completed">Completed</NativeSelectOption>
                                    <NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
                                </NativeSelect>
                            </Field>
                        )}

                        <div className="grid items-start gap-x-4 gap-y-5 sm:grid-cols-3">
                            <Field>
                                <FieldLabel htmlFor="event-type">Type <Required /></FieldLabel>
                                <NativeSelect
                                    id="event-type"
                                    value={formData.eventType}
                                    onChange={e => change({ eventType: e.target.value as EventForm['eventType'], venue: '', meetingLink: '' })}
                                >
                                    <NativeSelectOption value="online">Online</NativeSelectOption>
                                    <NativeSelectOption value="face-to-face">Face to Face</NativeSelectOption>
                                </NativeSelect>
                            </Field>
                            {formData.eventType === 'online' ? (
                                <Field className="sm:col-span-2">
                                    <FieldLabel htmlFor="event-meetingLink">Meeting link <Required /></FieldLabel>
                                    <Input type="url" aria-required {...invalid('meetingLink')} value={formData.meetingLink} onChange={e => change({ meetingLink: e.target.value })} placeholder="https://zoom.us/j/..." />
                                    {errorFor('meetingLink')}
                                </Field>
                            ) : (
                                <Field className="sm:col-span-2">
                                    <FieldLabel htmlFor="event-venue">Venue, or a Google Maps or Waze link <Required /></FieldLabel>
                                    <Input type="text" aria-required {...invalid('venue')} value={formData.venue} onChange={e => change({ venue: e.target.value })} placeholder="e.g. Level 12, Menara XYZ" />
                                    {errorFor('venue')}
                                </Field>
                            )}
                        </div>

                        <Field>
                            <FieldLabel htmlFor="event-description">Description <Required /></FieldLabel>
                            <Textarea rows={3} aria-required {...invalid('description')} value={formData.description} onChange={e => change({ description: e.target.value })} placeholder="Agenda, objectives, or details about this event" />
                            {errorFor('description')}
                        </Field>

                        {/* An agent's event is personal, so there is no one to choose. */}
                        {!isAgent && (
                            <FieldSet aria-describedby={errors.audience ? 'event-audience-error' : undefined}>
                                <FieldLegend variant="label">Who it's for <span aria-hidden className="text-destructive">*</span></FieldLegend>
                                {audience === 'failed' && <LoadError title="Groups and agents didn't load" error={audienceError} onRetry={loadAudience} />}

                                {isGroupLeader ? (
                                    <Field orientation="horizontal">
                                        <Checkbox
                                            id="event-audience"
                                            checked={formData.allAgents}
                                            onCheckedChange={checked => changeAudience(() => ({
                                                allAgents: checked === true,
                                                groupIds: checked === true ? (currentUser.group_id ? [currentUser.group_id] : []) : [],
                                                targetAgentIds: [],
                                            }))}
                                        />
                                        <FieldLabel htmlFor="event-audience">All agents in my group</FieldLabel>
                                    </Field>
                                ) : (
                                    <div className="flex flex-col gap-3">
                                        <Field orientation="horizontal">
                                            <Checkbox
                                                id="event-audience"
                                                checked={formData.allGroups}
                                                onCheckedChange={checked => changeAudience(() => ({ allGroups: checked === true, groupIds: checked === true ? targetableGroups.map(g => g.id) : [] }))}
                                            />
                                            <FieldLabel htmlFor="event-audience">All groups</FieldLabel>
                                        </Field>
                                        {!formData.allGroups && (audience === 'loading' ? <Skeleton className="h-20 w-full" /> : audience === 'ready' && (
                                            <ChoiceList label="Groups" options={targetableGroups.map(g => ({ id: g.id, name: g.name }))} chosen={formData.groupIds} onToggle={id => changeAudience(prev => ({ groupIds: toggled(prev.groupIds, id) }))} empty="No groups available." />
                                        ))}
                                    </div>
                                )}

                                {!(isGroupLeader && formData.allAgents) && audience !== 'failed' && (
                                    <div className="flex flex-col gap-3">
                                        <p className="flex justify-between gap-4 font-medium">
                                            {isGroupLeader ? 'Agents' : 'Individual agents (optional)'}
                                            {formData.targetAgentIds.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{formData.targetAgentIds.length} chosen</span>}
                                        </p>
                                        <SearchInput label="Search agents by name" placeholder="Search by name" value={agentSearch} onChange={e => setAgentSearch(e.target.value)} />
                                        {audience === 'loading' ? <Skeleton className="h-28 w-full" /> : (
                                            <ChoiceList
                                                label="Agents"
                                                options={selectableAgents.map(u => ({ id: u.id, name: u.name, hint: isGroupLeader ? undefined : groups.find(g => g.id === u.group_id)?.name }))}
                                                chosen={formData.targetAgentIds}
                                                onToggle={id => changeAudience(prev => ({ targetAgentIds: toggled(prev.targetAgentIds, id) }))}
                                                empty="No agents found."
                                            />
                                        )}
                                    </div>
                                )}
                                {errorFor('audience')}
                            </FieldSet>
                        )}

                        {!isAgent && (
                            <FieldSet>
                                <FieldLegend variant="label">Who can see it</FieldLegend>
                                <SingleChoiceList
                                    label="Who can see it"
                                    choices={VISIBILITY}
                                    value={formData.visibility}
                                    onChange={visibility => change({ visibility })}
                                />
                            </FieldSet>
                        )}
                    </FieldGroup>
                </FormDialog>
            )}
        </div>
    );
};

const MyCalendar: React.FC = () => {
    const { currentUser } = useAuth();
    return currentUser ? <Calendar currentUser={currentUser} /> : null;
};

export default MyCalendar;
