import React, { useEffect, useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

// Gap between warning and forced expiry (must match IDLE_EXPIRE_MS - IDLE_WARN_MS in AuthContext)
const WARNING_COUNTDOWN_SECS = 5 * 60; // 5 minutes

/** What a screen reader hears: once when the warning opens, each minute, then at 30 seconds. */
const spokenTimeLeft = (secondsLeft: number): string => {
  // Empty at first, because screen readers only announce text that changes after it appears.
  if (secondsLeft === WARNING_COUNTDOWN_SECS) return '';
  if (secondsLeft <= 30) return '30 seconds left';
  const minutes = Math.ceil(secondsLeft / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} left`;
};

const SessionTimeoutModal: React.FC = () => {
  const { sessionModalState, extendSession, sessionExpiredRedirect } = useAuth();
  const [secondsLeft, setSecondsLeft] = useState(WARNING_COUNTDOWN_SECS);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Start countdown when warning appears; reset when modal closes
  useEffect(() => {
    if (sessionModalState === 'warning') {
      setSecondsLeft(WARNING_COUNTDOWN_SECS);
      intervalRef.current = setInterval(() => {
        setSecondsLeft(prev => {
          if (prev <= 1) {
            clearInterval(intervalRef.current!);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setSecondsLeft(WARNING_COUNTDOWN_SECS);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [sessionModalState]);

  // When countdown hits zero, trigger the expired redirect
  useEffect(() => {
    if (sessionModalState === 'warning' && secondsLeft === 0) {
      sessionExpiredRedirect();
    }
  }, [secondsLeft, sessionModalState, sessionExpiredRedirect]);

  if (!sessionModalState) return null;

  const isWarning = sessionModalState === 'warning';
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <AlertDialog open>
      {/* Only its buttons close it. Focus starts on the dialog, not on a button, so a key press
          meant to wake the screen can't sign anyone out. Keyed so the second state is announced too. */}
      <AlertDialogContent
        key={sessionModalState}
        onEscapeKeyDown={e => e.preventDefault()}
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{isWarning ? 'Are you still there?' : 'Your session has ended'}</AlertDialogTitle>
          <AlertDialogDescription>
            {isWarning
              ? "You've been inactive for a while. For your security, you'll be signed out automatically when the time runs out."
              : 'Please sign in again to continue using VistaQ.'}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {isWarning && (
          <>
            <p aria-hidden className="text-center text-3xl font-semibold tracking-tight tabular-nums sm:text-left">{mm}:{ss}</p>
            <p role="status" className="sr-only">{spokenTimeLeft(secondsLeft)}</p>
          </>
        )}

        <AlertDialogFooter>
          {isWarning ? (
            <>
              <Button variant="outline" onClick={sessionExpiredRedirect}>Sign out</Button>
              <Button onClick={extendSession}>Stay signed in</Button>
            </>
          ) : (
            <Button onClick={sessionExpiredRedirect}>Sign in again</Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default SessionTimeoutModal;
