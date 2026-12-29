import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { buildSchedule } from '../utils/schedule';
import { UserRole, ProspectStage } from '../types';
import { APP_VERSION } from '../constants/tokens';
import { formatNumber } from '../utils/format';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadError } from '@/components/app/states';

const greeting = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

interface ActionItem {
  title: string;
  description: string;
  url: string;
  priority: 'high' | 'medium' | 'low';
}

const WelcomeModal: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { prospects, getProspectsByScope, isLoadingProspects, prospectsError, refetchProspects, isLoadingMySalesReport } = useData();

  const isTargetRole =
    currentUser?.role === UserRole.AGENT ||
    currentUser?.role === UserRole.GROUP_LEADER;

  const sessionKey = `welcomeShown_${currentUser?.id ?? 'anon'}`;
  const alreadyShownThisSession = sessionStorage.getItem(sessionKey) === '1';
  // Don't show while the What's New modal is still up (same session)
  const whatsNewKey = `whatsNew_v${APP_VERSION}_${currentUser?.id ?? 'anon'}`;
  const whatsNewDismissed = localStorage.getItem(whatsNewKey) === '1';
  const [visible, setVisible] = useState(isTargetRole && !alreadyShownThisSession && whatsNewDismissed);

  // DataContext can take a second to notice a new sign-in and ask for the prospects, so an empty
  // list this early may only mean that nothing has been requested yet.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  const myProspects = useMemo(() => {
    if (!currentUser) return [];
    return getProspectsByScope(currentUser);
  }, [currentUser, prospects]);

  const noProspects = myProspects.length === 0;
  const failed = prospectsError && noProspects;
  const loading = noProspects && !failed && (isLoadingProspects || !waited);

  const stats = useMemo(() => {
    const total      = myProspects.length;
    const inProspect = myProspects.filter(p => p.current_stage === ProspectStage.PROSPECT).length;
    const inAppt     = myProspects.filter(p => p.current_stage === ProspectStage.APPOINTMENT).length;
    const inSales    = myProspects.filter(p => p.current_stage === ProspectStage.SALES).length;
    const won        = myProspects.filter(p => p.sales_outcome === 'successful').length;
    // A prospect stays in the sales stage once the sale is won or lost, so the stage alone doesn't mean open.
    const openSales  = myProspects.filter(p => p.current_stage === ProspectStage.SALES && p.sales_outcome !== 'successful' && p.sales_outcome !== 'unsuccessful').length;

    const now = Date.now();
    const stale = myProspects.filter(p => {
      if (p.current_stage !== ProspectStage.PROSPECT) return false;
      if (p.appointment_date) return false;
      const entered = new Date(p.prospect_entered_at).getTime();
      return now - entered > 14 * 86_400_000;
    }).length;

    const upcoming = buildSchedule({ appointments: myProspects }, new Date()).length;

    return { total, inProspect, inAppt, inSales, won, openSales, stale, upcoming };
  }, [myProspects]);

  const actionItems = useMemo((): ActionItem[] => {
    const items: ActionItem[] = [];

    if (stats.stale > 0) {
      items.push({
        title: `Follow up on ${stats.stale} stale prospect${stats.stale > 1 ? 's' : ''}`,
        description: `${stats.stale > 1 ? `${stats.stale} prospects have` : '1 prospect has'} been sitting without an appointment for over 14 days. A quick follow-up call can restart the conversation.`,
        url: '/prospects',
        priority: 'high',
      });
    }

    if (stats.upcoming > 0) {
      items.push({
        title: `Prepare for ${stats.upcoming} upcoming appointment${stats.upcoming > 1 ? 's' : ''}`,
        description: `You have ${stats.upcoming} appointment${stats.upcoming > 1 ? 's' : ''} in the next 7 days. Review each prospect's profile and confirm the time with them.`,
        url: '/prospects',
        priority: 'high',
      });
    }

    if (stats.openSales > 0) {
      items.push({
        title: `Close ${stats.openSales} open sales meeting${stats.openSales > 1 ? 's' : ''}`,
        description: `${stats.openSales} prospect${stats.openSales > 1 ? 's are' : ' is'} in the sales stage — your closest conversions. Prioritise following up today.`,
        url: '/prospects',
        priority: 'medium',
      });
    }

    // A failed request leaves an empty list too, which must not read as "no prospects".
    if (stats.total === 0 && !failed) {
      items.push({
        title: 'Build your prospect pipeline',
        description: "You don't have any prospects yet. Start by adding your first 5 — friends, family, or warm leads.",
        url: '/prospects',
        priority: 'high',
      });
    } else if (stats.inProspect < 3 && !failed) {
      items.push({
        title: 'Top up your prospect pipeline',
        description: `Only ${stats.inProspect} prospect${stats.inProspect !== 1 ? 's' : ''} at the top of your funnel. Aim for at least 5 fresh prospects at all times.`,
        url: '/prospects',
        priority: 'medium',
      });
    }

    if (stats.won === 0 && stats.total >= 3) {
      items.push({
        title: 'Work towards your first sale',
        description: "You have prospects in your pipeline but no successful sales yet. Move at least one to sales meeting stage this week.",
        url: '/coaching',
        priority: 'medium',
      });
    }

    if (items.filter(i => i.priority === 'high').length === 0) {
      items.push({
        title: 'Check your upcoming coaching sessions',
        description: "Regular coaching attendance earns points and sharpens your skills. Check this week's sessions.",
        url: '/coaching',
        priority: 'low',
      });
    }

    const order = { high: 0, medium: 1, low: 2 };
    return items.sort((a, b) => order[a.priority] - order[b.priority]).slice(0, 3);
  }, [stats, failed]);

  const dismiss = () => {
    sessionStorage.setItem(sessionKey, '1');
    setVisible(false);
  };

  const handleAction = (url: string) => {
    dismiss();
    navigate(url);
  };

  if (!currentUser) return null;

  const firstName = currentUser.name?.split(' ')[0] ?? 'there';
  const figures = [
    { label: 'Prospects', value: stats.total },
    { label: 'Appointments', value: stats.inAppt },
    { label: 'Sales meetings', value: stats.inSales },
    { label: 'Successful sales', value: stats.won },
  ];

  return (
    <Dialog open={visible} onOpenChange={open => { if (!open) dismiss(); }}>
      {/* It shows once a session, so only its buttons close it, not a stray click or key.
          Focus starts on the dialog rather than ringing the first action. */}
      <DialogContent
        onInteractOutside={e => e.preventDefault()}
        onEscapeKeyDown={e => e.preventDefault()}
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
      >
        <DialogHeader>
          <DialogTitle>{greeting()}, {firstName}</DialogTitle>
          <DialogDescription>Your pipeline and what to focus on today.</DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-5">
          {failed && (
            <LoadError title="Your prospects didn't load" error={prospectsError} onRetry={refetchProspects}>
              Missing figures show as a dash, not as zero.
            </LoadError>
          )}

          <dl className="divide-y border-y">
            {figures.map(({ label, value }) => (
              <div key={label} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">
                  {loading ? <Skeleton className="h-5 w-8" /> : failed ? <span className="text-muted-foreground">–<span className="sr-only"> not available</span></span> : formatNumber(value)}
                </dd>
              </div>
            ))}
          </dl>

          <section>
            <h3 className="font-semibold">Recommended for today</h3>
            {loading || isLoadingMySalesReport ? (
              <div className="mt-3 flex flex-col gap-3">{[0, 1].map(i => <Skeleton key={i} className="h-14 w-full" />)}</div>
            ) : (
              <ol className="-mx-2 mt-1 flex flex-col">
                {actionItems.map(item => (
                  <li key={item.title}>
                    <button
                      type="button"
                      onClick={() => handleAction(item.url)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{item.title}</span>
                        <span className="mt-0.5 block text-muted-foreground">{item.description}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </DialogBody>

        <DialogFooter>
          <Button onClick={dismiss}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default WelcomeModal;
