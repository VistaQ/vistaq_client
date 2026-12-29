import React, { useState, useEffect, useRef } from 'react';
import { Check, History } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { apiCall } from '../services/apiClient';
import { formatNumber } from '../utils/format';
import type { components } from '../types.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, LoadError } from '@/components/app/states';
import { cn } from '@/lib/utils';

type AgentPointsData = components['schemas']['AgentPointsObject'];
type AgentPointsResponse = { success: boolean; data: AgentPointsData };
type HistoryCategory = 'prospect' | 'sales' | 'coaching';

// Minimal type needed for leaderboard rank fetch
type LBEntry = { user_id: string; total_points: number };
type LBResponse = { success: boolean; data: { individual: LBEntry[] } };

const CATEGORIES: { id: HistoryCategory; label: string; count: (n: number) => string; empty: string }[] = [
  {
    id: 'prospect',
    label: 'Prospect management',
    count: n => `${n} ${n === 1 ? 'activity' : 'activities'} recorded`,
    empty: 'Add prospects and complete appointments to earn points.',
  },
  {
    id: 'sales',
    label: 'Sales completion',
    count: n => `${n} ${n === 1 ? 'sale' : 'sales'} completed`,
    empty: 'Close sales deals to earn sales completion points.',
  },
  {
    id: 'coaching',
    label: 'Personal development',
    count: n => `${n} confirmed ${n === 1 ? 'session' : 'sessions'}`,
    empty: 'Attend coaching sessions to earn points.',
  },
];

const TIPS = [
  { title: 'Add prospects regularly', desc: 'Every new prospect earns points. Aim to add at least 3 to 5 each week.' },
  { title: 'Complete appointments', desc: 'Scheduling and completing appointments earns bonus points.' },
  { title: 'Close more sales', desc: 'Each successful sale earns sales completion points on top of your prospect management points.' },
  { title: 'Attend coaching sessions', desc: 'Personal development sessions confirmed by your trainer earn personal development points.' },
  { title: 'Move prospects forward', desc: 'Taking a prospect from appointment to meeting to sale rewards consistency.' },
  { title: 'Stay consistent', desc: 'Points add up over time. Steady daily activity beats sporadic bursts.' },
];

const LOAD_ERROR = 'Check your connection and try again.';

