import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ChevronRight, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { DashboardStats, GroupStats, MONTH_LABELS, SalesReport, User, UserRole } from '../types';
import { apiCall, type ApiError } from '../services/apiClient';
import { formatNumber, formatRM } from '../utils/format';
import { findPendingMonths, monthlyTotals, pendingMonthsLabel, yearToDateLabel } from '../utils/salesMonths';
import { buildSchedule, dayLabel, ScheduleItem } from '../utils/schedule';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/app/PageHeader';
import { Segmented } from '@/components/app/Segmented';
import { StatStrip } from '@/components/app/StatStrip';
import { EmptyState, LoadError } from '@/components/app/states';
import { Series, TrendChart } from '@/components/app/TrendChart';

type Period = 'mtd' | 'ytd';

const MAX_SCHEDULE_ITEMS = 6;
const DEFAULT_TARGET = 400_000;
const KIND_LABEL: Record<ScheduleItem['kind'], string> = { appointment: 'Appointment', coaching: 'Coaching', event: 'Event' };

const ACE_SERIES: Series[] = [{ key: 'ace', label: 'ACE', color: 'var(--chart-1)' }];
const ACE_SHOWN = new Set(['ace']);

const PeriodSwitch: React.FC<{ value: Period; onChange: (p: Period) => void }> = ({ value, onChange }) => (
  <Segmented label="Period" value={value} onChange={onChange} options={[{ value: 'mtd', label: 'This month' }, { value: 'ytd', label: 'This year' }]} />
);

