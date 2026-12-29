import React, { useEffect, useRef, useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole, Group, User } from '../types';
import { apiCall } from '../services/apiClient';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { SearchInput } from '@/components/app/SearchInput';
import { EmptyState, LoadError } from '@/components/app/states';

const isAgentOrLeader = (u: User) => u.role === UserRole.AGENT || u.role === UserRole.GROUP_LEADER;
const matches = (u: User, search: string) =>
  u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase());
const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);

const membersOf = (users: User[], groupId: string) => users.filter(u => u.group_id === groupId && isAgentOrLeader(u));
const trainersOf = (users: User[], groupId: string) => users.filter(u => u.role === UserRole.TRAINER && u.managedGroupIds?.includes(groupId));

interface PeoplePickerProps {
  legend: string;
  hint?: React.ReactNode;
  people: User[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  search: { label: string; placeholder: string };
  /** An extra line under a person, for example the group they are in now. */
  note?: (person: User, selected: boolean) => string | null;
  empty: string;
}

/** Tick people from a searchable list. Whoever was picked when the form opened comes first, and rows don't move after that. */
const PeoplePicker: React.FC<PeoplePickerProps> = ({ legend, hint, people, selectedIds, onToggle, search, note, empty }) => {
  const [term, setTerm] = useState('');
  const [pickedAtStart] = useState(() => new Set(selectedIds));
  const shown = people
    .filter(p => matches(p, term))
    .sort((a, b) => Number(pickedAtStart.has(b.id)) - Number(pickedAtStart.has(a.id)));
  const count = people.filter(p => selectedIds.includes(p.id)).length;

  return (
    <FieldSet className="min-w-0 gap-2">
      <FieldLegend variant="label" className="mb-2">
        {legend} <span className="font-normal text-muted-foreground tabular-nums">({count} selected)</span>
      </FieldLegend>
      {hint}
      <SearchInput
        label={search.label}
        placeholder={search.placeholder}
        value={term}
        onChange={e => setTerm(e.target.value)}
        // Enter here would save the whole group while the person is still searching.
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
      />
      {shown.length === 0 ? <p className="py-4 text-sm text-muted-foreground">{empty}</p> : (
        <ul className="-mx-2">
          {shown.map(p => {
            const selected = selectedIds.includes(p.id);
            const extra = note?.(p, selected);
            return (
              <li key={p.id}>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted">
                  <Checkbox checked={selected} onCheckedChange={() => onToggle(p.id)} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere">{p.name}</span>
                    <span className="block wrap-anywhere text-muted-foreground">{p.email}</span>
                    {extra && <span className={`block text-xs ${selected ? 'font-medium text-warning' : 'text-muted-foreground'}`}>{extra}</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </FieldSet>
  );
};

interface GroupFormProps {
  /** Null when creating a group. */
  group: Group | null;
  groups: Group[];
  users: User[];
  onSaved: () => void;
}

/** Mounted each time the dialog opens, so it always starts from the group it was given. */
const GroupForm: React.FC<GroupFormProps> = ({ group, groups, users, onSaved }) => {
  const { addGroup, updateGroup } = useAuth();
  const trainersBefore = group ? trainersOf(users, group.id) : [];

  const [name, setName] = useState(group?.name ?? '');
  // Deleting a user leaves their id on the group they led. Sending it back makes the API refuse the whole save.
  const leaderDeleted = Boolean(group?.leader_id) && !users.some(u => u.id === group?.leader_id);
  const [leaderId, setLeaderId] = useState(leaderDeleted ? '' : group?.leader_id ?? '');
  const [trainerIds, setTrainerIds] = useState<string[]>(trainersBefore.map(t => t.id));
  const [memberIds, setMemberIds] = useState<string[]>(() => {
    if (!group) return [];
    return group.memberIds && group.memberIds.length > 0 ? group.memberIds : membersOf(users, group.id).map(m => m.id);
  });
  const [errors, setErrors] = useState<{ name?: string; leader?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  /** The other group this person is in. Choosing them here takes them out of it. */
  const otherGroup = (person?: User) =>
    person?.group_id && person.group_id !== group?.id ? groups.find(g => g.id === person.group_id)?.name ?? 'another group' : null;

  const people = users.filter(isAgentOrLeader);
  const leaderMovesFrom = otherGroup(people.find(p => p.id === leaderId));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setErrors({ name: 'Enter a group name.' });
      document.getElementById('group-name')?.focus();
      return;
    }
    if (group?.leader_id && !leaderDeleted && !leaderId) {
      setErrors({ leader: "A group can't go back to having no leader. Choose another leader." });
      document.getElementById('group-leader')?.focus();
      return;
    }
    setErrors({});

    const finalMemberIds = leaderId && !memberIds.includes(leaderId) ? [...memberIds, leaderId] : memberIds;
    setSaving(true);
    try {
      if (group?.id) await updateGroup(group.id, name, leaderId, trainerIds, finalMemberIds);
      else await addGroup(name, leaderId, trainerIds, finalMemberIds);
    } catch (err: any) {
      setErrors(leaderDeleted && leaderId && err?.status === 404
        // The API looks up the old leader to change their role, and there is nobody to find.
        ? { leader: 'A new leader can\'t be set yet, because the previous one\'s account was deleted. Choose "No leader" to save the rest.' }
        : { form: err?.message || 'Failed to save the group. Please try again.' });
      setSaving(false);
      return;
    }
    onSaved();
  };

  return (
    <form noValidate onSubmit={handleSave} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>{group ? 'Edit group' : 'Create group'}</DialogTitle>
        <DialogDescription>Choose who leads the group, who trains it and who is in it.</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="group-name">Group name</FieldLabel>
              <Input id="group-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. The Avengers" required autoComplete="off" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'group-name-error' : undefined} />
              <FieldError id="group-name-error">{errors.name}</FieldError>
            </Field>

            <Field data-invalid={Boolean(errors.leader)}>
              <FieldLabel htmlFor="group-leader">Group leader</FieldLabel>
              <NativeSelect id="group-leader" value={leaderId} onChange={e => setLeaderId(e.target.value)} aria-invalid={Boolean(errors.leader)} aria-describedby={errors.leader ? 'group-leader-error' : leaderMovesFrom || leaderDeleted ? 'group-leader-hint' : undefined}>
                <NativeSelectOption value="">No leader</NativeSelectOption>
                {people.map(p => {
                  const other = otherGroup(p);
                  return <NativeSelectOption key={p.id} value={p.id}>{p.name}{other ? ` (in ${other})` : ''}</NativeSelectOption>;
                })}
              </NativeSelect>
              {leaderDeleted && !leaderMovesFrom && !errors.leader && <FieldDescription id="group-leader-hint">The previous leader's account was deleted.</FieldDescription>}
              {leaderMovesFrom && <FieldDescription id="group-leader-hint">Currently in: {leaderMovesFrom}. Saving moves them to this group.</FieldDescription>}
              <FieldError id="group-leader-error">{errors.leader}</FieldError>
            </Field>

            <PeoplePicker
              legend="Trainers"
              people={users.filter(u => u.role === UserRole.TRAINER)}
              selectedIds={trainerIds}
              onToggle={id => setTrainerIds(prev => toggle(prev, id))}
              search={{ label: 'Search trainers by name or email', placeholder: 'Search trainers...' }}
              empty="No trainers found."
              hint={trainersBefore.length > 0 && trainerIds.length === 0 && (
                // The API can swap a group's trainers but not remove the last one, so say so before they save.
                <p role="status" className="text-sm text-warning">
                  A group can't go back to having no trainers. Saving now keeps {trainersBefore.map(t => t.name).join(', ')}.
                </p>
              )}
            />
          </div>

          <PeoplePicker
            legend="Agents"
            people={people.filter(p => p.id !== leaderId)}
            selectedIds={memberIds}
            onToggle={id => setMemberIds(prev => toggle(prev, id))}
            search={{ label: 'Search agents by name or email', placeholder: 'Search agents...' }}
            empty="No agents found."
            hint={leaderId && <p className="text-sm text-muted-foreground">The leader is included automatically.</p>}
            note={(person, selected) => {
              const other = otherGroup(person);
              if (!other) return null;
              return selected ? `Currently in: ${other}. Will move to this group.` : `Currently in: ${other}`;
            }}
          />
        </div>
      </DialogBody>
      {errors.form && <FieldError className="border-t px-5 pt-4">{errors.form}</FieldError>}
      <DialogFooter className={errors.form ? 'border-t-0' : undefined}>
        <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : group ? 'Save group' : 'Create group'}</Button>
      </DialogFooter>
    </form>
  );
};

const GroupManagement: React.FC = () => {
  const [groups, setGroups] = useState<Group[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [formGroup, setFormGroup] = useState<Group | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // Groups and people come from two requests. With either one missing, the form would open without
  // the group's real trainers and members, and saving it could change them. So both must load.
  const fetchData = async () => {
    try {
      const [groupsRes, usersRes] = await Promise.all([apiCall('/groups'), apiCall('/users')]);
      setGroups(Array.isArray(groupsRes?.data) ? groupsRes.data : []);
      const rawUsers = Array.isArray(usersRes?.data) ? usersRes.data : [];
      setUsers(rawUsers.map((u: any) => ({ ...u, managedGroupIds: u.managed_group_ids ?? [] })));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const filteredGroups = groups.filter(g => g.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const openForm = (group: Group | null) => { setFormGroup(group); setFormOpen(true); };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Group Management"
        description="Set each group's leader, trainers and agents."
        actions={<Button onClick={() => openForm(null)} disabled={loading || failed}><Plus aria-hidden />Create group</Button>}
      />

      {loading ? (
        <Card className="gap-4 px-4" aria-busy="true" aria-label="Loading groups">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
        </Card>
      ) : failed ? (
        <LoadError title="Groups didn't load" onRetry={() => { setLoading(true); fetchData(); }} />
      ) : (
        <>
          <SearchInput label="Search groups by name" placeholder="Search groups..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full sm:w-72" />
          {filteredGroups.length === 0 ? (
            <Card>
              {groups.length === 0
                ? <EmptyState icon={Layers} title="No groups yet">Create a group, then choose its leader, trainers and agents.</EmptyState>
                : <EmptyState icon={Layers} title="No groups match your search" action={<Button variant="outline" onClick={() => setSearchTerm('')}>Clear search</Button>} />}
            </Card>
          ) : (
            <Card className="py-0">
              {/* Below md the other columns fold into the first cell, so each row reads as a list item. */}
              <Table>
                <TableHeader className="max-md:sr-only">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Group</TableHead>
                    <TableHead className="max-md:hidden">Leader</TableHead>
                    <TableHead className="max-md:hidden">Trainers</TableHead>
                    <TableHead className="text-right max-md:hidden">Members</TableHead>
                    <TableHead className="w-px"><span className="sr-only">Edit</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredGroups.map(group => {
                    const members = membersOf(users, group.id).length;
                    const leader = users.find(u => u.id === group.leader_id)?.name;
                    const trainers = trainersOf(users, group.id).map(t => t.name).join(', ');
                    return (
                      <TableRow key={group.id}>
                        <TableCell className="py-3 pl-4 align-top whitespace-normal md:align-middle">
                          <p className="font-medium wrap-anywhere">{group.name}</p>
                          <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-muted-foreground md:hidden">
                            <dt>Leader</dt><dd className="wrap-anywhere text-foreground">{leader ?? 'Unassigned'}</dd>
                            <dt>Trainers</dt><dd className="wrap-anywhere text-foreground">{trainers || 'None'}</dd>
                            <dt>Members</dt><dd className="text-foreground tabular-nums">{members}</dd>
                          </dl>
                        </TableCell>
                        <TableCell className="whitespace-normal max-md:hidden">{leader ?? <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                        <TableCell className="whitespace-normal max-md:hidden">{trainers || <span className="text-muted-foreground">None</span>}</TableCell>
                        <TableCell className="text-right tabular-nums max-md:hidden">{members}</TableCell>
                        <TableCell className="pr-3 pl-6 text-right align-top md:align-middle">
                          <Button variant="outline" size="sm" aria-label={`Edit ${group.name}`} onClick={() => openForm(group)}>Edit</Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        {/* Only its own buttons close the form, so a stray click or key can't throw away the choices made. */}
        <DialogContent
          className="sm:max-w-3xl"
          onInteractOutside={e => e.preventDefault()}
          onEscapeKeyDown={e => e.preventDefault()}
          // Radix gives focus back to a DialogTrigger only, and this dialog opens without one.
          onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }}
          onCloseAutoFocus={e => { e.preventDefault(); opener.current?.focus(); }}
        >
          <GroupForm group={formGroup} groups={groups} users={users} onSaved={() => { setFormOpen(false); fetchData(); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
};

// Returning null here, before any hooks, is safe because GroupManagement owns all of them.
const AdminGroups: React.FC = () => {
  const { currentUser } = useAuth();
  if (!currentUser || currentUser.role !== UserRole.ADMIN) return null;
  return <GroupManagement />;
};

export default AdminGroups;
