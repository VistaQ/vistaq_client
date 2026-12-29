import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, CircleCheck, Ellipsis, GraduationCap, Pencil, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { errorToast } from '@/components/app/errorToast';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import {
  COACHING_TYPE_LABELS, CoachingAttendance, CoachingSession, CoachingSessionDetail, Group, PointConfig, TRAINING_MODE_LABELS, User, UserRole,
} from '../types';
import { apiCall, type ApiError } from '../services/apiClient';
import { DEFAULT_POINT_CONFIG } from '../services/points';
import CreateCoachingModal from '../components/CreateCoachingModal';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { PageHeader } from '@/components/app/PageHeader';
import { PersonAvatar } from '@/components/app/PersonAvatar';
import { Segmented } from '@/components/app/Segmented';
import { EmptyState, LoadError } from '@/components/app/states';
import { cn } from '@/lib/utils';

// ─── Join window: 2 hours before the start to 2 hours after the end ──────────

const HOUR_MS = 60 * 60 * 1000;
const JOIN_WINDOW_MS = 2 * HOUR_MS;

const joinOpensAt = (s: CoachingSession) => new Date(new Date(s.start_date).getTime() - JOIN_WINDOW_MS);
const joinClosesAt = (s: CoachingSession) => new Date(new Date(s.end_date ?? s.start_date).getTime() + JOIN_WINDOW_MS);
const isSessionEnded = (s: CoachingSession, now = new Date()) => now >= joinClosesAt(s);

type Phase = 'open' | 'upcoming' | 'past';

/** Which part of the list a session belongs to. A cancelled session can't be joined, so it goes by its start. */
const phaseOf = (s: CoachingSession, now: Date): Phase => {
  if (s.status !== 'cancelled' && now >= joinOpensAt(s) && now < joinClosesAt(s)) return 'open';
  return new Date(s.start_date) > now ? 'upcoming' : 'past';
};

// ─── Who may do what ─────────────────────────────────────────────────────────

const MANAGEMENT_ROLES = [UserRole.TRAINER, UserRole.MASTER_TRAINER, UserRole.ADMIN, UserRole.GROUP_LEADER];

const isParticipant = (user: User) => user.role === UserRole.AGENT || user.role === UserRole.GROUP_LEADER;

const canManageSession = (user: User, creatorId: string) => {
  if ([UserRole.ADMIN, UserRole.MASTER_TRAINER].includes(user.role)) return true;
  if ([UserRole.TRAINER, UserRole.GROUP_LEADER].includes(user.role)) return creatorId === user.id;
  return false;
};

/** Sessions can be edited until an hour before they start. */
const canEditSession = (user: User, s: CoachingSession) =>
  canManageSession(user, s.created_by) && s.status !== 'cancelled' && Date.now() < new Date(s.start_date).getTime() - HOUR_MS;

// ─── Points for joining ──────────────────────────────────────────────────────

const COACHING_POINT_KEY: Record<string, keyof PointConfig> = {
  individual_coaching: 'coachingIndividual',
  group_coaching: 'coachingGroup',
  peer_circles: 'coachingPeerCircles',
  seminar: 'coachingSeminar',
};

const getSessionPoints = (s: CoachingSession): number => {
  const key = COACHING_POINT_KEY[s.coaching_type];
  return key ? DEFAULT_POINT_CONFIG[key] : 10;
};

// ─── Dates and labels ────────────────────────────────────────────────────────

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const sentenceCase = (label = '') => label.charAt(0) + label.slice(1).toLowerCase();

const formatTime = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const formatTimeRange = (s: CoachingSession) =>
  formatTime(new Date(s.start_date)) + (s.end_date ? `–${formatTime(new Date(s.end_date))}` : '');

/** "Today", "Tomorrow", "Yesterday", then "Fri 2 Jan", with the year when it isn't this one. */
const formatDay = (d: Date, now: Date, withYear = true): string => {
  if (Number.isNaN(d.getTime())) return '—';
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(d) - midnight(now)) / (24 * HOUR_MS));
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  const year = withYear && d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {};
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...year }).replace(',', '');
};

/** The same inside a sentence: "today", but still "Fri 2 Jan". */
const formatDayInText = (d: Date, now: Date) => formatDay(d, now).replace(/^(Today|Tomorrow|Yesterday)$/, w => w.toLowerCase());

