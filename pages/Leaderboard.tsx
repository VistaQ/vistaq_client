import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { apiCall } from '../services/apiClient';
import { formatNumber, formatRM } from '../utils/format';
import type { components } from '../types.generated';
import { UserRole } from '../types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/app/PageHeader';
import { PersonAvatar } from '@/components/app/PersonAvatar';
import { Segmented } from '@/components/app/Segmented';
import { EmptyState, LoadError } from '@/components/app/states';
import { cn } from '@/lib/utils';

type Tab = 'individual' | 'group';
type Metric = 'points' | 'prospects' | 'noc' | 'ace' | 'fyct' | 'fyc' | 'acs';
type Period = 'mtd' | 'ytd';

// Optional, period-aware sales fields. Once the backend enriches /leaderboard/stats
// with these (already sliced to the requested ?period=, like prospects_added), the
// leaderboard populates ACE/FYCt/FYC/ACS for ALL roles — agents included — and the
// bulk /sales-reports fallback below is no longer needed.
type SalesFields = { ace?: number; fyct?: number; fyc?: number };
type IndividualEntry = components['schemas']['LeaderboardStatsIndividualObject'] & SalesFields;
type GroupEntry      = components['schemas']['LeaderboardStatsGroupObject'] & SalesFields;
type StatsResponse   = {
  success: boolean;
  data: {
    period: 'mtd' | 'ytd';
    generated_at: string;
    individual: IndividualEntry[];
    groups: GroupEntry[];
  };
};

const METRIC_OPTIONS: { value: Metric; label: string }[] = [
  { value: 'points',    label: 'Total points'       },
  { value: 'prospects', label: 'Total prospects'    },
  { value: 'noc',       label: 'Sales (NOC)'        },
  { value: 'ace',       label: 'ACE'                },
  { value: 'fyct',      label: 'FYCt'               },
  { value: 'fyc',       label: 'FYC'                },
  { value: 'acs',       label: 'Average case (ACS)' },
];

const COUNT_METRICS: Metric[] = ['points', 'prospects', 'noc'];

const LOAD_ERROR = 'Check your connection and try again.';

interface RankRow { id: string; name: string; detail: string; score: number; isPerson: boolean; isMe: boolean }

/** One ranked list. The first three stand out by size and weight only. */
const Ranking: React.FC<{ rows: RankRow[]; format: (score: number) => string; myRowRef: React.Ref<HTMLLIElement> }> = ({ rows, format, myRowRef }) => (
  <ol className="border-t">
    {rows.map((r, i) => {
      const isTop = i < 3;
      return (
        <li
          key={r.id}
          ref={r.isMe ? myRowRef : undefined}
          tabIndex={r.isMe ? -1 : undefined}
          className={cn(
            'grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b px-4 last:border-b-0',
            r.isPerson
              ? 'sm:grid-cols-[1.75rem_2.5rem_minmax(0,1fr)_auto] md:grid-cols-[1.75rem_2.5rem_minmax(0,1fr)_minmax(0,1fr)_auto]'
              : 'md:grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,1fr)_auto]',
            isTop ? 'py-3.5' : 'py-2.5',
            r.isMe && 'bg-secondary outline-none',
          )}
        >
          <span className={cn('tabular-nums', isTop ? 'text-lg font-semibold' : 'text-muted-foreground')}>{i + 1}</span>
          {r.isPerson && (
            <span className="flex justify-center max-sm:hidden">
              <PersonAvatar name={r.name} className={cn(isTop && 'size-10', r.isMe && 'ring-1 ring-border')} />
            </span>
          )}
          {/* The group sits under the name on phones and in its own column from md. */}
          <div className="min-w-0 md:contents">
            <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2', isTop ? 'text-base font-semibold' : 'font-medium')}>
              <span className="wrap-anywhere">{r.name}</span>
              {r.isMe && <Badge>You</Badge>}
            </div>
            <p className="text-muted-foreground wrap-anywhere">{r.detail}</p>
          </div>
          <span className={cn('min-w-20 text-right font-semibold whitespace-nowrap tabular-nums', isTop && 'text-base')}>{format(r.score)}</span>
        </li>
      );
    })}
  </ol>
);

