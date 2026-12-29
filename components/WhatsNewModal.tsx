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

const FEATURES: Feature[] = [
  {
    title: 'Redesigned sales report',
    desc: 'Your target first, prospect aging, links to each section, and a 2-page PDF export.',
    roles: ALL_ROLES,
  },
  {
    title: 'FYCt and FYC target sync',
    desc: 'Dashboard now shows separate progress bars for your FYCt and FYC targets set in Profile.',
    roles: [UserRole.AGENT, UserRole.GROUP_LEADER],
  },
  {
    title: 'Group sales report overhaul',
    desc: 'Card layout with agent search, FYCt + FYC bars per agent, and a simplified single-column view.',
    roles: [UserRole.ADMIN, UserRole.MASTER_TRAINER, UserRole.TRAINER, UserRole.GROUP_LEADER],
  },
  {
    title: 'Leaderboard upgrade',
    desc: 'Refreshed leaderboard with improved rankings and mobile-friendly layout.',
    roles: ALL_ROLES,
  },
  {
    title: 'Mobile and tablet navigation',
    desc: 'Sidebar now appears only on desktop. Tablet and phone get a cleaner, purpose-built nav.',
    roles: ALL_ROLES,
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
