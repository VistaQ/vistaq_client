import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { APP_VERSION } from '../constants/tokens';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Feature {
  title: string;
  desc: string;
  roles: UserRole[];
}

const ALL_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.MASTER_TRAINER,
  UserRole.TRAINER,
  UserRole.GROUP_LEADER,
  UserRole.AGENT,
];

const SELLS = [UserRole.AGENT, UserRole.GROUP_LEADER];
const VIEWS = [UserRole.ADMIN, UserRole.MASTER_TRAINER, UserRole.TRAINER];

const FEATURES: Feature[] = [
  {
    title: 'Sign in with an emailed code',
    desc: 'There is no password to remember. Enter your email address, then the code we send you.',
    roles: ALL_ROLES,
  },
  {
    title: 'A new design',
    desc: 'Clearer pages that are easier to read and use, on your phone as well as your computer.',
    roles: ALL_ROLES,
  },
  {
    title: 'A page for every prospect',
    desc: 'Open a prospect to see what to do next. Book the appointment, record the meeting and close the sale, one step at a time.',
    roles: SELLS,
  },
  {
    title: 'A page for every prospect',
    desc: 'Open a prospect to see their appointment, sales meeting and outcome in one place.',
    roles: VIEWS,
  },
  {
    title: 'Public or private events',
    desc: 'Choose who can see an event you create. Anyone with the link can open a public one without signing in.',
    roles: [...VIEWS, UserRole.GROUP_LEADER],
  },
];

const WhatsNewModal: React.FC = () => {
  const { currentUser } = useAuth();

  const storageKey = `whatsNew_v${APP_VERSION}_${currentUser?.id ?? 'anon'}`;
  const alreadySeen = localStorage.getItem(storageKey) === '1';
  const [visible, setVisible] = useState(!alreadySeen);

  const dismiss = () => {
    localStorage.setItem(storageKey, '1');
    setVisible(false);
  };

  if (!currentUser) return null;

  const visibleFeatures = FEATURES.filter(f => f.roles.includes(currentUser.role as UserRole));

  return (
    <Dialog open={visible} onOpenChange={open => { if (!open) dismiss(); }}>
      {/* Closing it is for good, so only its two buttons do that, not a stray click or key. */}
      <DialogContent
        aria-describedby={undefined}
        onInteractOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
      >
        <DialogHeader>
          <DialogTitle>What's new in VistaQ {APP_VERSION}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ul className="flex flex-col gap-4">
            {visibleFeatures.map(feature => (
              <li key={feature.title}>
                <p className="font-medium">{feature.title}</p>
                <p className="mt-0.5 text-muted-foreground">{feature.desc}</p>
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button onClick={dismiss}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default WhatsNewModal;
