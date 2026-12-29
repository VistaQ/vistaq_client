import React, { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { withReference } from '../services/apiClient';
import { CircleAlert, CircleCheck, WifiOff } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { AuthShell } from '@/components/app/AuthShell';
import { Spinner } from '@/components/ui/spinner';

/**
 * Sign-in progress, kept in the router's history state so it survives a page reload
 * (phones often reload the tab when the user comes back from their email app).
 */
export interface LoginLocationState {
  email?: string;
  /** From POST /auth/login. When set, a code was requested and the code step shows. */
  session?: string;
  /** Set by Signup after it creates the account. */
  registered?: boolean;
}

const PAUSE_MS = 30_000;

/**
 * After this many wrong codes Cognito locks the account for a few seconds. The API can't show
 * that: a right code still gets "wrong code", and a new code is accepted but may not be emailed.
 */
const MAX_WRONG_CODES = 5;

type LoginError = { message: string; isNetwork: boolean };

const getLoginError = (err: any, action: 'send' | 'verify'): LoginError => {
  if (!err?.status) {
    return { message: 'Unable to connect. Please check your internet connection and try again.', isNetwork: true };
  }
  if (err.status >= 500) {
    return { message: withReference('Our servers are experiencing issues. Please try again in a few minutes.', err), isNetwork: false };
  }
  const message = (() => {
    switch (err.status) {
      case 400:
        return action === 'verify'
          ? 'That code is wrong or has expired. Check the newest email, or send a new code.'
          : "We couldn't send a code to that address. Check the email and try again.";
      case 403:
        return 'This account has been deactivated. Please contact your admin.';
      case 429:
        return 'Too many sign-in attempts. Please wait a moment and try again.';
      default:
        return err.message || 'Something went wrong. Please try again.';
    }
  })();
  return { message, isNetwork: false };
};

const Login: React.FC = () => {
  const { requestLoginCode, verifyLoginCode, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { email: sentTo = '', session, registered } = (useLocation().state ?? {}) as LoginLocationState;
  const step = session ? 'code' : 'email';

  const [email, setEmail] = useState(sentTo);
  const [code, setCode] = useState('');
  const [error, setError] = useState<LoginError | null>(null);
  const [resent, setResent] = useState(false);
  const [pending, setPending] = useState<'send' | 'verify' | null>(null);
  const [paused, setPaused] = useState(false);
  const wrongCodesRef = useRef(0);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const run = async (action: 'send' | 'verify', request: () => Promise<void>) => {
    setError(null);
    setResent(false);
    setPending(action);
    try {
      await request();
    } catch (err: any) {
      const tooManyWrongCodes = action === 'verify' && err?.status === 400 && ++wrongCodesRef.current >= MAX_WRONG_CODES;
      if (tooManyWrongCodes || err?.status === 429) {
        setPaused(true);
        setTimeout(() => setPaused(false), PAUSE_MS);
      }
      setError(tooManyWrongCodes
        ? { message: 'Too many wrong codes. Please wait 30 seconds, then send a new code.', isNetwork: false }
        : getLoginError(err, action));
    } finally {
      setPending(null);
    }
  };

  const handleSendCode = (e: React.FormEvent) => {
    e.preventDefault();
    run('send', async () => {
      const address = email.trim();
      const newSession = await requestLoginCode(address);
      setCode('');
      navigate('/login', { state: { email: address, session: newSession, registered } satisfies LoginLocationState });
    });
  };

  const handleResend = () => {
    run('send', async () => {
      const newSession = await requestLoginCode(sentTo);
      setCode('');
      setResent(true);
      navigate('/login', { replace: true, state: { email: sentTo, session: newSession, registered } satisfies LoginLocationState });
    });
  };

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    run('verify', async () => {
      await verifyLoginCode(sentTo, session!, code.replace(/\s/g, ''));
      navigate('/dashboard', { replace: true });
    });
  };

  const handleChangeEmail = () => {
    setError(null);
    setResent(false);
    setCode('');
    wrongCodesRef.current = 0;
    navigate('/login', { replace: true, state: { email: sentTo } satisfies LoginLocationState });
  };

  const disabled = pending !== null || paused;

  return (
    <AuthShell
      line="Sales performance and coaching"
      title={step === 'code' ? 'Enter your code' : 'Sign in'}
      other={{ question: "Don't have an account?", to: '/signup', label: 'Register as a new agent' }}
    >
      <form onSubmit={step === 'code' ? handleVerify : handleSendCode} aria-label="Sign in form">
        <FieldGroup>
          {registered && !error && (
            <Alert role="status" className="border-transparent bg-success-soft text-success">
              <CircleCheck aria-hidden />
              <AlertTitle>Your account is ready.</AlertTitle>
              <AlertDescription className="text-success">
                {step === 'code' ? 'Enter your code to sign in.' : 'Send yourself a code to sign in.'}
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert id="login-error" variant="destructive" className="border-transparent bg-destructive-soft">
              {error.isNetwork ? <WifiOff aria-hidden /> : <CircleAlert aria-hidden />}
              <AlertTitle>{error.isNetwork ? 'Connection error' : 'Sign-in failed'}</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          )}

          {paused && !error && (
            <Alert role="status" className="border-transparent bg-warning-soft text-warning">
              <CircleAlert aria-hidden />
              <AlertTitle>Too many attempts. Please wait before trying again.</AlertTitle>
            </Alert>
          )}

          {/* Keyed, so the code field is a new element and takes focus when its step opens. */}
          {step === 'email' ? (
            <Field key="email">
              <FieldLabel htmlFor="login-email">Email address</FieldLabel>
              <Input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(null); }}
                placeholder="you@company.com"
                aria-describedby={error ? 'login-error login-email-hint' : 'login-email-hint'}
              />
              <FieldDescription id="login-email-hint">We'll email you a code to sign in with. There's no password.</FieldDescription>
            </Field>
          ) : (
            <Field key="code">
              <p className="mb-2 leading-relaxed break-words text-muted-foreground" role="status">
                {resent
                  ? <>If <strong className="font-medium text-foreground">{sentTo}</strong> has a VistaQ account, a new code is on its way. Codes from earlier emails no longer work.</>
                  : registered
                    ? <>Look for a sign-in code at <strong className="font-medium text-foreground">{sentTo}</strong>. Check your spam folder if you don't see it.</>
                    : <>If <strong className="font-medium text-foreground">{sentTo}</strong> has a VistaQ account, a sign-in code is on its way. Check your spam folder if you don't see it.</>
                }
              </p>
              <FieldLabel htmlFor="login-code">Sign-in code</FieldLabel>
              <Input
                id="login-code"
                type="text"
                inputMode="numeric"
                required
                autoFocus
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(null); }}
                aria-describedby={error ? 'login-error' : undefined}
                className="font-medium tracking-widest"
              />
            </Field>
          )}

          <Button type="submit" size="lg" disabled={disabled} className="w-full">
            {step === 'email'
              ? (pending === 'send' ? <><Spinner /> Sending code...</> : 'Email me a code')
              : (pending === 'verify' ? <><Spinner /> Signing in...</> : 'Sign in')
            }
          </Button>

          {step === 'code' && (
            <div className="-my-2 flex flex-wrap justify-between gap-x-4">
              <Button variant="link" size="sm" type="button" onClick={handleChangeEmail} disabled={pending !== null} className="px-0">
                Use a different email
              </Button>
              <Button variant="link" size="sm" type="button" onClick={handleResend} disabled={disabled} className="px-0">
                {pending === 'send' ? 'Sending...' : 'Send a new code'}
              </Button>
            </div>
          )}
        </FieldGroup>
      </form>
    </AuthShell>
  );
};

export default Login;