/** "today, 11:00–16:30", or both days when the window runs past midnight. */
const formatJoinWindow = (s: CoachingSession, now: Date): string => {
  const [from, to] = [joinOpensAt(s), joinClosesAt(s)];
  const sameDay = from.toDateString() === to.toDateString();
  return `${formatDayInText(from, now)}, ${formatTime(from)}–${sameDay ? '' : `${formatDayInText(to, now)}, `}${formatTime(to)}`;
};

const formatCountdown = (ms: number): string => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const [h, m] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60)];
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return m > 0 ? `${m}m` : `${seconds}s`;
};

/** The current time, updated every second so joining opens and closes on time without a refresh. */
const useNow = (): Date => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
};

// ─── Attendance list ─────────────────────────────────────────────────────────

const AttendanceGroup: React.FC<{ title: string; records: CoachingAttendance[]; empty: string }> = ({ title, records, empty }) => (
  <section>
    <h3 className="text-sm font-semibold">{title}</h3>
    {records.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">{empty}</p> : (
      <ul className="mt-1 divide-y">
        {records.map(rec => (
          <li key={rec.id} className="flex items-center gap-3 py-2.5">
            <PersonAvatar name={rec.agent_name} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium wrap-break-word">{rec.agent_name}</p>
              <p className="text-xs text-muted-foreground wrap-break-word">{rec.group_name || 'No group'}</p>
            </div>
            <p className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {rec.status !== 'joined' ? (rec.status === 'did_not_attend' ? 'Did not attend' : 'Invited')
                : rec.joined_at ? `Joined ${new Date(rec.joined_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Joined'}
            </p>
          </li>
        ))}
      </ul>
    )}
  </section>
);

const AttendanceDialog: React.FC<{ session: CoachingSession; onClose: () => void; onCloseAutoFocus: (e: Event) => void }> = ({ session, onClose, onCloseAutoFocus }) => {
  // The session list has no attendance records, only counts, so load them when the dialog opens.
  const [attendance, setAttendance] = useState<CoachingAttendance[] | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let ignore = false;
    setLoadError(null);
    apiCall<{ data: CoachingSessionDetail }>(`/coaching-sessions/${session.id}`)
      .then(res => { if (!ignore) setAttendance(res.data.attendance); })
      .catch(e => { if (!ignore) setLoadError(e); });
    return () => { ignore = true; };
  }, [session.id, attempt]);

  const attended = (attendance ?? []).filter(a => a.status === 'joined');
  const notAttended = (attendance ?? []).filter(a => a.status !== 'joined');
  const joinedCount = attendance ? attended.length : session.attendance_joined;
  const totalCount = attendance ? attendance.length : session.attendance_total;

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle className="wrap-break-word">{session.title}</DialogTitle>
          <DialogDescription>
            {sentenceCase(COACHING_TYPE_LABELS[session.coaching_type])} · {formatDay(new Date(session.start_date), new Date())}, {formatTimeRange(session)}
          </DialogDescription>
          <p className="mt-1 text-sm font-semibold tabular-nums">{joinedCount} of {totalCount} attended</p>
        </DialogHeader>
        <DialogBody>
          {loadError ? (
            <LoadError title="Could not load the attendance list" error={loadError} onRetry={() => setAttempt(n => n + 1)} />
          ) : attendance === null ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Loading attendance</span>
              {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-11 w-full" />)}
            </div>
          ) : attendance.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No agents are assigned to this session.</p>
          ) : (
            <div className="flex flex-col gap-5">
              <AttendanceGroup title="Attended" records={attended} empty="No one has joined yet." />
              <AttendanceGroup title="Not attended" records={notAttended} empty="Everyone invited attended." />
            </div>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
};

// ─── One session ─────────────────────────────────────────────────────────────

interface SessionActions {
  joiningId: string | null;
  onJoin: (s: CoachingSession) => void;
  /** These open a dialog. `from` is the button that gets the focus back when it closes. */
  onAttendance: (s: CoachingSession, from: HTMLElement | null) => void;
  onEdit: (s: CoachingSession, from: HTMLElement | null) => void;
  onCancel: (s: CoachingSession, from: HTMLElement | null) => void;
}

/** What this session means for the person invited to it: join now, wait, or how it went. */
const ParticipantStatus: React.FC<{ session: CoachingSession; now: Date; joining: boolean; onJoin: () => void; describedBy: string }> = ({ session, now, joining, onJoin, describedBy }) => {
  const opens = joinOpensAt(session);
  const closes = joinClosesAt(session);
  const ended = now >= closes;
  const open = now >= opens && !ended;

  if (session.my_attendance === 'joined') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-center gap-1.5 text-sm font-medium text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          <span className="tabular-nums">{ended ? 'Attended' : 'Joined'} · +{getSessionPoints(session)} pts</span>
        </p>
        {/* The way back in, for anyone whose browser blocked the new tab or who closed it. */}
        {open && session.link && (
          <Button asChild variant="outline" size="sm">
            <a href={session.link} target="_blank" rel="noopener noreferrer" aria-describedby={describedBy}>{session.training_mode === 'online' ? 'Open meeting' : 'Open map'}</a>
          </Button>
        )}
      </div>
    );
  }
  if (ended) return <p className="text-sm text-muted-foreground">Did not attend</p>;
  if (open) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 @2xl:flex-row-reverse">
        <Button onClick={onJoin} disabled={joining} aria-describedby={describedBy}>{joining && <Spinner aria-hidden />}Join session</Button>
        <p className="text-sm text-muted-foreground tabular-nums">Closes in {formatCountdown(closes.getTime() - now.getTime())}</p>
      </div>
    );
  }
  const wait = opens.getTime() - now.getTime();
  // The row already shows the session's day, so name the day only when joining opens on another one.
  const sameDay = opens.toDateString() === new Date(session.start_date).toDateString();
  return (
    <p className="text-sm text-muted-foreground tabular-nums">
      Joining opens {wait < 24 * HOUR_MS ? `in ${formatCountdown(wait)}` : sameDay ? `at ${formatTime(opens)}` : `${formatDayInText(opens, now)}, ${formatTime(opens)}`}
    </p>
  );
};

/** Who came, and what the session's managers can do with it. */
const ManagerActions: React.FC<{ session: CoachingSession; phase: Phase; canEdit: boolean; describedBy: string } & Pick<SessionActions, 'onAttendance' | 'onEdit' | 'onCancel'>> = ({ session, phase, canEdit, describedBy, onAttendance, onEdit, onCancel }) => {
  const menuButton = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex items-center gap-2">
      <p className="mr-auto text-sm whitespace-nowrap text-muted-foreground tabular-nums @2xl:mr-2">
        {phase === 'upcoming'
          ? <><span className="font-semibold text-foreground">{session.attendance_total}</span> invited</>
          : <><span className="font-semibold text-foreground">{session.attendance_joined} of {session.attendance_total}</span> attended</>}
      </p>
      <Button variant="outline" size="sm" aria-describedby={describedBy} onClick={e => onAttendance(session, e.currentTarget)}>Attendance</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={menuButton} variant="ghost" size="icon-sm" aria-label={`More actions for ${session.title}`}><Ellipsis aria-hidden /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {canEdit && <DropdownMenuItem onSelect={() => onEdit(session, menuButton.current)}><Pencil aria-hidden />Edit session</DropdownMenuItem>}
          <DropdownMenuItem variant="destructive" onSelect={() => onCancel(session, menuButton.current)}><X aria-hidden />Cancel session</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

const SessionRow: React.FC<{ session: CoachingSession; phase: Phase; now: Date; user: User } & SessionActions> = ({ session, phase, now, user, joiningId, onJoin, onAttendance, onEdit, onCancel }) => {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const titleId = `${id}-title`;

  const cancelled = session.status === 'cancelled';
  const participant = isParticipant(user);
  const manager = canManageSession(user, session.created_by);
  const start = new Date(session.start_date);
  const onNow = phase === 'open' && now >= start && now < new Date(session.end_date ?? session.start_date);
  const showsWindow = participant && !cancelled && phase !== 'past';
  const hasDetails = Boolean(session.description) || showsWindow;
  const about = [sentenceCase(COACHING_TYPE_LABELS[session.coaching_type]), sentenceCase(TRAINING_MODE_LABELS[session.training_mode]), session.created_by_name && `By ${session.created_by_name}`].filter(Boolean).join(' · ');

  return (
    <li className={cn('relative grid gap-x-5 gap-y-2 px-4 py-3.5 @2xl:grid-cols-[7rem_minmax(0,1fr)_auto] @2xl:items-center', hasDetails && 'transition-colors hover:bg-muted/50')}>
      <p className="flex gap-x-1.5 text-sm tabular-nums @2xl:flex-col @2xl:self-start">
        <span className={cn('font-medium', cancelled && 'text-muted-foreground')}>{formatDay(start, now, phase !== 'past')}</span>
        <span className="text-muted-foreground">{formatTimeRange(session)}</span>
      </p>

      <div className="min-w-0 @2xl:self-start">
        <h3 id={titleId} className={cn('text-sm font-semibold wrap-break-word', cancelled && 'font-medium text-muted-foreground')}>
          {hasDetails ? (
            // The whole row opens the details; the buttons sit above it.
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`${id}-details`}
              onClick={() => setExpanded(v => !v)}
              className="text-left outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
            >
              {session.title}
              <ChevronDown aria-hidden className={cn('ml-1 inline size-4 text-muted-foreground transition-transform duration-150 ease-out', expanded && 'rotate-180')} />
            </button>
          ) : session.title}
        </h3>
        <p className="text-sm text-muted-foreground wrap-break-word">
          {onNow && <span className="font-medium text-success">On now · </span>}
          {about}
        </p>
      </div>

      <div className="relative z-10 flex flex-col gap-2 empty:hidden @2xl:items-end">
        {cancelled ? <Badge variant="destructive">Cancelled</Badge> : (
          <>
            {/* Everyone invited has an attendance record. Without one, there was nothing to miss. */}
            {participant && !(phase === 'past' && session.my_attendance === null) && <ParticipantStatus session={session} now={now} joining={joiningId === session.id} onJoin={() => onJoin(session)} describedBy={titleId} />}
            {manager && <ManagerActions session={session} phase={phase} canEdit={canEditSession(user, session)} describedBy={titleId} onAttendance={onAttendance} onEdit={onEdit} onCancel={onCancel} />}
          </>
        )}
      </div>

      {hasDetails && (
        <div id={`${id}-details`} hidden={!expanded} className="relative z-10 max-w-prose text-sm @2xl:col-span-2 @2xl:col-start-2">
          {session.description && <p className="wrap-break-word whitespace-pre-line">{session.description}</p>}
          {showsWindow && <p className={cn('text-muted-foreground tabular-nums', session.description && 'mt-1.5')}>You can join {formatJoinWindow(session, now)}.</p>}
        </div>
      )}
    </li>
  );
};

// ─── The list ────────────────────────────────────────────────────────────────

type StatusFilter = 'all' | 'upcoming' | 'past';

const SessionSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      <Card className="@container gap-0 py-0">{children}</Card>
    </section>
  );
};

const SessionList: React.FC<{ sessions: CoachingSession[]; user: User } & SessionActions> = ({ sessions, user, ...actions }) => {
  const now = useNow();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [month, setMonth] = useState('');               // '' = all, '0' to '11'
  const [year, setYear] = useState<number | null>(null); // null = all

  const years = [...new Set(sessions.map(s => new Date(s.start_date).getFullYear()))].sort((a, b) => b - a);
  const filtered = status !== 'all' || month !== '' || year !== null;
  const clearFilters = () => { setStatus('all'); setMonth(''); setYear(null); };

  const latestFirst = [...sessions]
    .sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
    .filter(s => {
      const d = new Date(s.start_date);
      if (status === 'upcoming' && d <= now) return false;
      if (status === 'past' && d > now) return false;
      if (month !== '' && d.getMonth() !== parseInt(month)) return false;
      if (year !== null && d.getFullYear() !== year) return false;
      return true;
    });

  const inPhase = (phase: Phase) => latestFirst.filter(s => phaseOf(s, now) === phase);
  const open = inPhase('open').reverse();
  const upcoming = inPhase('upcoming').reverse();
  const pastMonths: { label: string; sessions: CoachingSession[] }[] = [];
  for (const s of inPhase('past')) {
    const label = new Date(s.start_date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const last = pastMonths[pastMonths.length - 1];
    if (last?.label === label) last.sessions.push(s);
    else pastMonths.push({ label, sessions: [s] });
  }

  const rows = (list: CoachingSession[], phase: Phase) => (
    <ul className="divide-y">{list.map(s => <SessionRow key={s.id} session={s} phase={phase} now={now} user={user} {...actions} />)}</ul>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<StatusFilter>
          label="Show sessions" value={status} onChange={setStatus}
          options={[{ value: 'all', label: 'All' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }]}
        />
        <div className="flex gap-2 max-sm:w-full">
          <NativeSelect className="max-sm:flex-1" aria-label="Month" value={month} onChange={e => setMonth(e.target.value)}>
            <NativeSelectOption value="">All months</NativeSelectOption>
            {MONTHS.map((m, i) => <NativeSelectOption key={m} value={String(i)}>{m}</NativeSelectOption>)}
          </NativeSelect>
          <NativeSelect className="max-sm:flex-1" aria-label="Year" value={year ?? ''} onChange={e => setYear(e.target.value === '' ? null : parseInt(e.target.value))}>
            <NativeSelectOption value="">All years</NativeSelectOption>
            {years.map(y => <NativeSelectOption key={y} value={y}>{y}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <p role="status" className="text-sm text-muted-foreground tabular-nums sm:ml-auto">
          {filtered && latestFirst.length > 0 && `Showing ${latestFirst.length} of ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`}
        </p>
      </div>

      {latestFirst.length === 0 && (
        <Card>
          <EmptyState icon={GraduationCap} title="No sessions found" action={<Button variant="outline" onClick={clearFilters}>Clear filters</Button>}>
            No sessions match your current filters.
          </EmptyState>
        </Card>
      )}
      {open.length > 0 && <SessionSection title={isParticipant(user) ? 'Open to join' : 'Attendance open'}>{rows(open, 'open')}</SessionSection>}
      {upcoming.length > 0 && <SessionSection title="Upcoming">{rows(upcoming, 'upcoming')}</SessionSection>}
      {pastMonths.length > 0 && (
        <SessionSection title="Past">
          {pastMonths.map(m => (
            <div key={m.label} className="not-first:border-t">
              <p className="border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground">{m.label}</p>
              {rows(m.sessions, 'past')}
            </div>
          ))}
        </SessionSection>
      )}
    </>
  );
};

// ─── Page ────────────────────────────────────────────────────────────────────

const Coaching: React.FC = () => {
  const { currentUser } = useAuth();
  const { coachingSessions, updateCoachingSession, joinCoachingSession, markNonAttendees, refetchCoachingSessions, isLoadingCoaching, coachingError } = useData();

  const [groups, setGroups] = useState<Group[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [groupsLoadError, setGroupsLoadError] = useState<ApiError | null>(null);
  const [usersLoadError, setUsersLoadError] = useState<ApiError | null>(null);
  const [asked, setAsked] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<CoachingSession | null>(null);
  const [attendanceSession, setAttendanceSession] = useState<CoachingSession | null>(null);
  const [cancelling, setCancelling] = useState<CoachingSession | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  // The dialogs open from state, so Radix doesn't know which button to give the focus back to.
  const openedFrom = useRef<HTMLElement | null>(null);
  const returnFocus = (e: Event) => { e.preventDefault(); openedFrom.current?.focus(); };

  const loadGroupsAndUsers = () => {
    setGroupsLoadError(null);
    setUsersLoadError(null);
    apiCall('/groups')
      .then(res => setGroups(Array.isArray(res.data) ? res.data : []))
      .catch(setGroupsLoadError);
    apiCall('/users')
      .then(res => setUsers(Array.isArray(res.data) ? res.data : []))
      .catch(setUsersLoadError);
  };

  useEffect(() => {
    refetchCoachingSessions().finally(() => setAsked(true));
    loadGroupsAndUsers();
  }, []);

  // Auto-mark non-attendees once per session per page load.
  const processedEndedSessions = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!currentUser) return;
    coachingSessions.forEach(session => {
      // Only the session's managers may mark it (the API answers 403 to anyone else), and
      // when everyone joined there is no one to mark.
      if (!canManageSession(currentUser, session.created_by) || session.attendance_joined >= session.attendance_total) return;
      if (isSessionEnded(session) && session.status !== 'cancelled' && !processedEndedSessions.current.has(session.id)) {
        processedEndedSessions.current.add(session.id);
        markNonAttendees(session.id).catch(e => console.error('[Coaching] markNonAttendees:', e));
      }
    });
  }, [coachingSessions, currentUser?.id]);

  if (!currentUser) return null;

  const isManagement = MANAGEMENT_ROLES.includes(currentUser.role);

  const handleJoin = async (session: CoachingSession) => {
    setJoiningId(session.id);
    try {
      await joinCoachingSession(session.id);
      if (session.link) window.open(session.link, '_blank', 'noopener,noreferrer');
    } catch (e) {
      console.error('[Coaching] joinCoachingSession:', e);
      errorToast('You have not joined the session', e);
    } finally {
      setJoiningId(null);
    }
  };

  const handleCancel = async (session: CoachingSession) => {
    try {
      await updateCoachingSession(session.id, { status: 'cancelled' });
      toast.success('Session cancelled');
    } catch (e) {
      console.error('[Coaching] updateCoachingSession:', e);
      errorToast('The session was not cancelled', e);
    }
  };

  const notLoaded = groupsLoadError && usersLoadError ? 'Groups and users' : groupsLoadError ? 'Groups' : 'Users';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Coaching"
        description={isManagement ? 'Schedule sessions and see who attended.' : 'Your coaching sessions. Joining from here records your attendance.'}
        actions={isManagement && <Button onClick={e => { openedFrom.current = e.currentTarget; setIsFormOpen(true); }}><Plus aria-hidden />Create session</Button>}
      />

      {(groupsLoadError || usersLoadError) && isManagement && (
        <LoadError title={`${notLoaded} didn't load`} error={[groupsLoadError, usersLoadError]} onRetry={loadGroupsAndUsers}>You need them to choose who to invite to a session.</LoadError>
      )}

      {coachingError ? (
        <LoadError title="Coaching sessions didn't load" error={coachingError} onRetry={refetchCoachingSessions} />
      ) : coachingSessions.length > 0 ? (
        <SessionList
          sessions={coachingSessions}
          user={currentUser}
          joiningId={joiningId}
          onJoin={handleJoin}
          onAttendance={(s, from) => { openedFrom.current = from; setAttendanceSession(s); }}
          onEdit={(s, from) => { openedFrom.current = from; setEditingSession(s); setIsFormOpen(true); }}
          onCancel={(s, from) => { openedFrom.current = from; setCancelling(s); }}
        />
      ) : isLoadingCoaching || !asked ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Loading sessions</span>
          <Skeleton className="h-9 w-72 max-w-full" />
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-17 w-full rounded-xl" />)}
        </div>
      ) : (
        <Card>
          <EmptyState icon={GraduationCap} title="No sessions found">
            {isManagement ? "You haven't scheduled any coaching sessions yet." : "You don't have any coaching sessions assigned right now."}
          </EmptyState>
        </Card>
      )}

      {attendanceSession && <AttendanceDialog session={attendanceSession} onClose={() => setAttendanceSession(null)} onCloseAutoFocus={returnFocus} />}

      {isFormOpen && (
        <CreateCoachingModal
          onClose={() => { setIsFormOpen(false); setEditingSession(null); }}
          onCloseAutoFocus={returnFocus}
          editSession={editingSession || undefined}
          groups={groups}
          users={users}
        />
      )}

      {/* Its own dialog, because the shared one's dismiss button also says "Cancel". */}
      <AlertDialog open={cancelling !== null} onOpenChange={open => { if (!open) setCancelling(null); }}>
        <AlertDialogContent onCloseAutoFocus={returnFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this session?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelling && <span className="font-medium text-foreground">{cancelling.title}, {formatDayInText(new Date(cancelling.start_date), new Date())}, {formatTimeRange(cancelling)}. </span>}
              Agents will be notified and the time slot will be freed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep session</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { if (cancelling) handleCancel(cancelling); }}>Cancel session</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Coaching;
