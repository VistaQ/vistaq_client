import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { User, Group, UserRole } from '../types';
import { apiCall, withReference, type ApiError } from '../services/apiClient';
import { formatRM } from '../utils/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { PageHeader } from '@/components/app/PageHeader';

type FormError = { at: 'details' | 'fyct' | 'fyc' | 'targets'; message: string };

const READ_ONLY = 'border-transparent bg-muted';

const perMonth = (target: string) => {
  const year = parseFloat(target);
  return isNaN(year) ? null : `About ${formatRM(year / 12)} a month`;
};

const Profile: React.FC = () => {
  const { currentUser, updateProfile, refreshCurrentUser } = useAuth();

  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsState, setGroupsState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [groupsError, setGroupsError] = useState<ApiError | null>(null);
  const [salesTarget, setSalesTarget] = useState<string>('');   // FYCt target
  const [fycTarget, setFycTarget] = useState<string>('');       // FYC target
  const [formData, setFormData] = useState<Partial<User>>({});
  const [saving, setSaving] = useState<'details' | 'targets' | null>(null);
  const [error, setError] = useState<FormError | null>(null);

  const fetchGroups = () => {
    setGroupsState('loading');
    apiCall('/groups')
      .then(res => { setGroups(Array.isArray(res.data) ? res.data : []); setGroupsState('ready'); })
      .catch(e => { setGroupsError(e); setGroupsState('failed'); });
  };

  useEffect(() => {
    refreshCurrentUser();
    fetchGroups();
  }, []);

  // AuthContext replaces currentUser with a fresh copy on load, after each save and whenever the
  // tab regains focus. Both effects watch the saved values, not the object, so a refresh that
  // changes nothing leaves half-typed edits alone.
  useEffect(() => {
    if (!currentUser) return;
    setFormData({
      name: currentUser.name,
      email: currentUser.email,
      agent_code: currentUser.agent_code || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.name, currentUser?.email, currentUser?.agent_code]);

  useEffect(() => {
    if (!currentUser) return;
    // Targets now live on the user record. Prefer the server value; fall back to
    // any legacy localStorage value so pre-migration targets still prefill once.
    setSalesTarget(
      currentUser.fyct_target != null
        ? String(currentUser.fyct_target)
        : (localStorage.getItem(`salesTarget_${currentUser.id}`) ?? '')
    );
    setFycTarget(
      currentUser.fyc_target != null
        ? String(currentUser.fyc_target)
        : (localStorage.getItem(`fycTarget_${currentUser.id}`) ?? '')
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.fyct_target, currentUser?.fyc_target]);

  if (!currentUser) return null;

  const groupName = groups.find(g => g.id === currentUser.group_id)?.name
    ?? (!currentUser.group_id || groupsState === 'ready' ? 'Unassigned' : groupsState === 'loading' ? 'Loading...' : 'Not available');
  const groupFailed = groupsState === 'failed' && Boolean(currentUser.group_id);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving('details');
    try {
      await updateProfile({
        name: formData.name,
        email: formData.email,
      });
      toast.success('Profile updated');
    } catch (err: any) {
      setError({ at: 'details', message: err?.message || 'Failed to update profile.' });
    } finally {
      setSaving(null);
    }
  };

  const canSetTarget = currentUser.role === UserRole.AGENT || currentUser.role === UserRole.GROUP_LEADER;

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const fyctVal = parseFloat(salesTarget.replace(/,/g, ''));
    const fycVal = parseFloat(fycTarget.replace(/,/g, ''));

    if (isNaN(fyctVal) || fyctVal <= 0) {
      setError({ at: 'fyct', message: 'Please enter a valid FYCt target greater than 0.' });
      return;
    }
    if (fycTarget.trim() && (isNaN(fycVal) || fycVal <= 0)) {
      setError({ at: 'fyc', message: 'Please enter a valid FYC target greater than 0, or leave it blank.' });
      return;
    }

    setSaving('targets');
    try {
      // Persist to the user record (server). fyc_target is null when left blank.
      await updateProfile({
        fyct_target: fyctVal,
        fyc_target: fycTarget.trim() && fycVal > 0 ? fycVal : null,
      });
      // Clear legacy localStorage now that the server is the source of truth.
      localStorage.removeItem(`salesTarget_${currentUser.id}`);
      localStorage.removeItem(`fycTarget_${currentUser.id}`);
      toast.success('Targets saved');
    } catch (err: any) {
      setError({ at: 'targets', message: err?.message || 'Failed to save targets. Please try again.' });
    } finally {
      setSaving(null);
    }
  };

  const errorAt = (at: FormError['at']) => (error?.at === at ? error.message : undefined);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="My profile" />

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>Personal details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpdateProfile}>
            <FieldGroup>
              <div className="grid items-start gap-5 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="profile-name">Full name</FieldLabel>
                  <Input id="profile-name" type="text" autoComplete="name" value={formData.name || ''} onChange={e => setFormData({ ...formData, name: e.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-email">Email address</FieldLabel>
                  <Input id="profile-email" type="email" autoComplete="email" value={formData.email || ''} onChange={e => setFormData({ ...formData, email: e.target.value })} aria-describedby="profile-email-hint" />
                  <FieldDescription id="profile-email-hint">Your sign-in codes are sent to this address.</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-code">Agent code</FieldLabel>
                  <Input id="profile-code" type="text" readOnly value={formData.agent_code || 'None'} className={READ_ONLY} aria-describedby="profile-code-hint" />
                  <FieldDescription id="profile-code-hint">Only an administrator can change this.</FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="profile-group">Group</FieldLabel>
                  <Input id="profile-group" type="text" readOnly value={groupName} className={READ_ONLY} aria-describedby="profile-group-hint" />
                  {groupFailed ? (
                    <div className="flex items-center justify-between gap-3">
                      <FieldError id="profile-group-hint" className="wrap-anywhere">{withReference("Your group didn't load.", groupsError)}</FieldError>
                      <Button variant="outline" size="sm" type="button" onClick={fetchGroups}>Try again</Button>
                    </div>
                  ) : (
                    <FieldDescription id="profile-group-hint">Only an administrator can change this.</FieldDescription>
                  )}
                </Field>
              </div>
              <FieldError>{errorAt('details')}</FieldError>
              <div>
                <Button type="submit" disabled={saving !== null}>{saving === 'details' && <Spinner />} Save changes</Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      {canSetTarget && (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Annual sales targets</CardTitle>
            <CardDescription>Your Dashboard and Sales Report measure progress and shortage against these.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveTarget}>
              <FieldGroup>
                <div className="grid items-start gap-5 sm:grid-cols-2">
                  <Field data-invalid={!!errorAt('fyct')}>
                    <FieldLabel htmlFor="profile-fyct">FYCt target</FieldLabel>
                    <InputGroup>
                      <InputGroupAddon>RM</InputGroupAddon>
                      <InputGroupInput id="profile-fyct" type="number" value={salesTarget} onChange={e => setSalesTarget(e.target.value)} placeholder="e.g. 400000" aria-invalid={!!errorAt('fyct')} aria-describedby="profile-fyct-hint" />
                    </InputGroup>
                    {errorAt('fyct')
                      ? <FieldError id="profile-fyct-hint">{errorAt('fyct')}</FieldError>
                      : <FieldDescription id="profile-fyct-hint">{perMonth(salesTarget) ?? 'Required'}</FieldDescription>}
                  </Field>
                  <Field data-invalid={!!errorAt('fyc')}>
                    <FieldLabel htmlFor="profile-fyc">FYC target (optional)</FieldLabel>
                    <InputGroup>
                      <InputGroupAddon>RM</InputGroupAddon>
                      <InputGroupInput id="profile-fyc" type="number" value={fycTarget} onChange={e => setFycTarget(e.target.value)} placeholder="e.g. 300000" aria-invalid={!!errorAt('fyc')} aria-describedby="profile-fyc-hint" />
                    </InputGroup>
                    {errorAt('fyc')
                      ? <FieldError id="profile-fyc-hint">{errorAt('fyc')}</FieldError>
                      : <FieldDescription id="profile-fyc-hint">{perMonth(fycTarget) ?? 'If blank, your FYCt target is used.'}</FieldDescription>}
                  </Field>
                </div>
                <FieldError>{errorAt('targets')}</FieldError>
                <div>
                  <Button type="submit" disabled={saving !== null}>{saving === 'targets' && <Spinner />} Save targets</Button>
                </div>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default Profile;
