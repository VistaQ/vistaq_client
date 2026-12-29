import React, { useEffect, useRef, useState } from 'react';
import { Ellipsis, Pencil, Plus, Trash2, UserCheck, Users, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { User, UserRole, getRoleLabel, Group } from '../types';
import { apiCall } from '../services/apiClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { confirm } from '@/components/app/confirm';
import { PageHeader } from '@/components/app/PageHeader';
import { PersonAvatar } from '@/components/app/PersonAvatar';
import { SearchInput } from '@/components/app/SearchInput';
import { Segmented } from '@/components/app/Segmented';
import { EmptyState, LoadError } from '@/components/app/states';

type StatusFilter = 'active' | 'inactive' | 'all';

const isInactive = (user: User) => (user as { status?: string }).status === 'inactive';

const NEW_USER: Partial<User> = { name: '', email: '', role: UserRole.AGENT, group_id: '', agent_code: '', managedGroupIds: [] };

interface UserFormProps {
  /** Without an id, this is a new user. */
  user: Partial<User>;
  onSaved: () => void;
}

/** Mounted each time the dialog opens, so it always starts from the user it was given. */
const UserForm: React.FC<UserFormProps> = ({ user, onSaved }) => {
  const { addUser, updateUser } = useAuth();
  const [draft, setDraft] = useState<Partial<User>>(user);
  const [errors, setErrors] = useState<{ name?: string; email?: string; agentCode?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const isNew = !user.id;
  const savedRole = isNew ? undefined : user.role;

  const change = (updates: Partial<User>) => setDraft(prev => ({ ...prev, ...updates }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!draft.name) found.name = 'Enter a name.';
    if (!draft.email) found.email = 'Enter an email address.';
    if (isNew && draft.role === UserRole.AGENT && !draft.agent_code?.trim()) {
      found.agentCode = 'Enter an agent code. Every new agent needs an unused one.';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      if (user.id) {
        // Send the role only when it changed: the API refuses "group_leader" here, so sending
        // it back unchanged would block every edit to a group leader.
        const { name, email, role } = draft;
        await updateUser(user.id, { name, email, ...(role !== savedRole ? { role } : {}) });
      } else {
        await addUser(draft);
      }
    } catch (err: any) {
      setErrors({ form: err?.message || 'Failed to save the user. Please try again.' });
      setSaving(false);
      return;
    }
    onSaved();
  };

  return (
    <form noValidate onSubmit={handleSave} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>{isNew ? 'Add user' : 'Edit user'}</DialogTitle>
        <DialogDescription>
          {isNew
            ? 'Set groups, trainers and leaders in Group Management. To make someone a leader, add them as an agent first.'
            : 'Set groups, trainers and leaders in Group Management.'}
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="user-name">Name</FieldLabel>
            <Input id="user-name" value={draft.name ?? ''} onChange={e => change({ name: e.target.value })} required autoComplete="off" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'user-name-error' : undefined} />
            <FieldError id="user-name-error">{errors.name}</FieldError>
          </Field>

          <Field data-invalid={Boolean(errors.email)}>
            <FieldLabel htmlFor="user-email">Email</FieldLabel>
            <Input id="user-email" type="email" value={draft.email ?? ''} onChange={e => change({ email: e.target.value })} required autoComplete="off" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'user-email-error' : isNew ? 'user-email-hint' : undefined} />
            {isNew && <FieldDescription id="user-email-hint">Their sign-in codes are sent here. There's no password.</FieldDescription>}
            <FieldError id="user-email-error">{errors.email}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor="user-role">Role</FieldLabel>
            <NativeSelect id="user-role" value={draft.role} onChange={e => change({ role: e.target.value as UserRole })}>
              <NativeSelectOption value={UserRole.AGENT}>{getRoleLabel(UserRole.AGENT)}</NativeSelectOption>
              {/* Only to show a current leader's role: Group Management makes new ones */}
              {savedRole === UserRole.GROUP_LEADER && (
                <NativeSelectOption value={UserRole.GROUP_LEADER}>{getRoleLabel(UserRole.GROUP_LEADER)}</NativeSelectOption>
              )}
              <NativeSelectOption value={UserRole.TRAINER}>{getRoleLabel(UserRole.TRAINER)}</NativeSelectOption>
              <NativeSelectOption value={UserRole.MASTER_TRAINER}>{getRoleLabel(UserRole.MASTER_TRAINER)}</NativeSelectOption>
              <NativeSelectOption value={UserRole.ADMIN}>{getRoleLabel(UserRole.ADMIN)}</NativeSelectOption>
            </NativeSelect>
          </Field>

          {isNew && draft.role === UserRole.AGENT && (
            <Field data-invalid={Boolean(errors.agentCode)}>
              <FieldLabel htmlFor="user-agent-code">Agent code</FieldLabel>
              <Input id="user-agent-code" value={draft.agent_code ?? ''} onChange={e => change({ agent_code: e.target.value })} placeholder="e.g. AGT-12345" autoComplete="off" aria-invalid={Boolean(errors.agentCode)} aria-describedby={errors.agentCode ? 'user-agent-code-error' : undefined} />
              <FieldError id="user-agent-code-error">{errors.agentCode}</FieldError>
            </Field>
          )}
          {/* The API takes no agent code when a user is edited, so it is shown and not offered as a field. */}
          {!isNew && draft.role === UserRole.AGENT && user.agent_code && (
            <p className="text-sm text-muted-foreground">Agent code <span className="font-medium text-foreground">{user.agent_code}</span> can't be changed here.</p>
          )}

          <FieldError>{errors.form}</FieldError>
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save user'}</Button>
      </DialogFooter>
    </form>
  );
};

interface UserMenuProps {
  user: User;
  isSelf: boolean;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
  onDelete: () => void;
}

const UserMenu: React.FC<UserMenuProps> = ({ user, isSelf, onEdit, onDeactivate, onReactivate, onDelete }) => {
  // Runs once the menu has closed. Opening a dialog any earlier makes it remember the menu item,
  // which is gone by the time the dialog closes, and keyboard focus is lost.
  const chosen = useRef<(() => void) | null>(null);
  const choose = (action: () => void) => () => { chosen.current = action; };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`}><Ellipsis aria-hidden /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" onCloseAutoFocus={() => { chosen.current?.(); chosen.current = null; }}>
        <DropdownMenuItem onSelect={choose(onEdit)}><Pencil aria-hidden />Edit</DropdownMenuItem>
        {isInactive(user) ? (
          <DropdownMenuItem onSelect={choose(onReactivate)}><UserCheck aria-hidden />Reactivate</DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={isSelf} onSelect={choose(onDeactivate)}>
            <UserX aria-hidden />{isSelf ? "Can't deactivate yourself" : 'Deactivate'}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={choose(onDelete)}><Trash2 aria-hidden />Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const UserManagement: React.FC = () => {
  const { currentUser, deleteUser, deactivateUser, reactivateUser } = useAuth();

  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersFailed, setUsersFailed] = useState(false);
  const [groupsFailed, setGroupsFailed] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('active');

  const [formOpen, setFormOpen] = useState(false);
  const [formUser, setFormUser] = useState<Partial<User>>(NEW_USER);
  const opener = useRef<HTMLElement | null>(null);

  const fetchData = async () => {
    const [usersRes, groupsRes] = await Promise.allSettled([apiCall('/users'), apiCall('/groups')]);
    setUsersFailed(usersRes.status === 'rejected');
    setGroupsFailed(groupsRes.status === 'rejected');
    if (usersRes.status === 'fulfilled') {
      const raw = Array.isArray(usersRes.value?.data) ? usersRes.value.data : [];
      setUsers(raw.map((u: any) => ({ ...u, managedGroupIds: u.managed_group_ids ?? [] })));
    }
    if (groupsRes.status === 'fulfilled') setGroups(Array.isArray(groupsRes.value?.data) ? groupsRes.value.data : []);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const retry = () => { setLoading(true); fetchData(); };

  const term = searchTerm.toLowerCase();
  const filteredUsers = users.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(term) || user.email.toLowerCase().includes(term);
    const matchesRole = filterRole === 'all' || user.role === filterRole;
    const matchesStatus = filterStatus === 'all' || (filterStatus === 'inactive') === isInactive(user);
    return matchesSearch && matchesRole && matchesStatus;
  });
  const isFiltered = Boolean(searchTerm) || filterRole !== 'all' || filterStatus !== 'active';

  const openForm = (user: Partial<User>) => { setFormUser(user); setFormOpen(true); };

  const setStatus = (id: string, status: 'active' | 'inactive') =>
    setUsers(prev => prev.map(u => (u.id === id ? { ...u, status } as User : u)));

  const handleDeactivate = async (user: User) => {
    const ok = await confirm({
      title: `Deactivate ${user.name}?`,
      description: 'This ends their session now and stops them signing in. You can reactivate them at any time.',
      action: 'Deactivate user',
    });
    if (!ok) return;
    try {
      await deactivateUser(user.id);
      setStatus(user.id, 'inactive');
    } catch (err: any) {
      toast.error(`${user.name} was not deactivated`, { description: err?.message || 'Please try again.' });
    }
  };

  const handleReactivate = async (user: User) => {
    try {
      await reactivateUser(user.id);
      setStatus(user.id, 'active');
    } catch (err: any) {
      toast.error(`${user.name} was not reactivated`, { description: err?.message || 'Please try again.' });
    }
  };

  const handleDelete = async (user: User) => {
    const ok = await confirm({
      title: `Delete ${user.name}?`,
      description: "This can't be undone.",
      action: 'Delete user',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteUser(user.id);
    } catch (err: any) {
      toast.error(`${user.name} was not deleted`, { description: err?.message || 'Please try again.' });
      return;
    }
    fetchData();
  };

  const groupText = (user: User) => {
    if (user.role === UserRole.TRAINER) {
      const count = user.managedGroupIds?.length ?? 0;
      return count > 0 ? `Manages ${count} ${count === 1 ? 'group' : 'groups'}` : 'No groups assigned';
    }
    return groups.find(g => g.id === user.group_id)?.name;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="User Management"
        description="Add, edit, deactivate and remove users."
        actions={<Button onClick={() => openForm(NEW_USER)}><Plus aria-hidden />Add user</Button>}
      />

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput label="Search users by name or email" placeholder="Search users..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full sm:w-72" />
        <NativeSelect aria-label="Role" value={filterRole} onChange={e => setFilterRole(e.target.value)} className="max-sm:flex-1">
          <NativeSelectOption value="all">All roles</NativeSelectOption>
          {[UserRole.ADMIN, UserRole.MASTER_TRAINER, UserRole.TRAINER, UserRole.GROUP_LEADER, UserRole.AGENT].map(role => (
            <NativeSelectOption key={role} value={role}>{getRoleLabel(role)}</NativeSelectOption>
          ))}
        </NativeSelect>
        <Segmented<StatusFilter>
          label="Status"
          value={filterStatus}
          onChange={setFilterStatus}
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]}
        />
      </div>

      {usersFailed && <LoadError title="Users didn't load" onRetry={retry} />}
      {!usersFailed && groupsFailed && <LoadError title="Group names didn't load" onRetry={retry}>Users are listed without their group.</LoadError>}

      {loading ? (
        <Card className="gap-4 px-4" aria-busy="true" aria-label="Loading users">
          {[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-10 w-full" />)}
        </Card>
      ) : usersFailed && users.length === 0 ? null : filteredUsers.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title={users.length === 0 ? 'No users yet' : 'No users match your search'}
            action={isFiltered && (
              <Button variant="outline" onClick={() => { setSearchTerm(''); setFilterRole('all'); setFilterStatus('active'); }}>Clear filters</Button>
            )}
          />
        </Card>
      ) : (
        <Card className="py-0">
          {/* Below md the other columns fold into the first cell, so each row reads as a list item. */}
          <Table>
            <TableHeader className="max-md:sr-only">
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4 md:w-[38%]">Name</TableHead>
                <TableHead className="max-md:hidden">Role</TableHead>
                <TableHead className="max-md:hidden">Agent code</TableHead>
                <TableHead className="max-md:hidden">Group</TableHead>
                <TableHead className="max-md:hidden">Status</TableHead>
                <TableHead className="w-px"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map(user => {
                const inactive = isInactive(user);
                const group = groupText(user);
                return (
                  <TableRow key={user.id}>
                    <TableCell className="py-3 pl-4 whitespace-normal">
                      <div className="flex items-start gap-3 md:items-center">
                        <PersonAvatar name={user.name} />
                        <div className="min-w-0">
                          <p className="font-medium wrap-anywhere">{user.name}</p>
                          <p className="wrap-anywhere text-muted-foreground">{user.email}</p>
                          <p className="mt-1 text-xs text-muted-foreground md:hidden">
                            {[getRoleLabel(user.role), user.agent_code, group].filter(Boolean).join(' · ')}
                          </p>
                          {inactive && <Badge variant="secondary" className="mt-1.5 md:hidden">Inactive</Badge>}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-md:hidden">{getRoleLabel(user.role)}</TableCell>
                    <TableCell className="tabular-nums max-md:hidden">{user.agent_code || <span className="text-muted-foreground">–</span>}</TableCell>
                    <TableCell className="whitespace-normal max-md:hidden">{group || <span className="text-muted-foreground">–</span>}</TableCell>
                    <TableCell className="max-md:hidden">{inactive ? <Badge variant="secondary">Inactive</Badge> : <Badge variant="success">Active</Badge>}</TableCell>
                    <TableCell className="pr-3 text-right align-top md:align-middle">
                      <UserMenu
                        user={user}
                        isSelf={user.id === currentUser?.id}
                        onEdit={() => openForm(user)}
                        onDeactivate={() => handleDeactivate(user)}
                        onReactivate={() => handleReactivate(user)}
                        onDelete={() => handleDelete(user)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        {/* Only its own buttons close the form, so a stray click or key can't throw away typed text. */}
        <DialogContent
          className="sm:max-w-lg"
          onInteractOutside={e => e.preventDefault()}
          onEscapeKeyDown={e => e.preventDefault()}
          // Radix gives focus back to a DialogTrigger only, and this dialog opens without one.
          onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }}
          onCloseAutoFocus={e => { e.preventDefault(); opener.current?.focus(); }}
        >
          <UserForm user={formUser} onSaved={() => { setFormOpen(false); fetchData(); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
};

// Returning null here, before any hooks, is safe because UserManagement owns all of them.
const AdminUsers: React.FC = () => {
  const { currentUser } = useAuth();
  if (!currentUser || currentUser.role !== UserRole.ADMIN) return null;
  return <UserManagement />;
};

export default AdminUsers;