const Leaderboard: React.FC = () => {
  const { currentUser }   = useAuth();
  const { salesReports, refetchSalesReports } = useData();

  // Roles that can read the bulk /sales-reports endpoint (agents get 403). Used only
  // to decide whether to fetch the sales data that powers ACE/FYCt/FYC/ACS — every
  // role still sees every metric option.
  const canFetchSalesReports =
    currentUser?.role === UserRole.ADMIN ||
    currentUser?.role === UserRole.MASTER_TRAINER ||
    currentUser?.role === UserRole.TRAINER ||
    currentUser?.role === UserRole.GROUP_LEADER;

  const [tab,       setTab]       = useState<Tab>('individual');
  const [metric,    setMetric]    = useState<Metric>('points');
  const [period,    setPeriod]    = useState<Period>('mtd');
  const [statsData, setStatsData] = useState<StatsResponse['data'] | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);

  // Current calendar month index (0 = Jan) — used for MTD slicing of month arrays
  const currentMonthIdx = new Date().getMonth();

  // Only the newest request may fill the list. Otherwise a slow answer for one period
  // could replace the figures of the period picked after it.
  const latestRequest = useRef(0);
  const myRowRef = useRef<HTMLLIElement>(null);

  const fetchStats = (p: Period) => {
    const request = ++latestRequest.current;
    const isLatest = () => request === latestRequest.current;
    setLoading(true);
    setError(null);
    apiCall<StatsResponse>(`/leaderboard/stats?period=${p}`)
      .then(res => {
        if (!isLatest()) return;
        if (res.success) setStatsData(res.data);
        else setError(LOAD_ERROR);
      })
      .catch(err => { if (isLatest()) setError(err.message || LOAD_ERROR); })
      .finally(() => { if (isLatest()) setLoading(false); });
  };

  useEffect(() => { fetchStats(period); }, [period]);

  // Populate the ACE/FYCt/FYC/ACS metrics, independent of which page was visited
  // first. Fetch for every role that can read /sales-reports (agents 403, so skip).
  useEffect(() => {
    if (canFetchSalesReports) refetchSalesReports(new Date().getFullYear());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canFetchSalesReports]);

  // agent_id → salesReport lookup
  const salesReportByAgent = useMemo(() => {
    const map: Record<string, typeof salesReports[0]> = {};
    for (const r of salesReports) map[r.agent_id] = r;
    return map;
  }, [salesReports]);

  // Per-entry sales values: prefer the period-aware fields the backend returns on the
  // leaderboard entry; fall back to the bulk /sales-reports map until that ships.
  const entryAce = (e: IndividualEntry): number => {
    const r = salesReportByAgent[e.user_id];
    return e.ace ?? (period === 'mtd' ? (r?.month_ace?.[currentMonthIdx] ?? 0) : (r?.ace_ytd ?? 0));
  };
  const entryFyct = (e: IndividualEntry): number => {
    const r = salesReportByAgent[e.user_id];
    return e.fyct ?? (period === 'mtd' ? (r?.month_fyct?.[currentMonthIdx] ?? 0) : (r?.fyct_ytd ?? 0));
  };
  const entryFyc = (e: IndividualEntry): number => {
    const r = salesReportByAgent[e.user_id];
    return e.fyc ?? (period === 'mtd' ? (r?.month_fyc?.[currentMonthIdx] ?? 0) : (r?.fyc_ytd ?? 0));
  };

  // Score for a given entry — sales metrics split by MTD/YTD
  const getIndividualScore = (entry: IndividualEntry): number => {
    switch (metric) {
      case 'prospects': return entry.prospects_added;  // API is period-aware
      case 'noc':       return entry.sales_successful; // API is period-aware
      case 'ace':       return entryAce(entry);
      case 'fyct':      return entryFyct(entry);
      case 'fyc':       return entryFyc(entry);
      case 'acs': {
        const noc = entry.sales_successful; // period-aware via API
        const ace = entryAce(entry);
        return noc > 0 ? ace / noc : 0;
      }
      default: return entry.total_points;
    }
  };

  const getGroupScore = (group: GroupEntry): number => {
    if (metric === 'points')    return group.total_points;
    if (metric === 'prospects') return group.prospects_added;
    if (metric === 'noc')       return group.sales_successful;
    const members = statsData?.individual.filter(i => i.group_id === group.group_id) ?? [];
    // Prefer group-level sales fields if the backend supplies them; otherwise sum the
    // members' (also backend-preferred, map-fallback) values.
    const aceSum  = group.ace  ?? members.reduce((s, m) => s + entryAce(m),  0);
    const fyctSum = group.fyct ?? members.reduce((s, m) => s + entryFyct(m), 0);
    const fycSum  = group.fyc  ?? members.reduce((s, m) => s + entryFyc(m),  0);
    const nocSum  = members.reduce((s, m) => s + m.sales_successful, 0);
    switch (metric) {
      case 'ace':  return aceSum;
      case 'fyct': return fyctSum;
      case 'fyc':  return fycSum;
      case 'acs':  return nocSum > 0 ? aceSum / nocSum : 0;
      default:     return group.total_points;
    }
  };

  // ── Sorted rankings ────────────────────────────────────────────────────────

  const individualRanked = useMemo(() => {
    if (!statsData) return [];
    return statsData.individual
      .map(entry => ({
        entry,
        score: getIndividualScore(entry),
      }))
      .sort((a, b) => b.score - a.score);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsData, metric, period, salesReportByAgent]);

  const groupRanked = useMemo(() => {
    if (!statsData) return [];
    return statsData.groups
      .map(group => {
        const totalScore = getGroupScore(group);
        const members    = statsData.individual.filter(i => i.group_id === group.group_id);
        const topMember  = members.reduce<IndividualEntry | null>((best, m) =>
          !best || m.total_points > best.total_points ? m : best, null);
        return { group, totalScore, topMemberName: topMember?.name };
      })
      .sort((a, b) => b.totalScore - a.totalScore);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsData, metric, period, salesReportByAgent]);

  if (!currentUser) return null;

  const isIndividual = tab === 'individual';
  const rows: RankRow[] = isIndividual
    ? individualRanked.map(({ entry, score }) => ({
        id: entry.user_id,
        name: entry.name,
        detail: entry.group_name || 'No group',
        score,
        isPerson: true,
        isMe: entry.user_id === currentUser.id,
      }))
    : groupRanked.map(({ group, totalScore, topMemberName }) => ({
        id: group.group_id,
        name: group.group_name,
        detail: `${formatNumber(group.member_count)} ${group.member_count === 1 ? 'member' : 'members'}${topMemberName ? `, most points: ${topMemberName}` : ''}`,
        score: totalScore,
        isPerson: false,
        isMe: false,
      }));

  const metricLabel = METRIC_OPTIONS.find(o => o.value === metric)?.label;
  const formatScore = (score: number) => (COUNT_METRICS.includes(metric) ? formatNumber(Math.round(score)) : formatRM(score));
  const myRank = rows.findIndex(r => r.isMe) + 1;

  const goToMyRow = () => {
    myRowRef.current?.focus({ preventScroll: true });
    myRowRef.current?.scrollIntoView({ block: 'center' });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Leaderboard"
        actions={
          <>
            <Segmented<Tab> label="Show" value={tab} onChange={setTab} options={[{ value: 'individual', label: 'Individual' }, { value: 'group', label: 'Group' }]} />
            <Segmented<Period> label="Period" value={period} onChange={setPeriod} options={[{ value: 'mtd', label: 'This month' }, { value: 'ytd', label: 'This year' }]} />
            <NativeSelect className="max-sm:w-full" aria-label="Rank by" value={metric} onChange={e => setMetric(e.target.value as Metric)}>
              {METRIC_OPTIONS.map(o => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
            </NativeSelect>
          </>
        }
      />

      {loading ? (
        <Card className="gap-3 px-4">{[0, 1, 2, 3, 4, 5, 6, 7].map(i => <Skeleton key={i} className="h-10 w-full" />)}</Card>
      ) : error ? (
        <LoadError title="The leaderboard didn't load" onRetry={() => fetchStats(period)}>{error}</LoadError>
      ) : rows.length === 0 ? (
        <Card><EmptyState icon={Trophy} title="No rankings yet">No activity recorded for this period.</EmptyState></Card>
      ) : (
        <Card className="pb-0">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>{metricLabel}</CardTitle>
            <CardDescription>
              {myRank > 0
                ? <>You're <span className="font-medium text-foreground">number {myRank}</span> of {rows.length}</>
                : `${rows.length} ${isIndividual ? (rows.length === 1 ? 'person' : 'people') : (rows.length === 1 ? 'group' : 'groups')}`}
            </CardDescription>
            {myRank > 10 && <CardAction><Button variant="outline" size="sm" onClick={goToMyRow}>Go to my row</Button></CardAction>}
          </CardHeader>
          <Ranking rows={rows} format={formatScore} myRowRef={myRowRef} />
        </Card>
      )}
    </div>
  );
};

export default Leaderboard;