const PointsHistory: React.FC = () => {
  const { currentUser }    = useAuth();
  const { badgeTiers }     = useData();
  // The category stays set while the dialog closes, so its title and rows don't change on the way out.
  const [historyCategory, setHistoryCategory] = useState<HistoryCategory>('prospect');
  const [historyOpen, setHistoryOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [pointsData,  setPointsData]  = useState<AgentPointsData | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [lbRank,      setLbRank]      = useState<number | null>(null);

  const loadPoints = () => {
    if (!currentUser) return;
    setLoading(true);
    setError(null);
    // Keep limit at 100 — the backend enforces a page-size cap
    const params = new URLSearchParams({ userId: currentUser.id, limit: '100' });
    apiCall<AgentPointsResponse>(`/agent-points?${params.toString()}`)
      .then(res => {
        if (res.success) setPointsData(res.data);
        else setError(LOAD_ERROR);
      })
      .catch(err => setError(err.message || LOAD_ERROR))
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadPoints(); }, [currentUser?.id]);

  // Fetch leaderboard rank (YTD / total points) — non-critical, silently ignored on error
  useEffect(() => {
    if (!currentUser) return;
    apiCall<LBResponse>('/leaderboard/stats?period=ytd')
      .then(res => {
        try {
          const individuals: LBEntry[] = res?.data?.individual ?? [];
          if (!Array.isArray(individuals)) return;
          const sorted = [...individuals].sort((a, b) => b.total_points - a.total_points);
          const idx = sorted.findIndex(e => e.user_id === currentUser.id);
          setLbRank(idx >= 0 ? idx + 1 : null);
        } catch {
          // malformed response — just don't show rank
        }
      })
      .catch(() => {}); // 4xx/5xx — the rank simply won't appear
  }, [currentUser?.id]);

  if (!currentUser) return null;

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="My Points" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !pointsData) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="My Points" />
        <LoadError title="Your points didn't load" onRetry={loadPoints}>{error ?? LOAD_ERROR}</LoadError>
      </div>
    );
  }

  const totalPoints = pointsData.total;
  const sortedBadges = [...badgeTiers].sort((a, b) => a.threshold - b.threshold);

  const currentBadgeIndex = sortedBadges.reduce(
    (best, tier, i) => (totalPoints >= tier.threshold ? i : best), 0
  );
  const currentBadge = sortedBadges[currentBadgeIndex];
  const nextBadge    = sortedBadges[currentBadgeIndex + 1] ?? null;
  const levelOf = (index: number) => sortedBadges[index].level ?? index + 1;

  const progressToNext = nextBadge
    ? Math.min(100, Math.max(0,
        ((totalPoints - currentBadge.threshold) / (nextBadge.threshold - currentBadge.threshold)) * 100
      ))
    : 100;

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return !isNaN(d.getTime())
      ? d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      : 'N/A';
  };

  // Hide only deleted-prospect rows: a prospect-category entry whose subject is null
  // means its prospect was deleted. Other categories (sales, coaching) legitimately
  // have null subjects, so they must NOT be filtered out — they fall back to the
  // action label when displayed.
  const isDeletedProspect = (e: typeof pointsData.breakdown[number]) =>
    e.category === 'prospect' && e.subject == null;
  const validBreakdown = pointsData.breakdown.filter(e => !isDeletedProspect(e));

  const entriesOf = (category: HistoryCategory) => validBreakdown.filter(e => e.category === category);
  const historyEntries = entriesOf(historyCategory);
  const history = CATEGORIES.find(c => c.id === historyCategory)!;

  // The totals cover everything, the entries only the latest 100. Past that, a count of
  // the entries would be too low, so the page leaves it out and the dialog says why.
  const isPartial = pointsData.pagination.total_pages > 1;

  const openHistory = (category: HistoryCategory, opener: HTMLButtonElement) => {
    openerRef.current = opener;
    setHistoryCategory(category);
    setHistoryOpen(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="My Points" description={lbRank !== null && `You're number ${lbRank} on the leaderboard this year.`} />

      <Card>
        <CardContent className="grid gap-x-12 gap-y-5 py-1 md:grid-cols-[auto_minmax(0,1fr)] md:items-end">
          <div>
            <h2 className="text-sm text-muted-foreground">Total points</h2>
            <p className="mt-1 text-4xl leading-none font-semibold tracking-tight tabular-nums">{formatNumber(Math.floor(totalPoints))}</p>
            {currentBadge && <p className="mt-2 font-medium">Level {levelOf(currentBadgeIndex)}, {currentBadge.name}</p>}
          </div>
          {nextBadge ? (
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-base font-medium"><span className="tabular-nums">{formatNumber(Math.floor(nextBadge.threshold - totalPoints))}</span> points to {nextBadge.name}</p>
                <span className="font-semibold tabular-nums">{Math.floor(progressToNext)}%</span>
              </div>
              <Progress value={progressToNext} aria-label={`${Math.floor(progressToNext)}% of the way to level ${levelOf(currentBadgeIndex + 1)}, ${nextBadge.name}`} className="mt-2 h-2 bg-secondary" />
              <div className="mt-1.5 flex justify-between gap-4 text-muted-foreground tabular-nums">
                <span>{formatNumber(currentBadge.threshold)}</span>
                <span>{formatNumber(nextBadge.threshold)}</span>
              </div>
            </div>
          ) : currentBadge && (
            <p className="text-base font-medium">You've reached the highest level.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card className="pb-1">
          <CardHeader><CardTitle role="heading" aria-level={2}>Points by category</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y">
              {CATEGORIES.map(c => (
                <li key={c.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{c.label}</p>
                    {!isPartial && <p className="text-muted-foreground">{c.count(entriesOf(c.id).length)}</p>}
                  </div>
                  <span className="text-lg font-semibold tabular-nums">{formatNumber(pointsData.categories[c.id])}</span>
                  <Button variant="outline" size="sm" onClick={e => openHistory(c.id, e.currentTarget)}>See history <span className="sr-only">for {c.label.toLowerCase()}</span></Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {/* Second on phones, beside both other cards on a wide screen. */}
        <Card className="pb-2 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Levels</CardTitle>
            <CardDescription>Points needed to reach each one</CardDescription>
          </CardHeader>
          <ol className="px-2">
            {sortedBadges.map((m, i) => {
              const isEarned  = totalPoints >= m.threshold;
              const isCurrent = m.id === currentBadge?.id;
              return (
                <li
                  key={m.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn('grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2', isCurrent && 'bg-secondary', !isEarned && 'text-muted-foreground')}
                >
                  <span className="tabular-nums">{levelOf(i)}</span>
                  <span className={cn('flex min-w-0 items-center gap-2', isEarned && 'font-medium')}>
                    <span className="wrap-anywhere">{m.name}</span>
                    {isCurrent ? <Badge>Current</Badge> : isEarned && <><Check className="size-4 text-success" aria-hidden /><span className="sr-only">Reached</span></>}
                  </span>
                  <span className="tabular-nums">{formatNumber(m.threshold)}</span>
                </li>
              );
            })}
          </ol>
        </Card>

        <Card>
          <CardHeader><CardTitle role="heading" aria-level={2}>How to earn more points</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {TIPS.map(tip => (
                <li key={tip.title}>
                  <p className="font-medium">{tip.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{tip.desc}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-xl" onCloseAutoFocus={e => { e.preventDefault(); openerRef.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>{history.label} history</DialogTitle>
            <DialogDescription>
              {historyEntries.length} {historyEntries.length === 1 ? 'entry' : 'entries'}
              {isPartial && `, from your latest ${pointsData.breakdown.length} across all categories`}
            </DialogDescription>
          </DialogHeader>
          <DialogBody tabIndex={0}>
            {historyEntries.length === 0 ? (
              <EmptyState icon={History} title="No entries yet" className="py-8">{history.empty}</EmptyState>
            ) : (
              <ul className="divide-y">
                {historyEntries.map(entry => (
                  <li key={entry.id} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium wrap-anywhere">{entry.subject ?? entry.action}</p>
                      <p className="text-muted-foreground">
                        {entry.subject != null && <><span>{entry.action}</span>, </>}
                        <span className="whitespace-nowrap">{formatDate(entry.date)}</span>
                      </p>
                    </div>
                    <span className={cn('shrink-0 font-semibold tabular-nums', entry.points < 0 ? 'text-destructive' : 'text-success')}>
                      {entry.points >= 0 ? `+${entry.points}` : entry.points} pts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PointsHistory;
