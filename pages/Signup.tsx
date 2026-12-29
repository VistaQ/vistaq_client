import React, { useState, useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { LoginLocationState } from './Login';
import { AuthShell } from '@/components/app/AuthShell';
import { apiCall, withReference, type ApiError } from '../services/apiClient';
import { CircleAlert, WifiOff } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';

type PublicGroup = { id: string; name: string };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getRegisterErrorMessage = (err: any): { field: 'general' | 'email' | 'agentCode' | 'group'; message: string } => {
  const msg: string = err?.message || 'An error occurred. Please try again.';
  const status: number = err?.status;

  if (!status && (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('failed to'))) {
    return { field: 'general', message: 'Unable to connect. Please check your internet connection and try again.' };
  }
  if (status >= 500) {
    return { field: 'general', message: withReference('Our servers are experiencing issues. Please try again in a few minutes.', err) };
  }
  switch (status) {
    case 409:
      return { field: 'email', message: 'An account with this email already exists.' };
    case 404:
      return { field: 'group', message: 'That group is no longer available. Please select another.' };
    case 429:
      return { field: 'general', message: 'Too many registration attempts. Please wait a moment and try again.' };
    case 400:
      if (msg.toLowerCase().includes('agent code')) return { field: 'agentCode', message: msg };
      if (msg.toLowerCase().includes('email')) return { field: 'email', message: msg };
      return { field: 'general', message: msg };
    default:
      return { field: 'general', message: msg };
  }
};

const Signup: React.FC = () => {
  const { register, requestLoginCode, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // All hooks must be declared before any conditional return
  const [publicGroups, setPublicGroups] = useState<PublicGroup[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [agentCode, setAgentCode] = useState('');
  const [groupId, setGroupId] = useState('');
  const [location, setLocation] = useState('');
  const [isAgreed, setIsAgreed] = useState(false);

  // Field-level errors
  const [nameError, setNameError] = useState('');
  const [agentCodeError, setAgentCodeError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [groupError, setGroupError] = useState('');
  const [locationError, setLocationError] = useState('');
  const [generalError, setGeneralError] = useState('');
  const [isNetworkError, setIsNetworkError] = useState(false);

  const [loading, setLoading] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [groupsLoadError, setGroupsLoadError] = useState<ApiError | null>(null);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const fetchPublicGroups = () => {
    setGroupsLoadError(null);
    apiCall('/public/groups').then((res: any) => {
      const items: PublicGroup[] = Array.isArray(res.data) ? res.data : [];
      setPublicGroups(items);
      setGroupsLoaded(true);
    }).catch(setGroupsLoadError);
  };

  useEffect(() => {
    fetchPublicGroups();
  }, []);

  // Redirect authenticated users away from signup
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const clearErrors = () => {
    setNameError('');
    setAgentCodeError('');
    setEmailError('');
    setGroupError('');
    setLocationError('');
    setGeneralError('');
    setIsNetworkError(false);
  };

  const validate = (): boolean => {
    let valid = true;
    if (name.trim().length < 2) {
      setNameError('Full name must be at least 2 characters.');
      valid = false;
    }
    if (!agentCode.trim()) {
      setAgentCodeError('Agent code is required.');
      valid = false;
    }
    if (!EMAIL_REGEX.test(email)) {
      setEmailError('Please enter a valid email address.');
      valid = false;
    }
    if (!groupId) {
      setGroupError('Please select a group.');
      valid = false;
    }
    if (!location.trim()) {
      setLocationError('Location is required.');
      valid = false;
    }
    return valid;
  };

  /** The button is at the bottom of a long form, so an error above it can be off screen on a phone. */
  const focusFirstError = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearErrors();

    if (!validate()) {
      focusFirstError();
      return;
    }

    setLoading(true);
    try {
      await register(name, email, groupId, agentCode, location);
      // The account exists from here on, so a failure to send the code is not a registration
      // error: Login then opens on its email step, where they can ask for the code themselves.
      const session = await requestLoginCode(email).catch(() => undefined);
      navigate('/login', { replace: true, state: { email, session, registered: true } satisfies LoginLocationState });
    } catch (err: any) {
      const { field, message } = getRegisterErrorMessage(err);

      if (err?.status === 429) {
        setRateLimited(true);
        setTimeout(() => setRateLimited(false), 30000);
      }
      if (err?.status === 404) {
        fetchPublicGroups();
        setGroupId('');
      }

      if (field === 'email') setEmailError(message);
      else if (field === 'agentCode') setAgentCodeError(message);
      else if (field === 'group') setGroupError(message);
      else {
        setGeneralError(message);
        if (!err?.status) setIsNetworkError(true);
      }
      focusFirstError();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      line="Join the sales team"
      title="Create your account"
      other={{ question: 'Already have an account?', to: '/login', label: 'Sign in' }}
    >
      <form ref={formRef} onSubmit={handleSubmit}>
        <FieldGroup>
          <Field data-invalid={!!nameError}>
            <FieldLabel htmlFor="signup-name">Full name</FieldLabel>
            <Input
              id="signup-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => { setName(e.target.value); setNameError(''); }}
              placeholder="John Doe"
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'signup-name-error' : undefined}
            />
            <FieldError id="signup-name-error">{nameError}</FieldError>
          </Field>

          <Field data-invalid={!!agentCodeError}>
            <FieldLabel htmlFor="signup-agent-code">Agent code</FieldLabel>
            <Input
              id="signup-agent-code"
              type="text"
              autoComplete="off"
              value={agentCode}
              onChange={(e) => { setAgentCode(e.target.value); setAgentCodeError(''); }}
              placeholder="e.g. AGT-12345"
              aria-invalid={!!agentCodeError}
              aria-describedby="signup-agent-code-note"
            />
            {agentCodeError
              ? <FieldError id="signup-agent-code-note">{agentCodeError}</FieldError>
              : <FieldDescription id="signup-agent-code-note">Provided by your group leader or administrator.</FieldDescription>
            }
          </Field>

          <Field data-invalid={!!emailError}>
            <FieldLabel htmlFor="signup-email">Email address</FieldLabel>
            <Input
              id="signup-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setEmailError(''); }}
              placeholder="you@company.com"
              aria-invalid={!!emailError}
              aria-describedby={emailError ? 'signup-email-error' : undefined}
            />
            {emailError && (
              <div>
                <FieldError id="signup-email-error">{emailError}</FieldError>
                {emailError.toLowerCase().includes('already') && (
                  <Link to="/login" className="mt-1 inline-block py-1 font-medium text-primary underline underline-offset-4">Sign in instead</Link>
                )}
              </div>
            )}
          </Field>

          <Field data-invalid={!!groupError}>
            <FieldLabel htmlFor="signup-group">Group</FieldLabel>
            <NativeSelect
              id="signup-group"
              className="w-full"
              value={groupId}
              onChange={(e) => { setGroupId(e.target.value); setGroupError(''); }}
              aria-invalid={!!groupError}
              aria-describedby="signup-group-note"
            >
              <NativeSelectOption value="" disabled>Select your group</NativeSelectOption>
              {publicGroups.map(g => (
                <NativeSelectOption key={g.id} value={g.id}>{g.name}</NativeSelectOption>
              ))}
            </NativeSelect>
            {groupError && <FieldError id="signup-group-note">{groupError}</FieldError>}
            {groupsLoadError ? (
              <div className="flex items-center justify-between gap-3">
                <FieldError id={groupError ? undefined : 'signup-group-note'} className="wrap-anywhere">{withReference('Could not load groups.', groupsLoadError)}</FieldError>
                <Button variant="outline" size="sm" type="button" onClick={fetchPublicGroups} className="w-auto">Try again</Button>
              </div>
            ) : !groupError && (
              <FieldDescription id="signup-group-note">
                {groupsLoaded && publicGroups.length === 0
                  ? 'There are no groups to choose from yet. Contact support for help.'
                  : 'Select the group assigned by your trainer.'}
              </FieldDescription>
            )}
          </Field>

          <Field data-invalid={!!locationError}>
            <FieldLabel htmlFor="signup-location">Location</FieldLabel>
            <Input
              id="signup-location"
              type="text"
              value={location}
              onChange={(e) => { setLocation(e.target.value); setLocationError(''); }}
              placeholder="e.g. Kuala Lumpur"
              aria-invalid={!!locationError}
              aria-describedby={locationError ? 'signup-location-error' : undefined}
            />
            <FieldError id="signup-location-error">{locationError}</FieldError>
          </Field>

          <div className="flex items-start gap-3">
            <Checkbox id="compliance" checked={isAgreed} onCheckedChange={(checked) => setIsAgreed(checked === true)} className="mt-0.5" />
            {/* The policy opens in its own tab, because leaving this page would empty the form. `opener` lets its Back button close that tab. */}
            <label htmlFor="compliance" className="leading-relaxed text-muted-foreground">
              I acknowledge that I have read and understood the{' '}
              <Link to="/privacy-policy" target="_blank" rel="opener" className="font-medium text-primary underline underline-offset-4">Privacy Policy</Link>,
              {' '}and I consent to the collection and processing of my Personal Data in accordance with the Personal Data Protection Act 2010 (Malaysia).
            </label>
          </div>

          {generalError && (
            <Alert variant="destructive" className="border-transparent bg-destructive-soft">
              {isNetworkError ? <WifiOff aria-hidden /> : <CircleAlert aria-hidden />}
              <AlertTitle>{isNetworkError ? 'Connection error' : 'Registration failed'}</AlertTitle>
              <AlertDescription>{generalError}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" size="lg" disabled={loading || !isAgreed || rateLimited} className="w-full">
            {loading ? <><Spinner /> Creating account...</> : 'Register account'}
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
};

export default Signup;
