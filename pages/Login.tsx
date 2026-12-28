
import React, { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { KeyRound, Mail, AlertCircle, CheckCircle, Loader2, WifiOff } from 'lucide-react';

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
      case 500:
      case 502:
      case 503:
        return 'Our servers are experiencing issues. Please try again in a few minutes.';
      default:
        return err.message || 'Something went wrong. Please try again.';
    }
  })();
  return { message, isNetwork: false };
};

const INPUT_CLASS = 'block w-full pl-10 pr-3 py-3 bg-white border border-gray-300 text-gray-900 rounded-lg focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500 transition-colors';
const LABEL_CLASS = 'block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5';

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
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-gray-100">
        <div className="bg-blue-600 p-10 text-center">
          <div className="flex justify-center mb-4">
            <img src="/vistaq-logo.png" alt="VistaQ" className="h-16 w-auto" />
          </div>
          <p className="text-blue-100 text-sm tracking-wide">Sales Performance & Coaching</p>
          <p className="text-blue-200/70 text-sm mt-1">Version 3.0</p>
        </div>

        <div className="p-8">
          <form onSubmit={step === 'code' ? handleVerify : handleSendCode} className="space-y-6" aria-label="Sign in form">
            {registered && !error && (
              <div className="bg-green-50 text-green-700 p-4 rounded-lg flex items-start gap-3 text-sm border border-green-200">
                <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  <span className="font-semibold">Your account is ready.</span>{' '}
                  {step === 'code' ? 'Enter your code to sign in.' : 'Send yourself a code to sign in.'}
                </p>
              </div>
            )}

            {error && (
              <div role="alert" className="bg-red-50 text-red-700 p-4 rounded-lg flex items-start gap-3 text-sm border border-red-200">
                {error.isNetwork
                  ? <WifiOff className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                }
                <div className="flex-1">
                  <p className="font-semibold mb-0.5">{error.isNetwork ? 'Connection Error' : 'Sign In Failed'}</p>
                  <p>{error.message}</p>
                </div>
              </div>
            )}

            {paused && !error && (
              <div className="bg-amber-50 text-amber-700 p-3 rounded-lg flex items-center gap-2 text-sm border border-amber-200">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                Too many attempts. Please wait before trying again.
              </div>
            )}

            {step === 'email' ? (
              <div>
                <label htmlFor="login-email" className={LABEL_CLASS}>Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    className={INPUT_CLASS}
                    placeholder="you@company.com"
                  />
                </div>
                <p className="text-xs text-gray-400 mt-1.5">We'll email you a code to sign in with. There's no password.</p>
              </div>
            ) : (
              <div>
                <p className="text-sm text-gray-600 mb-5 break-words" role="status">
                  {resent
                    ? <>If <strong className="text-gray-900">{sentTo}</strong> has a VistaQ account, a new code is on its way. Codes from earlier emails no longer work.</>
                    : registered
                      ? <>Look for a sign-in code at <strong className="text-gray-900">{sentTo}</strong>. Check your spam folder if you don't see it.</>
                      : <>If <strong className="text-gray-900">{sentTo}</strong> has a VistaQ account, a sign-in code is on its way. Check your spam folder if you don't see it.</>
                  }
                </p>
                <label htmlFor="login-code" className={LABEL_CLASS}>Sign-in Code</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" aria-hidden="true" />
                  <input
                    id="login-code"
                    type="text"
                    inputMode="numeric"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => { setCode(e.target.value); setError(null); }}
                    className={`${INPUT_CLASS} tracking-widest`}
                  />
                </div>
                <div className="flex justify-between gap-4 mt-2">
                  <button type="button" onClick={handleChangeEmail} disabled={pending !== null} className="text-xs text-blue-600 hover:text-blue-800 hover:underline disabled:opacity-50">
                    Use a different email
                  </button>
                  <button type="button" onClick={handleResend} disabled={disabled} className="text-xs text-blue-600 hover:text-blue-800 hover:underline disabled:opacity-50">
                    {pending === 'send' ? 'Sending...' : 'Send a new code'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={disabled}
              className="w-full bg-blue-600 text-white py-3.5 rounded-lg font-semibold hover:bg-blue-700 transition-all shadow-md shadow-blue-200 disabled:opacity-70 flex items-center justify-center gap-2"
            >
              {step === 'email'
                ? (pending === 'send' ? <><Loader2 className="w-5 h-5 animate-spin" /> Sending code...</> : 'Email Me a Code')
                : (pending === 'verify' ? <><Loader2 className="w-5 h-5 animate-spin" /> Signing in...</> : 'Sign In')
              }
            </button>
          </form>

          <div className="mt-8 text-center text-sm text-gray-500">
            <p className="mb-2">Don't have an account?</p>
            <Link to="/signup" className="text-blue-600 font-bold hover:underline">
              Register as a new Agent
            </Link>
          </div>

          <div className="mt-6 pt-6 border-t border-gray-100 text-center">
            <p className="text-xs text-gray-400">
              Need help?{' '}
              <Link to="/support" className="text-blue-500 hover:text-blue-700 hover:underline font-medium">
                Contact Support
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