/** This year's ACE from the uploaded sales reports, whichever period is picked above. */
const AceByMonth: React.FC<{ reports: SalesReport[]; source: string; loading: boolean; failed: boolean }> = ({ reports, source, loading, failed }) => {
  const now = new Date();
  const year = now.getFullYear();
  const upTo = now.getMonth() + 1;
  // Another year's reports stay in memory after someone looks at it on a report page.
  const thisYear = failed ? [] : reports.filter(r => r.year === year);
  const pending = findPendingMonths(thisYear, year, upTo);
  const totals = monthlyTotals(thisYear, 'month_ace', upTo, pending);
  const period = yearToDateLabel(year, upTo);
  const missing = failed ? 'Sales figures are not available right now.' : `No sales data for ${year} yet.`;
  const nothingToPlot = !loading && thisYear.length === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>ACE by month</CardTitle>
        {!nothingToPlot && (
          <CardDescription>
            {source}, {period}{pending.length > 0 && `. No figures for ${pendingMonthsLabel(pending)} yet.`}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {nothingToPlot ? <p className="text-sm text-muted-foreground">{missing}</p> : (
          <TrendChart
            period={period}
            data={totals.map((ace, idx) => ({ month: MONTH_LABELS[idx], ace }))}
            series={ACE_SERIES} shown={ACE_SHOWN} format={formatRM} height="h-48"
            emptyText={missing} loading={thisYear.length === 0}
          />
        )}
      </CardContent>
    </Card>
  );
};

/** Prospects to closed sales, with the share that moved on at each step. All four come from the same source. */
const Pipeline: React.FC<{ stats?: DashboardStats['ytd'] | DashboardStats['mtd']; loading: boolean }> = ({ stats, loading }) => {
  const steps = [
    { label: 'Prospects', value: stats?.prospects ?? 0 },
    { label: 'Appointments', value: stats?.appointments_set ?? 0 },
    { label: 'Sales meetings', value: stats?.sales_meetings ?? 0 },
    { label: 'Closed sales', value: stats?.sales_noc ?? 0 },
  ];
  const max = Math.max(...steps.map(s => s.value), 1);

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Pipeline</CardTitle>
        <CardDescription>How many moved on from each step to the next</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? <Skeleton className="h-44 w-full" /> : !stats ? (
          <p className="py-6 text-sm text-muted-foreground">Pipeline figures are not available right now.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {steps.map((s, i) => {
              const before = i > 0 ? steps[i - 1] : null;
              return (
                <li key={s.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5">
                  <span className="text-sm">{s.label}</span>
                  <span className="text-right text-sm tabular-nums">
                    {before && before.value > 0 && <span className="mr-3 text-muted-foreground">{Math.round((s.value / before.value) * 100)}% of {before.label.toLowerCase()}</span>}
                    <span className="font-semibold">{formatNumber(s.value)}</span>
                  </span>
                  <span aria-hidden className="col-span-2 h-2 overflow-hidden rounded-full bg-secondary">
                    <span className="block h-full rounded-full bg-primary transition-transform duration-300 ease-out" style={{ transform: `translateX(-${100 - (s.value / max) * 100}%)` }} />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
};

/** What is on in the next seven days, grouped by day. */
const Schedule: React.FC<{ items: ScheduleItem[]; loading: boolean; errors: (ApiError | null)[]; onRetry: () => void; className?: string }> = ({ items, loading, errors, onRetry, className }) => {
  const failed = errors.some(Boolean);
  const now = new Date();
  const shown = items.slice(0, MAX_SCHEDULE_ITEMS);
  const time = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Next 7 days</CardTitle>
        <CardAction><Button asChild variant="link" size="sm" className="-my-1.5 -mr-3"><Link to="/events">Open calendar</Link></Button></CardAction>
      </CardHeader>
      <CardContent>
        {failed && <LoadError title="Some of your schedule didn't load" error={errors} onRetry={onRetry} className="mb-3" />}
        {loading && shown.length === 0 ? (
          <div className="flex flex-col gap-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : shown.length === 0 ? (
          !failed && <EmptyState icon={CalendarDays} title="Nothing scheduled" className="py-8">Appointments, coaching and events for the next 7 days show here.</EmptyState>
        ) : (
          <ul className="flex flex-col">
            {shown.map((item, i) => {
              const day = dayLabel(item.start, now);
              const newDay = i === 0 || day !== dayLabel(shown[i - 1].start, now);
              const isNow = item.hasTime && item.start <= now;
              return (
                <li key={item.id}>
                  {newDay && <h3 className={`text-sm font-semibold ${i === 0 ? '' : 'mt-3'}`}>{day}</h3>}
                  <div className="relative flex items-center gap-3 rounded-lg py-2">
                    <span className="w-11 shrink-0 self-start pt-0.5 text-sm text-muted-foreground tabular-nums">{item.hasTime ? time(item.start) : 'Any'}</span>
                    <div className="min-w-0 flex-1">
                      {/* The whole row opens the item; Join sits above it. */}
                      <Link to={item.to} className="block truncate text-sm font-medium after:absolute after:inset-0 after:rounded-lg hover:underline">{item.title}</Link>
                      <p className="truncate text-sm text-muted-foreground">
                        {isNow && <span className="font-medium text-success">On now · </span>}
                        {KIND_LABEL[item.kind]}{item.place ? ` · ${item.place}` : ''}
                      </p>
                    </div>
                    {item.joinUrl
                      ? <Button asChild variant="outline" size="sm" className="relative z-10"><a href={item.joinUrl} target="_blank" rel="noreferrer">Join<span className="sr-only"> {item.title}</span></a></Button>
                      : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {items.length > shown.length && <p className="mt-2 text-sm text-muted-foreground">{items.length - shown.length} more in the calendar</p>}
      </CardContent>
    </Card>
  );
};

const GroupRanking: React.FC<{ groups: GroupStats[]; failed: boolean }> = ({ groups, failed }) => {
  const max = Math.max(...groups.map(g => g.ytd_sales_ace), 1);
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Groups by ACE</CardTitle>
        <CardDescription>Closed prospects, this year</CardDescription>
      </CardHeader>
      <CardContent className="px-2">
        {groups.length === 0 ? (
          failed
            ? <p className="px-2 py-6 text-sm text-muted-foreground">Group figures are not available right now.</p>
            : <EmptyState icon={Layers} title="No groups yet" className="py-8">Groups you look after are ranked here.</EmptyState>
        ) : (
          <ol className="flex flex-col">
            {groups.map(g => (
              <li key={g.group_id}>
                <Link to={`/group?g=${g.group_id}`} className="group grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted">
                  <span className="truncate text-sm font-medium">{g.group_name}</span>
                  <span className="text-right text-sm tabular-nums">
                    <span className="mr-3 text-muted-foreground max-sm:hidden">{formatNumber(g.ytd_sales_noc)} sales</span>
                    <span className="font-semibold">{formatRM(g.ytd_sales_ace)}</span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  <span aria-hidden className="col-span-2 h-1 overflow-hidden rounded-full bg-secondary">
                    <span className="block h-full rounded-full bg-chart-2" style={{ width: `${(g.ytd_sales_ace / max) * 100}%` }} />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
};

const ManagementDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    dashboardStats, isLoadingDashboardStats, dashboardStatsError, refetchDashboardStats,
    groupStats, groupStatsError, refetchGroupStats,
    salesReports, isLoadingSalesReports, salesReportsError, refetchSalesReports,
    coachingSessions, isLoadingCoaching, coachingError, refetchCoachingSessions,
    getEventsForUser, isLoadingEvents, eventsError, refetchEvents,
  } = useData();
  const [period, setPeriod] = useState<Period>('ytd');
  const [trainers, setTrainers] = useState<number | null>(null);

  useEffect(() => {
    refetchDashboardStats();
    refetchGroupStats();
    refetchSalesReports();
    refetchEvents();
    refetchCoachingSessions();
    apiCall<{ data: User[] }>('/users')
      .then(res => setTrainers((res.data ?? []).filter(u => u.role === UserRole.TRAINER).length))
      .catch(() => {});
  }, []);

  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const stats = dashboardStats?.[period];

  // The year's sales come from the uploaded sales reports, which run a month behind.
  // This month's come from the prospects agents closed in the app.
  const fromReports = period === 'ytd';
  const salesKnown = fromReports ? !salesReportsError : Boolean(stats);
  const noc = fromReports ? salesReports.reduce((s, r) => s + (r.noc_ytd ?? 0), 0) : stats?.sales_noc ?? 0;
  const ace = fromReports ? salesReports.reduce((s, r) => s + (r.ace_ytd ?? 0), 0) : stats?.sales_ace ?? 0;
  const source = fromReports ? 'From sales reports' : 'From closed prospects';

  const schedule = buildSchedule({ sessions: coachingSessions, events: currentUser ? getEventsForUser(currentUser) : [] }, new Date());
  const agents = dashboardStats?.ytd?.agents_count;

  const scope = [
    `${groupStats.length} ${groupStats.length === 1 ? 'group' : 'groups'}`,
    ...(isAdmin && trainers !== null ? [`${trainers} ${trainers === 1 ? 'trainer' : 'trainers'}`] : []),
    ...(agents !== undefined ? [`${agents} agents and leaders`] : []),
  ].join(', ');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dashboard" description={groupStatsError ? undefined : scope} actions={<PeriodSwitch value={period} onChange={setPeriod} />} />

      {(dashboardStatsError || salesReportsError || groupStatsError) && (
        <LoadError title="Some figures didn't load" error={[dashboardStatsError, salesReportsError, groupStatsError]} onRetry={() => { refetchDashboardStats(); refetchGroupStats(); refetchSalesReports(); }}>
          Missing figures show as a dash, not as zero.
        </LoadError>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <StatStrip
            loading={(fromReports && isLoadingSalesReports && salesReports.length === 0) || (isLoadingDashboardStats && !dashboardStats)}
            stats={[
              { label: 'ACE', value: salesKnown ? formatRM(ace) : null, hint: source },
              { label: 'Cases (NOC)', value: salesKnown ? formatNumber(noc) : null, hint: source },
              { label: 'Average case (ACS)', value: salesKnown ? (noc > 0 ? formatRM(ace / noc) : '–') : null, hint: 'ACE divided by cases' },
              { label: 'Agents', value: agents === undefined ? null : formatNumber(agents), hint: 'Including group leaders' },
            ]}
          />
          <AceByMonth reports={salesReports} source="From sales reports" loading={isLoadingSalesReports} failed={Boolean(salesReportsError)} />
          <Pipeline stats={stats} loading={isLoadingDashboardStats && !dashboardStats} />
          <GroupRanking groups={groupStats} failed={Boolean(groupStatsError)} />
        </div>
        <Schedule
          items={schedule}
          loading={isLoadingCoaching || isLoadingEvents}
          errors={[coachingError, eventsError]}
          onRetry={() => { refetchEvents(); refetchCoachingSessions(); }}
        />
      </div>
    </div>
  );
};

const TargetProgress: React.FC<{ rows: { label: string; name: string; value: number; target: number }[] }> = ({ rows }) => (
  <div className="flex flex-col gap-5">
    {rows.map(r => {
      const pct = r.target > 0 ? Math.min((r.value / r.target) * 100, 100) : 0;
      const left = Math.max(r.target - r.value, 0);
      return (
        <div key={r.label}>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium">{r.label}</span>
            <span className="text-sm font-semibold tabular-nums">{pct.toFixed(1)}%</span>
          </div>
          <Progress value={pct} aria-label={`${r.name}: ${pct.toFixed(1)}% of target`} className="mt-1.5 h-2 bg-secondary" />
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground tabular-nums">
            <span>{formatRM(r.value)} of {formatRM(r.target)}</span>
            <span>{left > 0 ? `${formatRM(left)} to go` : 'Target reached'}</span>
          </div>
        </div>
      );
    })}
  </div>
);

const PersonalDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    prospects, prospectsError, refetchProspects, isLoadingProspects,
    dashboardStats, isLoadingDashboardStats, dashboardStatsError, refetchDashboardStats,
    mySalesReport, isLoadingMySalesReport, mySalesReportError, refetchMySalesReport,
    coachingSessions, isLoadingCoaching, coachingError, refetchCoachingSessions,
    getEventsForUser, isLoadingEvents, eventsError, refetchEvents,
  } = useData();
  const [period, setPeriod] = useState<Period>('ytd');

  useEffect(() => {
    refetchDashboardStats();
    refetchMySalesReport();
    refetchEvents();
    refetchCoachingSessions();
  }, []);

  const now = new Date();
  const stats = dashboardStats?.[period];

  // Targets live on the user record. Older accounts still have them in localStorage only.
  const stored = (key: string) => parseFloat(localStorage.getItem(`${key}_${currentUser?.id}`) ?? '') || undefined;
  const fyctTarget = currentUser?.fyct_target ?? stored('salesTarget') ?? DEFAULT_TARGET;
  const fycTarget = currentUser?.fyc_target ?? stored('fycTarget') ?? fyctTarget;

  // Add up the months the same way the Sales Report page does, so both show the same figures.
  const upToNow = (months?: number[]) => (months ?? []).slice(0, now.getMonth() + 1).reduce((s, v) => s + v, 0);

  const fromReport = period === 'ytd';
  const noc = fromReport ? mySalesReport?.noc_ytd : stats?.sales_noc;
  const ace = fromReport ? mySalesReport?.ace_ytd : stats?.sales_ace;
  const salesKnown = fromReport ? Boolean(mySalesReport) : Boolean(stats);
  const source = fromReport ? 'From your sales report' : 'From prospects you closed';

  const schedule = buildSchedule({
    appointments: prospects.filter(p => p.agent_id === currentUser?.id),
    sessions: coachingSessions,
    events: currentUser ? getEventsForUser(currentUser) : [],
  }, now);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dashboard" description={`Welcome back, ${currentUser?.name ?? ''}.`} actions={<PeriodSwitch value={period} onChange={setPeriod} />} />

      {(dashboardStatsError || mySalesReportError) && (
        <LoadError title="Some figures didn't load" error={[dashboardStatsError, mySalesReportError]} onRetry={() => { refetchDashboardStats(); refetchMySalesReport(); }}>
          Missing figures show as a dash, not as zero.
        </LoadError>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* First on phones: between meetings, the next appointment matters most. */}
        <Schedule
          className="lg:col-start-2 lg:row-span-4 lg:row-start-1"
          items={schedule}
          loading={isLoadingCoaching || isLoadingEvents || isLoadingProspects}
          errors={[coachingError, eventsError, prospectsError]}
          onRetry={() => { refetchEvents(); refetchCoachingSessions(); refetchProspects(); }}
        />

        <StatStrip
          loading={(fromReport && isLoadingMySalesReport && !mySalesReport) || (isLoadingDashboardStats && !dashboardStats)}
          stats={[
            { label: 'ACE', value: salesKnown ? formatRM(ace) : null, hint: source },
            { label: 'Cases (NOC)', value: salesKnown ? formatNumber(noc) : null, hint: source },
            { label: 'Average case (ACS)', value: salesKnown ? (noc ? formatRM((ace ?? 0) / noc) : '–') : null, hint: 'ACE divided by cases' },
          ]}
        />

        <AceByMonth reports={mySalesReport ? [mySalesReport] : []} source="From your sales report" loading={isLoadingMySalesReport} failed={Boolean(mySalesReportError)} />

        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Your {now.getFullYear()} target</CardTitle>
            <CardAction>
              <Button asChild variant="link" size="sm" className="-my-1.5 -mr-3"><Link to="/sales-report">Full report <ArrowRight aria-hidden /></Link></Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {isLoadingMySalesReport && !mySalesReport ? <Skeleton className="h-32 w-full" />
              : mySalesReportError ? <p className="text-sm text-muted-foreground">Your sales report is not available right now.</p>
              : !mySalesReport ? <p className="text-sm text-muted-foreground">No sales report for {now.getFullYear()} yet. It shows here once your admin uploads one.</p>
              : (
                <TargetProgress rows={[
                  { label: 'FYCt', name: 'FYCt', value: upToNow(mySalesReport.month_fyct), target: fyctTarget },
                  { label: 'FYC', name: 'FYC', value: upToNow(mySalesReport.month_fyc), target: fycTarget },
                ]} />
              )}
          </CardContent>
        </Card>

        <Pipeline stats={stats} loading={isLoadingDashboardStats && !dashboardStats} />
      </div>
    </div>
  );
};

/** Group leaders see their own figures here and their group's on Group Progress. */
const Dashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const isManagement = currentUser?.role === UserRole.ADMIN || currentUser?.role === UserRole.MASTER_TRAINER || currentUser?.role === UserRole.TRAINER;
  return isManagement ? <ManagementDashboard /> : <PersonalDashboard />;
};

export default Dashboard;
