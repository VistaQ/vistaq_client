import React, { useState, useCallback, useId } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { UserRole, CoachingType, TrainingMode, CoachingSession, CoachingSessionCreateBody, CoachingSessionUpdateBody, Group, User, COACHING_TYPE_LABELS, TRAINING_MODE_LABELS } from '../types';
import { toast } from 'sonner';
import { useCalendarConflicts, checkConflict } from '../hooks/useCalendarConflicts';
import { toLocalISO } from '../utils/dateUtils';
import { formChanged } from '../utils/formChanged';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { FormDialog } from '@/components/app/FormDialog';
import { SearchInput } from '@/components/app/SearchInput';
import { cn } from '@/lib/utils';

interface CreateCoachingModalProps {
    onClose: () => void;
    /** Where the focus goes when the form closes. */
    onCloseAutoFocus?: (e: Event) => void;
    editSession?: CoachingSession;
    groups: Group[];
    users: User[];
}

// ─── Frontend session type (3 for management, peer circle for group leaders) ──
type FrontendType = 'individual_coaching' | 'group_coaching' | 'seminar';

const FRONTEND_TO_BACKEND: Record<FrontendType, CoachingType> = {
    individual_coaching: 'individual_coaching',
    group_coaching: 'group_coaching',
    seminar: 'seminar',
};

const backendToFrontend = (type: CoachingType): FrontendType => {
    if (type === 'peer_circles') return 'individual_coaching';
    return type as FrontendType;
};

const SESSION_TYPE_OPTIONS: { value: FrontendType; label: string; description: string }[] = [
    { value: 'individual_coaching', label: 'Individual coaching', description: 'One-on-one or a small group of selected agents.' },
    { value: 'group_coaching', label: 'Group coaching', description: 'One or more full groups.' },
    { value: 'seminar', label: 'Seminar', description: 'For groups, agents or both.' },
];

type FormErrors = Partial<Record<'title' | 'date' | 'start' | 'end' | 'link' | 'participants', string>>;

