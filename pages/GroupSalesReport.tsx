import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { UserRole, SalesReport as SalesReportType, Group, MONTH_LABELS } from '../types';
import { apiCall } from '../services/apiClient';
import { formatNumber, formatRM } from '../utils/format';
import { BarChart2, ChevronDown, ChevronRight, Download, Lock, SearchX } from 'lucide-react';
import * as XLSX from 'xlsx';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { SearchInput } from '@/components/app/SearchInput';
import { Series, TrendChart, TrendPoint } from '@/components/app/TrendChart';
import { StatStrip } from '@/components/app/StatStrip';
import { EmptyState, LoadError } from '@/components/app/states';

// ─── helpers ────────────────────────────────────────────────────────────────

const DEFAULT_TARGET = 400_000;

// Per-agent profile targets come from the sales report (echoed from the user record).
// Fall back to DEFAULT_TARGET when an agent hasn't set one (null).
const fyctTargetOf = (r: SalesReportType) => r.fyct_target ?? DEFAULT_TARGET;
const fycTargetOf  = (r: SalesReportType) => r.fyc_target  ?? DEFAULT_TARGET;

const agentCount = (count: number) => `${count} agent${count !== 1 ? 's' : ''}`;

// ─── Progress against a target ───────────────────────────────────────────────