// ─── Component ────────────────────────────────────────────────────────────────
const CreateCoachingModal: React.FC<CreateCoachingModalProps> = ({ onClose, onCloseAutoFocus, editSession, groups, users }) => {
    const { currentUser } = useAuth();
    const { addCoachingSession, updateCoachingSession } = useData();
    const { occupiedSlots } = useCalendarConflicts();

    const isGroupLeader = currentUser?.role === UserRole.GROUP_LEADER;
    const isAdmin = currentUser?.role === UserRole.ADMIN;
    const isMasterTrainer = currentUser?.role === UserRole.MASTER_TRAINER;
    const isTrainer = currentUser?.role === UserRole.TRAINER;

    // ── Helpers to parse edit session ─────────────────────────────────────────
    const toLocalDate = (iso: string) => {
        const d = new Date(iso);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const toHHMM = (iso: string) => {
        const d = new Date(iso);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    // ── Session type state ────────────────────────────────────────────────────
    const [sessionType, setSessionType] = useState<FrontendType>(
        editSession ? backendToFrontend(editSession.coaching_type) : 'individual_coaching'
    );
    // ── Basic fields ──────────────────────────────────────────────────────────
    const [title, setTitle] = useState(editSession?.title || '');
    const [description, setDescription] = useState(editSession?.description || '');
    const [trainingMode, setTrainingMode] = useState<TrainingMode>(editSession?.training_mode || 'online');
    const [link, setLink] = useState(editSession?.link || '');

    // ── Date / time fields ────────────────────────────────────────────────────
    const [startDate, setStartDate] = useState(editSession?.start_date ? toLocalDate(editSession.start_date) : '');
    const [startTime, setStartTime] = useState(editSession?.start_date ? toHHMM(editSession.start_date) : '09:00');
    const [endTime, setEndTime] = useState(editSession?.end_date ? toHHMM(editSession.end_date) : '10:00');

    // ── Participants ──────────────────────────────────────────────────────────
    const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>(editSession?.targetGroupIds || []);
    const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>(editSession?.targetAgentIds || []);
    // For group coaching: whether to target all available groups or specific ones
    const [groupMode, setGroupMode] = useState<'all' | 'specific'>(
        editSession?.targetGroupIds?.length ? 'specific' : 'all'
    );
    // For group leaders: whether to invite all agents or pick specific ones
    const [peerMode, setPeerMode] = useState<'all' | 'specific'>(
        editSession?.targetAgentIds?.length ? 'specific' : 'all'
    );

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [errors, setErrors] = useState<FormErrors>({});
    const fixed = (key: keyof FormErrors) => setErrors(prev => ({ ...prev, [key]: undefined }));

    const values = { sessionType, title, description, trainingMode, link, startDate, startTime, endTime, selectedGroupIds, selectedAgentIds, groupMode, peerMode };
    const [initial] = useState(values);

    // ── Derived data ──────────────────────────────────────────────────────────
    const availableGroups = React.useMemo(() => {
        if (!currentUser) return [];
        if (isAdmin || isMasterTrainer || isTrainer) return groups;
        if (isGroupLeader) return groups.filter(g => g.id === currentUser.group_id);
        return [];
    }, [currentUser, groups, isAdmin, isMasterTrainer, isTrainer, isGroupLeader]);

    const availableAgents = React.useMemo(() => {
        if (!currentUser) return [];
        const isParticipant = (u: User) => u.role === UserRole.AGENT || u.role === UserRole.GROUP_LEADER;
        if (isAdmin || isMasterTrainer) return users.filter(isParticipant);
        if (isTrainer) {
            const trainerGroupIds = availableGroups.map(g => g.id);
            return users.filter(u => isParticipant(u) && u.group_id && trainerGroupIds.includes(u.group_id));
        }
        if (isGroupLeader) return users.filter(u => isParticipant(u) && u.group_id === currentUser.group_id);
        return [];
    }, [currentUser, users, availableGroups, isAdmin, isMasterTrainer, isTrainer, isGroupLeader]);

    // Trainers with several groups always pick from a list, so what they pick is what is sent.
    const picksGroups = groupMode === 'specific' || (isTrainer && availableGroups.length !== 1);

    const toggleGroup = (id: string) => {
        setSelectedGroupIds(prev => prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]);
        fixed('participants');
    };

    const toggleAgent = (id: string) => {
        setSelectedAgentIds(prev => prev.includes(id) ? prev.filter(a => a !== id) : [...prev, id]);
        fixed('participants');
    };

    // ── URL validation ────────────────────────────────────────────────────────
    const isValidUrl = (value: string): boolean => {
        if (!value) return true;
        try {
            const url = new URL(value);
            return url.protocol === 'http:' || url.protocol === 'https:';
        } catch {
            return false;
        }
    };

    const linkErrorFor = (value: string) => (isValidUrl(value) ? undefined : 'Please enter a valid URL starting with https:// or http://');

    // ── Session type change ───────────────────────────────────────────────────
    const handleTypeChange = useCallback((type: FrontendType) => {
        setSessionType(type);
        setSelectedGroupIds([]);
        setSelectedAgentIds([]);
        setGroupMode('all');
        fixed('participants');
    }, []);

    // ── Auto end-time on start-time change ───────────────────────────────────
    const handleStartTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setStartTime(val);
        fixed('start');
        if (val) {
            fixed('end');
            const [h, m] = val.split(':').map(Number);
            const endH = (h + 1) % 24;
            setEndTime(`${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
        }
    };

    // ── Submit ────────────────────────────────────────────────────────────────
    const handleSubmit = async () => {
        const found: FormErrors = {
            title: title ? undefined : 'Enter a title.',
            date: startDate ? undefined : 'Choose a date.',
            start: startTime ? undefined : 'Choose a start time.',
            end: endTime ? undefined : 'Choose an end time.',
            link: linkErrorFor(link),
            participants: missingParticipants,
        };
        setErrors(found);
        const first = (Object.keys(found) as (keyof FormErrors)[]).find(key => found[key]);
        if (first) {
            document.getElementById(id(first))?.focus();
            return;
        }

        try {
            setError('');
            setIsSubmitting(true);

            // Build start/end ISO timestamps
            const startISO = toLocalISO(startDate, startTime);
            const endISO = toLocalISO(startDate, endTime);

            // Conflict check
            const { hasConflict, conflictWith } = checkConflict(
                occupiedSlots, startDate, startTime, endTime,
                editSession?.title // the slot is still booked under the old title
            );
            if (hasConflict) {
                setError(`Time slot conflicts with "${conflictWith}" in your calendar. Please choose a different date or time.`);
                setIsSubmitting(false);
                return;
            }

            // Build participant arrays
            let tGroups: string[] = [];
            let tAgents: string[] = [];
            const backendType: CoachingType = isGroupLeader
                ? 'peer_circles'
                : FRONTEND_TO_BACKEND[sessionType];

            if (isGroupLeader) {
                // Peer Circle — agent list (all or specific)
                tAgents = peerMode === 'specific' && selectedAgentIds.length
                    ? selectedAgentIds
                    : availableAgents.map(a => a.id);
            } else if (sessionType === 'individual_coaching') {
                tAgents = selectedAgentIds;
            } else if (sessionType === 'group_coaching') {
                tGroups = picksGroups ? selectedGroupIds : availableGroups.map(g => g.id);
            } else {
                // Seminar — groups and/or agents
                tGroups = selectedGroupIds;
                tAgents = selectedAgentIds;
            }

            const payload: CoachingSessionCreateBody = {
                coachingType: backendType,
                title,
                description: description || undefined,
                startDate: startISO,
                endDate: endISO,
                trainingMode,
                link: link || undefined,
                groupIds: tGroups,
                agentIds: tAgents,
            };

            if (editSession) {
                const updatePayload: CoachingSessionUpdateBody = { ...payload };
                await updateCoachingSession(editSession.id, updatePayload);
            } else {
                await addCoachingSession(payload);
            }
            toast.success(editSession ? 'Session saved' : 'Session created');
            onClose();
        } catch (err: any) {
            console.error('Failed to save session', err);
            setError(err.message || 'Failed to save session. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    // ── Who still has to be chosen ────────────────────────────────────────────
    // Group leaders can leave everyone unticked, which invites their whole group.
    const missingParticipants = isGroupLeader ? undefined
        : sessionType === 'individual_coaching' ? (selectedAgentIds.length > 0 ? undefined : 'Choose at least one agent.')
        : sessionType === 'group_coaching' ? (!picksGroups || selectedGroupIds.length > 0 ? undefined : 'Choose at least one group.')
        : selectedGroupIds.length > 0 || selectedAgentIds.length > 0 ? undefined : 'Choose at least one group or agent.';

    const formId = useId();
    const id = (name: string) => `${formId}-${name}`;
    const kind = isGroupLeader ? 'peer circle meeting' : 'session';
    const titleExample = isGroupLeader ? 'Monthly peer circle' : SESSION_TYPE_OPTIONS.find(o => o.value === sessionType)?.label;

    const changeMode = (mode: TrainingMode) => { setTrainingMode(mode); setLink(''); fixed('link'); };
    const invalid = (key: keyof FormErrors) => ({
        id: id(key),
        'aria-invalid': errors[key] ? true : undefined,
        'aria-describedby': errors[key] ? id(`${key}-error`) : undefined,
    });
    const errorFor = (key: keyof FormErrors) => <FieldError id={id(`${key}-error`)}>{errors[key]}</FieldError>;

    return (
        <FormDialog
            title={editSession ? `Edit ${kind}` : `Create ${kind}`}
            description={editSession ? 'Change the details of this session.' : 'Schedule a new session for your agents.'}
            className="sm:max-w-xl"
            dirty={formChanged(initial, values)}
            saving={isSubmitting}
            error={error}
            submitLabel={editSession ? 'Save changes' : `Create ${kind}`}
            onSubmit={handleSubmit}
            onClose={onClose}
            onCloseAutoFocus={onCloseAutoFocus}
        >
            {!isGroupLeader && (
                <FieldSet>
                    <FieldLegend variant="label">Session type</FieldLegend>
                    <RadioGroup value={sessionType} onValueChange={v => handleTypeChange(v as FrontendType)} className="gap-3">
                        {SESSION_TYPE_OPTIONS.map(o => (
                            <Choice key={o.value} id={id(o.value)} value={o.value} label={o.label}>{o.description}</Choice>
                        ))}
                    </RadioGroup>
                </FieldSet>
            )}

            <Field>
                <FieldLabel htmlFor={id('title')}>Title</FieldLabel>
                <Input {...invalid('title')} required value={title} onChange={e => { setTitle(e.target.value); fixed('title'); }} placeholder={`e.g. ${titleExample}, April 2026`} />
                {errorFor('title')}
            </Field>

            <Field>
                <FieldLabel htmlFor={id('description')}>Description <Optional /></FieldLabel>
                <Textarea id={id('description')} rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Objectives or agenda" />
            </Field>

            <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <Field className="col-span-2 sm:col-span-1">
                    <FieldLabel htmlFor={id('date')}>Date</FieldLabel>
                    <Input {...invalid('date')} type="date" required value={startDate} onChange={e => { setStartDate(e.target.value); fixed('date'); }} />
                    {errorFor('date')}
                </Field>
                <Field>
                    <FieldLabel htmlFor={id('start')}>Start time</FieldLabel>
                    <Input {...invalid('start')} type="time" required value={startTime} onChange={handleStartTimeChange} />
                    {errorFor('start')}
                </Field>
                <Field>
                    <FieldLabel htmlFor={id('end')}>End time</FieldLabel>
                    <Input {...invalid('end')} type="time" required value={endTime} onChange={e => { setEndTime(e.target.value); fixed('end'); }} />
                    {errorFor('end')}
                </Field>
            </div>

            <FieldSet>
                <FieldLegend variant="label">Training mode</FieldLegend>
                <RadioGroup value={trainingMode} onValueChange={v => changeMode(v as TrainingMode)} className="flex flex-wrap gap-x-6 gap-y-3">
                    <Choice id={id('online')} value="online" label="Online" className="w-auto" />
                    <Choice id={id('face')} value="face_to_face" label="Face to face" className="w-auto" />
                </RadioGroup>
                <Field data-invalid={errors.link ? true : undefined}>
                    <FieldLabel htmlFor={id('link')}>{trainingMode === 'online' ? 'Meeting URL' : 'Google Maps or Waze link'} <Optional /></FieldLabel>
                    <Input
                        {...invalid('link')}
                        type="url"
                        value={link}
                        onChange={e => { setLink(e.target.value); fixed('link'); }}
                        onBlur={e => { const link = linkErrorFor(e.target.value); setErrors(prev => ({ ...prev, link })); }}
                        placeholder={trainingMode === 'online' ? 'https://meet.google.com/...' : 'https://maps.google.com/...'}
                    />
                    {errorFor('link')}
                </Field>
            </FieldSet>

            <FieldSet id={id('participants')} tabIndex={-1} className="outline-none" aria-describedby={errors.participants ? id('participants-error') : undefined}>
                <FieldLegend variant="label">Participants</FieldLegend>
                {errorFor('participants')}

                {/* Group leader: a peer circle of agents from their own group */}
                {isGroupLeader && (
                    <>
                        <RadioGroup value={peerMode} onValueChange={v => { setPeerMode(v as 'all' | 'specific'); if (v === 'all') setSelectedAgentIds([]); }} className="gap-3">
                            <Choice id={id('peer-all')} value="all" label="All my agents">{count(availableAgents.length, 'agent')} in your group will be invited.</Choice>
                            <Choice id={id('peer-some')} value="specific" label="Specific agents" />
                        </RadioGroup>
                        {peerMode === 'specific' && (
                            <AgentChecklist agents={availableAgents} selected={selectedAgentIds} onToggle={toggleAgent} hint={`With no one selected, all ${count(availableAgents.length, 'agent')} are invited.`} />
                        )}
                    </>
                )}

                {!isGroupLeader && sessionType === 'individual_coaching' && (
                    <AgentChecklist agents={availableAgents} selected={selectedAgentIds} onToggle={toggleAgent} hint="Select at least one agent." />
                )}

                {!isGroupLeader && sessionType === 'group_coaching' && (
                    (isAdmin || isMasterTrainer) ? (
                        <>
                            <RadioGroup value={groupMode} onValueChange={v => setGroupMode(v as 'all' | 'specific')} className="gap-3">
                                <Choice id={id('groups-all')} value="all" label="All groups">{count(availableGroups.length, 'group')} will be included.</Choice>
                                <Choice id={id('groups-some')} value="specific" label="Specific groups" />
                            </RadioGroup>
                            {groupMode === 'specific' && <GroupChecklist groups={availableGroups} selected={selectedGroupIds} onToggle={toggleGroup} hint="Select at least one group." />}
                        </>
                    ) : availableGroups.length === 1 ? (
                        <p className="text-sm text-muted-foreground">All agents in <strong className="font-medium text-foreground">{availableGroups[0].name}</strong> will be invited.</p>
                    ) : (
                        <GroupChecklist groups={availableGroups} selected={selectedGroupIds} onToggle={toggleGroup} hint="Select at least one group." />
                    )
                )}

                {!isGroupLeader && sessionType === 'seminar' && (
                    <>
                        <GroupChecklist title="Groups" groups={availableGroups} selected={selectedGroupIds} onToggle={toggleGroup} hint={selectedAgentIds.length > 0 ? 'None selected' : 'Select at least one group or agent.'} />
                        <AgentChecklist title="Individual agents" agents={availableAgents} selected={selectedAgentIds} onToggle={toggleAgent} hint="None selected" />
                    </>
                )}
            </FieldSet>
        </FormDialog>
    );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const Optional = () => <span className="font-normal text-muted-foreground">(optional)</span>;

const Choice: React.FC<{ id: string; value: string; label: string; className?: string; children?: React.ReactNode }> = ({ id, value, label, className, children }) => (
    <Field orientation="horizontal" className={className}>
        <RadioGroupItem id={id} value={value} aria-describedby={children ? `${id}-about` : undefined} />
        <FieldContent>
            <FieldLabel htmlFor={id} className="font-normal">{label}</FieldLabel>
            {children && <p id={`${id}-about`} className="text-sm text-muted-foreground">{children}</p>}
        </FieldContent>
    </Field>
);

interface ChecklistProps {
    /** Shown above the list when a form has more than one. */
    title?: string;
    selected: string[];
    onToggle: (id: string) => void;
    /** What to do, or what happens, while nothing is selected. */
    hint: string;
}

const Checklist: React.FC<ChecklistProps & { label: string; empty: string; items: { id: string; name: string; note?: string }[]; search?: React.ReactNode }> = ({ title, label, items, empty, search, selected, onToggle, hint }) => {
    const listId = useId();
    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
                {title && <p className="font-medium">{title}</p>}
                <p role="status" className="text-muted-foreground tabular-nums">{selected.length > 0 ? `${selected.length} selected` : hint}</p>
            </div>
            {search}
            <div role="group" aria-label={label} className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                {items.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>}
                {items.map(item => (
                    <label key={item.id} htmlFor={`${listId}-${item.id}`} className={cn('flex cursor-pointer items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted pointer-coarse:min-h-11', selected.includes(item.id) && 'bg-muted/60')}>
                        <Checkbox id={`${listId}-${item.id}`} checked={selected.includes(item.id)} onCheckedChange={() => onToggle(item.id)} />
                        <span className="min-w-0 flex-1 wrap-break-word">{item.name}</span>
                        {item.note && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.note}</span>}
                    </label>
                ))}
            </div>
        </div>
    );
};

const GroupChecklist: React.FC<ChecklistProps & { groups: Group[] }> = ({ groups, ...props }) => (
    <Checklist {...props} label="Groups" empty="No groups available." items={groups.map(g => ({ id: g.id, name: g.name }))} />
);

const AgentChecklist: React.FC<ChecklistProps & { agents: User[] }> = ({ agents, ...props }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const term = searchTerm.toLowerCase();
    const found = agents.filter(a =>
        a.name?.toLowerCase().includes(term) ||
        a.agent_code?.toLowerCase().includes(term) ||
        a.id?.toLowerCase().includes(term)
    );

    return (
        <Checklist
            {...props}
            label="Agents"
            empty="No agents found."
            items={found.map(a => ({ id: a.id, name: a.name, note: a.agent_code || a.role }))}
            search={<SearchInput label="Search agents" placeholder="Search by name or agent code" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />}
        />
    );
};

export default CreateCoachingModal;