/** What was achieved, its share of the target, and what is left. `large` is for the totals at the top. */
const TargetProgress: React.FC<{ label: string; name?: string; hideLabel?: boolean; large?: boolean; value: number; target: number }> = ({ label, name, hideLabel, large, value, target }) => {
  const share = target > 0 ? (value / target) * 100 : 0;
  const left = Math.max(target - value, 0);
  const bar = <Progress value={Math.min(Math.max(share, 0), 100)} aria-label={`${name ? `${name}, ` : ''}${label}: ${share.toFixed(1)}% of target`} className={cn('bg-secondary', large ? 'mt-2 h-2' : 'mt-1.5 h-1.5')} />;
  const toGo = left > 0 ? `${formatRM(left)} to go` : 'Target reached';

  if (large) {
    return (
      <div className="tabular-nums">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-sm font-medium">{label}</h3>
          <span className="text-2xl font-semibold tracking-tight">{share.toFixed(1)}%</span>
        </div>
        {bar}
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
          <span className="text-muted-foreground">{formatRM(value)} of {formatRM(target)}</span>
          <span className={cn('font-medium', left === 0 && 'text-success')}>{toGo}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="min-w-0 tabular-nums">
      {!hideLabel && <p className="text-xs text-muted-foreground">{label}</p>}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm whitespace-nowrap">
        <span>{formatRM(value)}</span>
        <span className="font-semibold">{share.toFixed(1)}%</span>
      </div>
      {bar}
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
        <span>of {formatRM(target)}</span>
        <span className={cn(left === 0 && 'font-medium text-success')}>{toGo}</span>
      </div>
    </div>
  );
};

/** Against the full year's FYC target, whatever the month. */
const statusOf = (fycPct: number): { variant: 'success' | 'secondary' | 'warning'; label: string } =>
  fycPct >= 100 ? { variant: 'success', label: 'Target met' }
    : fycPct >= 75 ? { variant: 'secondary', label: 'On track' }
    : fycPct >= 25 ? { variant: 'secondary', label: 'Progressing' }
    : { variant: 'warning', label: 'Needs attention' };

// ─── Trends ──────────────────────────────────────────────────────────────────

const SALES_SERIES: Series[] = [
  { key: 'fyct', label: 'FYCt', color: 'var(--chart-1)' },
  { key: 'fyc', label: 'FYC', color: 'var(--chart-2)' },
  { key: 'ace', label: 'ACE', color: 'var(--chart-3)' },
];
const CASES_SERIES: Series[] = [{ key: 'noc', label: 'NOC', color: 'var(--chart-1)' }];
const CASES_SHOWN = new Set(['noc']);

// ─── main page ───────────────────────────────────────────────────────────────

const GroupSalesReport: React.FC = () => {
  const { currentUser } = useAuth();
  const { salesReports, isLoadingSalesReports, salesReportsError, refetchSalesReports, users } = useData();

  const now          = new Date();
  const currentYear  = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [selectedYear,  setSelectedYear]  = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [trendLines,    setTrendLines]    = useState<Set<string>>(() => new Set(['fyct', 'fyc']));
  const [agentSearch,   setAgentSearch]   = useState('');
  // null = "All Groups" overview (multi-group viewers); a key = drilled into that group
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsFailed,  setGroupsFailed]  = useState(false);
  const [requestedYear, setRequestedYear] = useState<number | null>(null);

  const toggleTrend = (key: string) =>
    setTrendLines(prev => { const s = new Set(prev); if (s.has(key)) s.delete(key); else s.add(key); return s; });

  const loadGroups = () => {
    setGroupsFailed(false);
    apiCall('/groups').then(res => setGroups(Array.isArray(res.data) ? res.data : [])).catch(() => setGroupsFailed(true));
  };

  useEffect(() => {
    refetchSalesReports(selectedYear);
    setRequestedYear(selectedYear);
  }, [selectedYear]);
  useEffect(() => { loadGroups(); }, []);

  if (!currentUser) return null;

  const isGroupLeader = currentUser.role === UserRole.GROUP_LEADER;
  const isManagement  = currentUser.role === UserRole.ADMIN
    || currentUser.role === UserRole.MASTER_TRAINER
    || currentUser.role === UserRole.TRAINER;

  if (!isGroupLeader && !isManagement) {
    return <EmptyState icon={Lock} title="No access">You don't have access to the Group Sales Report.</EmptyState>;
  }

  const allReports: SalesReportType[] = salesReports;
  // The reports of the year picked before stay in memory until the new ones arrive, so check their year.
  const isLoading = requestedYear !== selectedYear || (isLoadingSalesReports && allReports[0]?.year !== selectedYear);
  const loadFailed = !isLoading && salesReportsError;
  const hasData = !isLoading && allReports.length > 0;
  const n = selectedMonth;
  const periodLabel = `Jan–${MONTH_LABELS[n - 1]} ${selectedYear}`;

  const sum = (r: SalesReportType, key: 'month_fyct' | 'month_fyc' | 'month_ace' | 'month_noc') =>
    (r[key] ?? []).slice(0, n).reduce((s, v) => s + v, 0);

  // ── Bucket reports by group (agent_id → users.group_id → group name) ────
  // The server already scopes /sales-reports per role (admin/MT = all groups,
  // trainer = managed groups, group leader = own group); here we present that
  // scope group-by-group instead of as one flat list.
  const UNASSIGNED = 'unassigned';
  const groupIdByAgent = new Map(users.map(u => [u.id, u.group_id]));
  const groupNameOf = (key: string) =>
    key === UNASSIGNED ? 'Unassigned' : (groups.find(g => g.id === key)?.name ?? 'Unknown Group');

  const buckets = new Map<string, SalesReportType[]>();
  for (const r of allReports) {
    const key = groupIdByAgent.get(r.agent_id) ?? UNASSIGNED;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(r);
  }
  const groupsInScope = [...buckets.entries()]
    .map(([key, rs]) => ({ key, name: groupNameOf(key), reports: rs }))
    .sort((a, b) =>
      b.reports.reduce((s, r) => s + sum(r, 'month_fyct'), 0) -
      a.reports.reduce((s, r) => s + sum(r, 'month_fyct'), 0)
    );

  // Group leaders are locked to their own group; a scope with exactly one group
  // auto-selects it. Everyone else starts on the "All Groups" overview.
  const lockedGroupKey = isGroupLeader
    ? (buckets.has(currentUser.group_id ?? '') ? currentUser.group_id! : (groupsInScope[0]?.key ?? null))
    : groupsInScope.length === 1 ? groupsInScope[0].key : null;
  const effectiveGroupKey = lockedGroupKey ?? selectedGroupKey;
  const selectedGroup = groupsInScope.find(g => g.key === effectiveGroupKey) ?? null;
  const isOverview = selectedGroup === null;
  const multiGroup = lockedGroupKey === null && groupsInScope.length > 1;
  const scopeName = selectedGroup?.name ?? (isGroupLeader ? 'My Group' : 'All Groups');

  // All aggregates below derive from the current selection.
  const reports: SalesReportType[] = selectedGroup ? selectedGroup.reports : allReports;

  // ── Aggregate YTD (month-array based, respects selectedMonth) ───────────

  const totalFyct = reports.reduce((s, r) => s + sum(r, 'month_fyct'), 0);
  const totalFyc  = reports.reduce((s, r) => s + sum(r, 'month_fyc'),  0);
  const totalAce  = reports.reduce((s, r) => s + sum(r, 'month_ace'),  0);
  const totalNoc  = reports.reduce((s, r) => s + sum(r, 'month_noc'),  0);

  // Group targets are the sum of each agent's personal target (falls back to default).
  const groupFyctTarget      = reports.reduce((s, r) => s + fyctTargetOf(r), 0) || DEFAULT_TARGET;
  const groupFycTarget       = reports.reduce((s, r) => s + fycTargetOf(r),  0) || DEFAULT_TARGET;
  const agentsTargetAchieved = reports.filter(r => sum(r, 'month_fyc') >= fycTargetOf(r)).length;

  // ── Sorted agents ────────────────────────────────────────────────────────

  const sortedReports = [...reports].sort((a, b) => sum(b, 'month_fyct') - sum(a, 'month_fyct'));

  // ── Monthly trend data ───────────────────────────────────────────────────

  // The API sends 0 both for "no sales" and for a month nobody has uploaded. A month is only taken as
  // not uploaded when nobody has a figure and it was still running when the reports were last written.
  const importedMonth = allReports.reduce((latest, r) => (r.imported_at > latest ? r.imported_at : latest), '').slice(0, 7);
  const pendingMonths = MONTH_LABELS.slice(0, n).flatMap((_, idx) => {
    const noFigures = allReports.every(r => [r.month_fyct, r.month_fyc, r.month_ace, r.month_noc].every(m => !m?.[idx]));
    return noFigures && importedMonth && `${selectedYear}-${String(idx + 1).padStart(2, '0')}` >= importedMonth ? [idx] : [];
  });

  const monthlyTrend: TrendPoint[] = MONTH_LABELS.slice(0, n).map((month, idx) => {
    const total = (key: 'month_fyct' | 'month_fyc' | 'month_ace' | 'month_noc') =>
      pendingMonths.includes(idx) ? null : reports.reduce((s, r) => s + (r[key]?.[idx] ?? 0), 0);
    return { month, fyct: total('month_fyct'), fyc: total('month_fyc'), ace: total('month_ace'), noc: total('month_noc') };
  });

  // ── Downloads (ETL-standard format) ─────────────────────────────────────

  const buildRows = () => reports.map(r => {
    const agentFyc     = sum(r, 'month_fyc');
    const agentFyct    = sum(r, 'month_fyct');
    const agentAce     = sum(r, 'month_ace');
    const agentNoc     = sum(r, 'month_noc');
    const fyctTarget   = fyctTargetOf(r);
    const fycTarget    = fycTargetOf(r);
    const fycPct       = (agentFyc  / fycTarget)  * 100;
    const fyctPct      = (agentFyct / fyctTarget) * 100;
    const row: Record<string, unknown> = {
      'Agent Code':      r.agent_code,
      'Agent Name':      r.agent_name,
      'Group':           groupNameOf(groupIdByAgent.get(r.agent_id) ?? UNASSIGNED),
      'FYCt Target':     fyctTarget,
      'FYCt (YTD)':     agentFyct,
      '% FYCt':          `${fyctPct.toFixed(2)}%`,
      'FYC Target':      fycTarget,
      'FYC (YTD)':      agentFyc,
      '% FYC':           `${fycPct.toFixed(2)}%`,
      'Shortage (FYC)':  Math.max(fycTarget - agentFyc, 0),
      'ACE (YTD)':      agentAce,
      'NOC (YTD)':      agentNoc,
    };
    MONTH_LABELS.forEach((m, idx) => {
      row[`${m} FYCt`] = r.month_fyct?.[idx] ?? 0;
      row[`${m} FYC`]  = r.month_fyc?.[idx]  ?? 0;
      row[`${m} ACE`]  = r.month_ace?.[idx]  ?? 0;
      row[`${m} NOC`]  = r.month_noc?.[idx]  ?? 0;
    });
    return row;
  });

  const fileScope = selectedGroup ? selectedGroup.name.replace(/[^\w]+/g, '') : 'AllGroups';

  const downloadExcel = () => {
    const ws = XLSX.utils.json_to_sheet(buildRows());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Group Sales Report');
    XLSX.writeFile(wb, `VistaQ_GroupSalesReport_${fileScope}_${MONTH_LABELS[n - 1]}_${selectedYear}.xlsx`);
  };

  const downloadCSV = () => {
    const rows = buildRows();
    const headers = Object.keys(rows[0] ?? {});
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => {
      const v = String((r as any)[h]);
      return v.includes(',') ? `"${v}"` : v;
    }).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `VistaQ_GroupSalesReport_${fileScope}_${MONTH_LABELS[n - 1]}_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // ─── what the screen shows ────────────────────────────────────────────────
  const yearToDate = n === 1 ? `Jan ${selectedYear}` : periodLabel;
  const pendingLabel = pendingMonths.length === 0 ? '' : pendingMonths.length === 1
    ? MONTH_LABELS[pendingMonths[0]]
    : `${MONTH_LABELS[pendingMonths[0]]}–${MONTH_LABELS[pendingMonths[pendingMonths.length - 1]]}`;
  const drilledIn = !isOverview && multiGroup;
  // Without the user list nobody can be matched to a group, and everyone lands in "Unassigned".
  const groupsKnown = users.length > 0;

  const openGroup = (key: string | null) => {
    setSelectedGroupKey(key);
    setAgentSearch('');
    window.scrollTo(0, 0);
  };

  const groupRows = groupsInScope.map(g => ({
    key: g.key,
    name: g.name,
    note: `${agentCount(g.reports.length)}, ${g.reports.filter(r => sum(r, 'month_fyc') >= fycTargetOf(r)).length} on target`,
    fyct: g.reports.reduce((s, r) => s + sum(r, 'month_fyct'), 0),
    fyc: g.reports.reduce((s, r) => s + sum(r, 'month_fyc'), 0),
    fyctTarget: g.reports.reduce((s, r) => s + fyctTargetOf(r), 0) || DEFAULT_TARGET,
    fycTarget: g.reports.reduce((s, r) => s + fycTargetOf(r), 0) || DEFAULT_TARGET,
  }));

  const agentRows = sortedReports.map((r, idx) => {
    const fyc = sum(r, 'month_fyc');
    return {
      report: r,
      rank: idx + 1,
      fyct: sum(r, 'month_fyct'),
      fyc,
      ace: sum(r, 'month_ace'),
      noc: sum(r, 'month_noc'),
      status: statusOf((fyc / fycTargetOf(r)) * 100),
    };
  });
  const q = agentSearch.trim().toLowerCase();
  const shownAgents = q
    ? agentRows.filter(({ report: r }) => r.agent_name?.toLowerCase().includes(q) || r.agent_code?.toLowerCase().includes(q))
    : agentRows;

  const reportLink = (r: SalesReportType) => (
    <Button asChild variant="outline" size="sm">
      <Link to={`/sales-report?agent=${r.agent_id}`}>View report<span className="sr-only"> for {r.agent_name}</span></Link>
    </Button>
  );
  const groupButton = (g: { key: string; name: string }) => (
    <Button variant="outline" size="sm" onClick={() => openGroup(g.key)}>View group<span className="sr-only"> {g.name}</span><ChevronRight aria-hidden /></Button>
  );

  // ─── render ───────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={drilledIn ? scopeName : 'Group Sales Report'}
        description={
          !hasData || !groupsKnown ? yearToDate
            : drilledIn ? `Group sales report, ${agentCount(reports.length)}, ${yearToDate}`
            : isOverview ? `${groupsInScope.length} group${groupsInScope.length !== 1 ? 's' : ''}, ${agentCount(reports.length)}, ${yearToDate}`
            : `${scopeName}, ${agentCount(reports.length)}, ${yearToDate}`
        }
        back={drilledIn ? { label: 'All groups', onClick: () => openGroup(null) } : { label: 'Group Progress', to: '/group' }}
        actions={
          <>
            <NativeSelect aria-label="Month" value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))}>
              {MONTH_LABELS.map((label, idx) => <NativeSelectOption key={label} value={idx + 1}>{label}</NativeSelectOption>)}
            </NativeSelect>
            <NativeSelect aria-label="Year" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))}>
              {[currentYear - 1, currentYear, currentYear + 1].map(y => <NativeSelectOption key={y} value={y}>{y}</NativeSelectOption>)}
            </NativeSelect>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="bg-card" disabled={!hasData}><Download aria-hidden /> Download <ChevronDown aria-hidden /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={() => downloadExcel()}>Excel report</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => downloadCSV()}>CSV report</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {loadFailed && <LoadError title="Group sales didn't load" onRetry={() => refetchSalesReports(selectedYear)} />}
      {groupsFailed && !loadFailed && (
        <LoadError title="Group names didn't load" onRetry={loadGroups}>The figures are complete, but groups show without their names.</LoadError>
      )}

      {isLoading ? (
        <div role="status" aria-label="Loading group sales" className="flex flex-col gap-6">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-26 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      ) : !hasData ? !loadFailed && (
        <Card>
          <EmptyState icon={BarChart2} title={`No sales data for ${selectedYear} yet`}>Group sales show here once a sales report has been uploaded.</EmptyState>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>{isOverview ? 'Combined target' : 'Group target'}</CardTitle>
              <CardDescription>{yearToDate}{pendingLabel && `, no ${pendingLabel} figures yet`}. The sum of every agent's own target.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2 md:gap-10">
              <TargetProgress large label="FYCt" value={totalFyct} target={groupFyctTarget} />
              <TargetProgress large label="FYC" value={totalFyc} target={groupFycTarget} />
            </CardContent>
          </Card>

          <StatStrip
            stats={[
              { label: 'ACE', value: formatRM(totalAce), hint: `${formatRM(Math.round(totalAce / Math.max(reports.length, 1)))} average per agent` },
              { label: 'NOC', value: formatNumber(totalNoc), hint: `${(totalNoc / Math.max(reports.length, 1)).toFixed(1)} average per agent` },
              { label: 'Agents on target', value: `${agentsTargetAchieved} of ${reports.length}`, hint: 'Reached their FYC target' },
            ]}
          />

          {!groupsKnown && (
            <p className="text-sm text-muted-foreground">Agents couldn't be matched to their groups yet, so they are listed together. Reload the page to try again.</p>
          )}

          {isOverview ? (
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>Groups</CardTitle>
                <CardDescription>Highest FYCt first</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="hidden lg:block">
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="pl-0">Group</TableHead>
                        <TableHead className="w-[30%] px-4">FYCt</TableHead>
                        <TableHead className="w-[30%] px-4">FYC</TableHead>
                        <TableHead className="w-32 pr-0"><span className="sr-only">Open</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupRows.map(g => (
                        <TableRow key={g.key} className="hover:bg-transparent">
                          <TableCell className="py-4 pl-0 whitespace-normal">
                            <p className="font-medium break-words">{g.name}</p>
                            <p className="mt-0.5 text-muted-foreground">{g.note}</p>
                          </TableCell>
                          <TableCell className="px-4 py-4"><TargetProgress hideLabel label="FYCt" name={g.name} value={g.fyct} target={g.fyctTarget} /></TableCell>
                          <TableCell className="px-4 py-4"><TargetProgress hideLabel label="FYC" name={g.name} value={g.fyc} target={g.fycTarget} /></TableCell>
                          <TableCell className="py-4 pr-0 text-right">{groupButton(g)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ul className="-my-4 flex flex-col divide-y lg:hidden">
                  {groupRows.map(g => (
                    <li key={g.key} className="flex flex-col gap-3 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium break-words">{g.name}</p>
                          <p className="text-muted-foreground">{g.note}</p>
                        </div>
                        {groupButton(g)}
                      </div>
                      <div className="grid grid-cols-2 gap-5">
                        <TargetProgress label="FYCt" name={g.name} value={g.fyct} target={g.fyctTarget} />
                        <TargetProgress label="FYC" name={g.name} value={g.fyc} target={g.fycTarget} />
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex flex-col gap-1">
                  <CardTitle role="heading" aria-level={2}>Agents</CardTitle>
                  <CardDescription>Highest FYCt first. Status follows the full-year FYC target.</CardDescription>
                </div>
                <SearchInput label="Search agents by name or ID" placeholder="Agent name or ID" value={agentSearch} onChange={e => setAgentSearch(e.target.value)} className="w-full sm:w-72" />
              </CardHeader>
              <CardContent>
                {shownAgents.length === 0 ? (
                  <EmptyState icon={SearchX} title={`No agents match "${agentSearch.trim()}"`} action={<Button variant="outline" size="sm" onClick={() => setAgentSearch('')}>Clear search</Button>} className="py-8" />
                ) : (
                  <>
                    <div className="hidden lg:block">
                      <Table className="table-fixed">
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-9 pl-0"><span className="sr-only">Rank</span></TableHead>
                            <TableHead className="pl-0">Agent</TableHead>
                            <TableHead className="w-[23%] px-4">FYCt</TableHead>
                            <TableHead className="w-[23%] px-4">FYC</TableHead>
                            <TableHead className="w-30 text-right">ACE</TableHead>
                            <TableHead className="w-14 text-right">NOC</TableHead>
                            <TableHead className="w-32 pr-0"><span className="sr-only">Open</span></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {shownAgents.map(({ report: r, rank, fyct, fyc, ace, noc, status }) => (
                            <TableRow key={r.id} className="hover:bg-transparent">
                              <TableCell className="py-4 pl-0 align-top text-muted-foreground tabular-nums">{rank}</TableCell>
                              <TableCell className="py-4 pl-0 align-top whitespace-normal">
                                <p className="font-medium break-words">{r.agent_name}</p>
                                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">{r.agent_code} <Badge variant={status.variant}>{status.label}</Badge></p>
                              </TableCell>
                              <TableCell className="px-4 py-4 align-top"><TargetProgress hideLabel label="FYCt" name={r.agent_name} value={fyct} target={fyctTargetOf(r)} /></TableCell>
                              <TableCell className="px-4 py-4 align-top"><TargetProgress hideLabel label="FYC" name={r.agent_name} value={fyc} target={fycTargetOf(r)} /></TableCell>
                              <TableCell className="py-4 text-right align-top tabular-nums">{formatRM(ace)}</TableCell>
                              <TableCell className="py-4 text-right align-top tabular-nums">{formatNumber(noc)}</TableCell>
                              <TableCell className="py-4 pr-0 text-right">{reportLink(r)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <ul className="-mb-4 flex flex-col divide-y border-t lg:hidden">
                      {shownAgents.map(({ report: r, rank, fyct, fyc, ace, noc, status }) => (
                        <li key={r.id} className="flex flex-col gap-3 py-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium break-words"><span className="mr-2 text-muted-foreground tabular-nums">{rank}</span>{r.agent_name}</p>
                              <p className="mt-0.5 text-muted-foreground">{r.agent_code}</p>
                            </div>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-5">
                            <TargetProgress label="FYCt" name={r.agent_name} value={fyct} target={fyctTargetOf(r)} />
                            <TargetProgress label="FYC" name={r.agent_name} value={fyc} target={fycTargetOf(r)} />
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <p className="tabular-nums"><span className="text-muted-foreground">ACE</span> {formatRM(ace)} <span className="ml-3 text-muted-foreground">NOC</span> {formatNumber(noc)}</p>
                            {reportLink(r)}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>Monthly trend</CardTitle>
              <CardDescription>
                {isOverview ? 'All groups together' : groupsKnown ? `All agents in ${scopeName}` : 'All agents'}, {yearToDate}{pendingLabel && `. No figures for ${pendingLabel} yet, so the lines stop before it.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-8 lg:grid-cols-2">
              <TrendChart
                title="Sales in RM" period={yearToDate} data={monthlyTrend} series={SALES_SERIES} shown={trendLines} onToggle={toggleTrend}
                format={formatRM} emptyText="No figures for this period yet." loading={false}
              />
              <TrendChart
                title="Cases (NOC)" period={yearToDate} data={monthlyTrend} series={CASES_SERIES} shown={CASES_SHOWN} onToggle={toggleTrend}
                format={formatNumber} emptyText="No figures for this period yet." loading={false}
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

export default GroupSalesReport;
