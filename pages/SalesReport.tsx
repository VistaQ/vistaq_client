import React, { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { SalesReport as SalesReportType, MONTH_LABELS, UserRole } from '../types';
import { formatNumber, formatRM } from '../utils/format';
import { ChevronDown, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { Segmented } from '@/components/app/Segmented';
import { Series, TrendChart, TrendPoint } from '@/components/app/TrendChart';
import { StatStrip } from '@/components/app/StatStrip';
import { LoadError } from '@/components/app/states';

// ─── helpers ────────────────────────────────────────────────────────────────

const DEFAULT_TARGET = 400_000; // per-agent MDRT default — scaled by agent count for team views

const rm = (v: number) => 'RM ' + Math.round(v).toLocaleString('en-MY');
const pct = (v: number) => (v * 100).toFixed(1) + '%';
const clamp = (v: number) => Math.min(Math.max(v, 0), 100);

// ─── section nav ────────────────────────────────────────────────────────────

const SECTIONS = [
  { id: 'milestone', label: 'Target' },
  { id: 'figures', label: 'Figures' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'products', label: 'Products' },
  { id: 'trends', label: 'Trends' },
];

// Clears whatever is stuck to the top: the app bar below xl, and the section nav from md up.
const SECTION_CLASS = 'scroll-mt-18 outline-none md:scroll-mt-32 xl:scroll-mt-18';

const goToSection = (id: string) => {
  const section = document.getElementById(id);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  section?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  section?.focus({ preventScroll: true });
};

const SectionNav: React.FC = () => (
  <nav aria-label="Report sections" className="sticky top-14 z-20 -mx-4 hidden border-b bg-background px-4 sm:-mx-6 sm:px-6 md:block xl:top-0 xl:-mx-8 xl:px-8">
    <div className="-ml-3 flex gap-1 py-1.5">
      {SECTIONS.map(s => (
        <Button key={s.id} variant="ghost" size="sm" className="text-muted-foreground" onClick={() => goToSection(s.id)}>{s.label}</Button>
      ))}
    </div>
  </nav>
);

// ─── Trends ──────────────────────────────────────────────────────────────────

const SALES_SERIES: Series[] = [
  { key: 'fyct', label: 'FYCt', color: 'var(--chart-1)' },
  { key: 'fyc', label: 'FYC', color: 'var(--chart-2)' },
  { key: 'ace', label: 'ACE', color: 'var(--chart-3)' },
];
const COUNT_SERIES: Series[] = [
  { key: 'prospects', label: 'Prospects', color: 'var(--chart-1)' },
  { key: 'appointments', label: 'Appointments', color: 'var(--chart-2)' },
  { key: 'meetings', label: 'Sales meetings', color: 'var(--chart-3)' },
  { key: 'sales', label: 'Closed sales', color: 'var(--chart-4)' },
  { key: 'noc', label: 'NOC', color: 'var(--chart-5)' },
];

// ─── Rows with bars ──────────────────────────────────────────────────────────

const Bar: React.FC<{ share: number; className?: string; fill?: string }> = ({ share, className, fill = 'bg-primary' }) => (
  <span aria-hidden className={cn('block h-1.5 overflow-hidden rounded-full bg-secondary', className)}>
    <span className={cn('block h-full rounded-full transition-transform duration-200 ease-out', fill)} style={{ transform: `translateX(-${100 - clamp(share * 100)}%)` }} />
  </span>
);

const TargetProgress: React.FC<{ label: string; value: number; target: number }> = ({ label, value, target }) => {
  const share = target > 0 ? (value / target) * 100 : 0;
  const left = Math.max(target - value, 0);
  return (
    <div className="tabular-nums">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-sm font-medium">{label}</h3>
        <span className="text-2xl font-semibold tracking-tight">{share.toFixed(1)}%</span>
      </div>
      <Progress value={clamp(share)} aria-label={`${label}: ${share.toFixed(1)}% of target`} className="mt-2 h-2 bg-secondary" />
      <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
        <span className="text-muted-foreground">{formatRM(value)} of {formatRM(target)}</span>
        {left > 0 ? <span className="font-medium">{formatRM(left)} to go</span> : <span className="font-medium text-success">Target reached</span>}
      </div>
    </div>
  );
};

const AGING_BUCKETS = [
  { label: '0–7 days',     tag: 'Fresh',    min: 0,  max: 7        },
  { label: '8–14 days',    tag: 'Ageing',   min: 8,  max: 14       },
  { label: '15–21 days',   tag: 'Stale',    min: 15, max: 21       },
  { label: '22–28 days',   tag: 'Overdue',  min: 22, max: 28,       tone: { text: 'text-warning', bar: 'bg-warning' } },
  { label: 'Over 28 days', tag: 'Critical', min: 29, max: Infinity, tone: { text: 'text-destructive', bar: 'bg-destructive' } },
];

/** How long open work has waited. Only the last two buckets take a colour, and only when something is in them. */
const AgingList: React.FC<{ title: string; days: number[] }> = ({ title, days }) => {
  const rows = AGING_BUCKETS.map(b => {
    const count = days.filter(d => d >= b.min && d <= b.max).length;
    return { ...b, count, tone: count > 0 ? b.tone : undefined };
  });
  const max = Math.max(...rows.map(r => r.count), 1);
  const total = rows.reduce((s, r) => s + r.count, 0);
  return (
    <div className="min-w-0">
      <h3 className="flex justify-between gap-4 text-sm font-medium">{title}<span className="tabular-nums">{formatNumber(total)}</span></h3>
      {total === 0 ? <p className="mt-3 text-sm text-muted-foreground">None waiting.</p> : <ul className="mt-3 flex flex-col gap-3">
        {rows.map(r => (
          <li key={r.label} className={cn('grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-sm', r.tone?.text)}>
            <span>{r.label} <span className={cn('ml-1', !r.tone && 'text-muted-foreground')}>{r.tag}</span></span>
            <span className="text-right font-semibold tabular-nums">{formatNumber(r.count)}</span>
            <Bar share={r.count / max} fill={r.tone?.bar} className="col-span-2" />
          </li>
        ))}
      </ul>}
    </div>
  );
};

// ─── main page ───────────────────────────────────────────────────────────────

const SalesReportPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { currentUser } = useAuth();
  const {
    mySalesReport, isLoadingMySalesReport, mySalesReportError, refetchMySalesReport,
    salesReports, isLoadingSalesReports, salesReportsError, refetchSalesReports,
    prospects, isLoadingProspects, prospectsError, refetchProspects, getProspectsByScope,
  } = useData();

  const now          = new Date();
  const currentYear  = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [selectedYear,  setSelectedYear]  = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [period,        setPeriod]        = useState<'ytd' | 'mtd'>('ytd');
  const [trendLines,    setTrendLines]    = useState<Set<string>>(() => new Set(['fyct', 'fyc', 'prospects', 'sales']));
  const [requestedYear, setRequestedYear] = useState<number | null>(null);

  // "?agent=<id>" — a group leader / trainer / master trainer / admin drilling into a
  // specific agent from the Group Sales Report. Agents can only ever view themselves.
  const agentParam = searchParams.get('agent');
  const viewedAgentId =
    currentUser && currentUser.role !== UserRole.AGENT && agentParam && agentParam !== currentUser.id
      ? agentParam
      : null;

  // Agent drill-down reads from the bulk (role-scoped) list; own view uses /me.
  const loadSales = () => (viewedAgentId ? refetchSalesReports(selectedYear) : refetchMySalesReport(selectedYear));

  useEffect(() => {
    loadSales();
    setRequestedYear(selectedYear);
  }, [selectedYear, viewedAgentId]);

  const toggleTrendLine = (key: string) =>
    setTrendLines(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });

  if (!currentUser) return null;

  // Without an agent to drill into, the individual Sales Report is a personal view —
  // trainers/master trainers/admins have no production of their own, so they're sent
  // to the dashboard. (They reach this page via "View Report" on the Group Sales Report.)
  if (
    !viewedAgentId &&
    (currentUser.role === UserRole.ADMIN ||
      currentUser.role === UserRole.MASTER_TRAINER ||
      currentUser.role === UserRole.TRAINER)
  ) {
    return <Navigate to="/dashboard" replace />;
  }

  // ─── ETL data ─────────────────────────────────────────────────────────────
  const viewedReport = viewedAgentId ? salesReports.find(r => r.agent_id === viewedAgentId) : undefined;
  const myReport: SalesReportType | undefined = viewedAgentId ? viewedReport : (mySalesReport ?? undefined);
  // The report of the year picked before stays in memory until the new one arrives, so check its year.
  const isFetchingSales = viewedAgentId ? isLoadingSalesReports : isLoadingMySalesReport;
  const salesLoading = requestedYear !== selectedYear || (isFetchingSales && myReport?.year !== selectedYear);
  const salesFailed = !salesLoading && (viewedAgentId ? salesReportsError : mySalesReportError);
  const hasSales = !salesLoading && myReport !== undefined;
  const n = selectedMonth; // effective period index (1-based)

  // ─── Sales target ─────────────────────────────────────────────────────────
  // Own view: targets from the user record (legacy localStorage fallback, then default).
  // Agent drill-down: targets echoed on the agent's sales report row.
  const lsFyct        = parseFloat(localStorage.getItem(`salesTarget_${currentUser.id}`) ?? '0');
  const ownFyctTarget = currentUser.fyct_target ?? (lsFyct > 0 ? lsFyct : DEFAULT_TARGET);
  const lsFyc         = parseFloat(localStorage.getItem(`fycTarget_${currentUser.id}`)   ?? '0');
  const ownFycTarget  = currentUser.fyc_target ?? (lsFyc > 0 ? lsFyc : ownFyctTarget);
  const salesTarget   = viewedAgentId ? (viewedReport?.fyct_target ?? DEFAULT_TARGET) : ownFyctTarget; // FYCt target
  const fycTarget     = viewedAgentId ? (viewedReport?.fyc_target ?? (viewedReport?.fyct_target ?? DEFAULT_TARGET)) : ownFycTarget;
  const usesDefaultTarget = viewedAgentId
    ? viewedReport !== undefined && viewedReport.fyct_target == null
    : currentUser.fyct_target == null && !(lsFyct > 0);
  // Someone can have an FYC target of their own and no FYCt target. Then only FYCt uses the default.
  const hasFycTarget = viewedAgentId ? viewedReport?.fyc_target != null : currentUser.fyc_target != null || lsFyc > 0;

  // Computed-from-arrays period values
  const ytdFyct = (myReport?.month_fyct ?? []).slice(0, n).reduce((s, v) => s + v, 0);
  const ytdFyc  = (myReport?.month_fyc  ?? []).slice(0, n).reduce((s, v) => s + v, 0);
  const ytdAce  = (myReport?.month_ace  ?? []).slice(0, n).reduce((s, v) => s + v, 0);
  const ytdNoc  = (myReport?.month_noc  ?? []).slice(0, n).reduce((s, v) => s + v, 0);
  const mtdFyct = myReport?.month_fyct?.[n - 1] ?? 0;
  const mtdFyc  = myReport?.month_fyc?.[n - 1]  ?? 0;
  const mtdAce  = myReport?.month_ace?.[n - 1]  ?? 0;
  const mtdNoc  = myReport?.month_noc?.[n - 1]  ?? 0;

  const isYtd = period === 'ytd';

  // The API sends 0 both for "no sales" and for a month nobody has uploaded. A month is only taken
  // as not uploaded when every figure is 0 and it was still running when the report was last written.
  const importedMonth = (myReport?.imported_at ?? '').slice(0, 7);
  const pendingMonths = MONTH_LABELS.slice(0, n).flatMap((_, idx) => {
    const noFigures = !!myReport && [myReport.month_fyct, myReport.month_fyc, myReport.month_ace, myReport.month_noc].every(m => !m?.[idx]);
    return noFigures && importedMonth && `${selectedYear}-${String(idx + 1).padStart(2, '0')}` >= importedMonth ? [idx] : [];
  });

  // ─── Prospect data ────────────────────────────────────────────────────────
  // Agent drill-down: only that agent's prospects (server RLS already limits what
  // the viewer receives). Own view: the usual role scope.
  const allProspects = viewedAgentId
    ? prospects.filter(p => p.agent_id === viewedAgentId)
    : getProspectsByScope(currentUser);

  const inMtd = (d: string | null | undefined): boolean => {
    if (!d) return false;
    const dt = new Date(d);
    return dt.getFullYear() === selectedYear && dt.getMonth() + 1 === selectedMonth;
  };
  const inYtd = (d: string | null | undefined): boolean => {
    if (!d) return false;
    const dt = new Date(d);
    return dt.getFullYear() === selectedYear && dt.getMonth() + 1 <= selectedMonth;
  };

  const g = allProspects.filter(p => inMtd(p.prospect_entered_at)).length;
  const G = allProspects.filter(p => inYtd(p.prospect_entered_at)).length;
  const h = allProspects.filter(p => inMtd(p.appointment_completed_at)).length;
  const H = allProspects.filter(p => inYtd(p.appointment_completed_at)).length;
  const i = allProspects.filter(p => p.sales_parts_completed?.length && inMtd(p.sales_completed_at)).length;
  const I = allProspects.filter(p => p.sales_parts_completed?.length && inYtd(p.sales_completed_at)).length;
  const j = allProspects.filter(p => p.sales_outcome === 'successful' && inMtd(p.sales_completed_at)).length;
  const J = allProspects.filter(p => p.sales_outcome === 'successful' && inYtd(p.sales_completed_at)).length;

  const divOrDash = (num: number, den: number) => den === 0 ? '—' : pct(num / den);

  // ─── Prospect & Meeting Aging ─────────────────────────────────────────────
  const agingToday = new Date();
  const daysSince = (d: string | null | undefined): number => {
    if (!d) return 0;
    const dt = new Date(d);
    return isNaN(dt.getTime()) ? 0 : Math.floor((agingToday.getTime() - dt.getTime()) / 86_400_000);
  };
  const openProspects = allProspects.filter(p =>
    !p.sales_outcome && p.current_stage !== 'sales' && p.prospect_entered_at
  );
  const openMeetings = allProspects.filter(p =>
    !p.sales_outcome && p.appointment_status === 'done' && p.appointment_completed_at
  );

  // ─── Product summary ──────────────────────────────────────────────────────
  const successfulSales = allProspects.filter(p => p.sales_outcome === 'successful');
  const productMap: Record<string, { count: number; ace: number }> = {};
  for (const s of successfulSales) {
    for (const prod of s.products_sold ?? []) {
      if (!prod.productName) continue;
      if (!productMap[prod.productName]) productMap[prod.productName] = { count: 0, ace: 0 };
      productMap[prod.productName].count++;
      productMap[prod.productName].ace += prod.amount ?? 0;
    }
  }
  const productRows = Object.entries(productMap)
    .map(([name, d]) => ({ name, ...d }))
    .sort((a, b) => b.ace - a.ace);
  const totalProdCount = productRows.reduce((s, r) => s + r.count, 0);
  const totalProdACE   = productRows.reduce((s, r) => s + r.ace,   0);

  const prospectsLoading = isLoadingProspects && prospects.length === 0;
  const prospectsMissing = prospectsLoading || prospectsError;

  // ─── Monthly trend data ───────────────────────────────────────────────────
  const trendData: TrendPoint[] = MONTH_LABELS.slice(0, n).map((label, idx) => {
    const inMonth = (d: string | null | undefined) => {
      if (!d) return false;
      const dt = new Date(d);
      return dt.getFullYear() === selectedYear && dt.getMonth() === idx;
    };
    // Prospects are recorded live, so a month that hasn't started has no figure rather than 0.
    const started = !prospectsMissing && (selectedYear < currentYear || (selectedYear === currentYear && idx < currentMonth));
    const count = (test: (p: typeof allProspects[0]) => unknown) => (started ? allProspects.filter(test).length : null);
    const sales = (months?: number[]) => (hasSales && !pendingMonths.includes(idx) ? months?.[idx] ?? 0 : null);
    return {
      month:        label,
      prospects:    count(p => inMonth(p.prospect_entered_at)),
      appointments: count(p => inMonth(p.appointment_completed_at)),
      meetings:     count(p => p.sales_parts_completed?.length && inMonth(p.sales_completed_at)),
      sales:        count(p => p.sales_outcome === 'successful' && inMonth(p.sales_completed_at)),
      fyct: sales(myReport?.month_fyct),
      fyc:  sales(myReport?.month_fyc),
      ace:  sales(myReport?.month_ace),
      noc:  sales(myReport?.month_noc),
    };
  });

  // ─── Monthly averages ─────────────────────────────────────────────────────
  const avgFyct = n > 0 ? ytdFyct / n : 0;
  const avgFyc  = n > 0 ? ytdFyc  / n : 0;
  const avgAce  = n > 0 ? ytdAce  / n : 0;
  const avgNoc  = n > 0 ? ytdNoc  / n : 0;

  const monthsLeft = Math.max(12 - n, 0);
  const periodLabel = `Jan–${MONTH_LABELS[n - 1]} ${selectedYear}`;

  // ─── Shared report row — matches company ETL format ──────────────────────
  // Columns: Agent Code | Agent Name | FYCt (YTD) | % FYCt | FYC (YTD) | % FYC |
  //          Shortage (FYC) | ACE (YTD) | NOC (YTD) | Jan FYCt | Jan FYC | Jan ACE | Jan NOC | … | Dec …
  const buildReportRow = (): Record<string, string | number> | null => {
    if (!myReport) return null;
    const fycPct  = fycTarget  > 0 ? (ytdFyc  / fycTarget)  * 100 : 0;
    const fyctPct = salesTarget > 0 ? (ytdFyct / salesTarget) * 100 : 0;
    const row: Record<string, string | number> = {
      'Agent Code':      myReport.agent_code,
      'Agent Name':      myReport.agent_name,
      'FYCt (YTD)':     ytdFyct,
      '% FYCt':          `${fyctPct.toFixed(2)}%`,
      'FYC (YTD)':      ytdFyc,
      '% FYC':           `${fycPct.toFixed(2)}%`,
      'Shortage (FYC)':  Math.max(fycTarget - ytdFyc, 0),
      'ACE (YTD)':      ytdAce,
      'NOC (YTD)':      ytdNoc,
    };
    MONTH_LABELS.forEach((m, idx) => {
      row[`${m} FYCt`] = myReport.month_fyct?.[idx] ?? 0;
      row[`${m} FYC`]  = myReport.month_fyc?.[idx]  ?? 0;
      row[`${m} ACE`]  = myReport.month_ace?.[idx]  ?? 0;
      row[`${m} NOC`]  = myReport.month_noc?.[idx]  ?? 0;
    });
    return row;
  };

  // ─── Download: Excel (ETL-standard format) ───────────────────────────────
  const downloadExcel = () => {
    const row = buildReportRow();
    if (!row) return;

    // Sheet 1 — ETL summary row (matches company format)
    const wsSummary = XLSX.utils.json_to_sheet([row]);
    // Set column widths: first 9 columns wider, monthly columns narrower
    const colWidths = [
      { wch: 14 }, // Agent Code
      { wch: 24 }, // Agent Name
      { wch: 14 }, // FYCt (YTD)
      { wch: 10 }, // % FYCt
      { wch: 14 }, // FYC (YTD)
      { wch: 10 }, // % FYC
      { wch: 16 }, // Shortage (FYC)
      { wch: 14 }, // ACE (YTD)
      { wch: 10 }, // NOC (YTD)
      ...Array(48).fill({ wch: 12 }), // 12 months × 4 metrics
    ];
    wsSummary['!cols'] = colWidths;

    // Sheet 2 — monthly breakdown (human-readable)
    const monthlyRows = myReport
      ? MONTH_LABELS.map((month, idx) => ({
          Month:  month,
          'FYCt': myReport!.month_fyct?.[idx] ?? 0,
          'FYC':  myReport!.month_fyc?.[idx]  ?? 0,
          'ACE':  myReport!.month_ace?.[idx]  ?? 0,
          'NOC':  myReport!.month_noc?.[idx]  ?? 0,
        }))
      : [];

    const wsMonthly = XLSX.utils.json_to_sheet(monthlyRows);
    wsMonthly['!cols'] = [{ wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 8 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsSummary, 'ETL Summary');
    if (monthlyRows.length > 0) XLSX.utils.book_append_sheet(wb, wsMonthly, 'Monthly Breakdown');
    XLSX.writeFile(wb, `VistaQ_SalesReport_${MONTH_LABELS[n - 1]}_${selectedYear}.xlsx`);
  };

  // ─── Download: CSV ────────────────────────────────────────────────────────
  const downloadCSV = () => {
    const row = buildReportRow();
    if (!row) return;
    const headers = Object.keys(row);
    const csv = [
      headers.join(','),
      headers.map(h => {
        const v = String(row[h]);
        return v.includes(',') ? `"${v}"` : v;
      }).join(','),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `VistaQ_SalesReport_${MONTH_LABELS[n - 1]}_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // ─── Download: PDF ────────────────────────────────────────────────────────
  const downloadPDF = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const PW = doc.internal.pageSize.getWidth();
    const PH = doc.internal.pageSize.getHeight();
    const M  = 14; // margin
    const CW = PW - M * 2; // content width

    // ── Palette ──
    const navy     = [15,  23,  42]  as [number,number,number]; // slate-900
    const blue600  = [37,  99,  235] as [number,number,number];
    const blue50   = [239, 246, 255] as [number,number,number];
    const green600 = [22,  163, 74]  as [number,number,number];
    const green50  = [240, 253, 244] as [number,number,number];
    const teal600  = [13,  148, 136] as [number,number,number];
    const teal50   = [240, 253, 250] as [number,number,number];
    const purple600= [124, 58,  237] as [number,number,number];
    const purple50 = [245, 243, 255] as [number,number,number];
    const slate700 = [51,  65,  85]  as [number,number,number];
    const slate500 = [100, 116, 139] as [number,number,number];
    const slate200 = [226, 232, 240] as [number,number,number];
    const slate50c = [248, 250, 252] as [number,number,number];
    const red500   = [239, 68,  68]  as [number,number,number];
    const white    = [255, 255, 255] as [number,number,number];
    const muted    = [148, 163, 184] as [number,number,number]; // slate-400

    let y = 0;
    const checkPage = (need: number) => { if (y + need > PH - 18) { doc.addPage(); y = 20; } };

    // ════════════════════════════════════════════════════════════
    // PAGE 1 — HEADER BANNER
    // ════════════════════════════════════════════════════════════
    // Navy background
    doc.setFillColor(...navy);
    doc.rect(0, 0, PW, 54, 'F');
    // Blue accent stripe at top
    doc.setFillColor(...blue600);
    doc.rect(0, 0, PW, 2.5, 'F');

    // Brand name
    doc.setTextColor(...white);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('VistaQ', M, 17);
    // Report title
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...muted);
    doc.text('Sales Performance Report', M, 26);
    // Period + date
    doc.setFontSize(8);
    doc.text(`Period: ${periodLabel}`, M, 34);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' })}`, M, 41);
    doc.text(`Data source: Company ETL records  ·  FYCt Target: ${rm(salesTarget)}  ·  FYC Target: ${rm(fycTarget)}`, M, 48);

    // Agent block (right side)
    if (myReport) {
      doc.setTextColor(...white);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(myReport.agent_name, PW - M, 19, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...muted);
      doc.text(myReport.agent_code, PW - M, 27, { align: 'right' });
    } else {
      doc.setTextColor(...white);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(currentUser?.name ?? '', PW - M, 19, { align: 'right' });
    }

    y = 62;

    // ── KPI Summary Cards ──
    const cardW = (CW - 9) / 4;
    const kpiCards: Array<{ label: string; value: string; sub: string; color: [number,number,number]; bg: [number,number,number] }> = [
      { label: 'FYCt YTD',  value: rm(ytdFyct),        sub: `Avg ${rm(avgFyct)} / mo`, color: blue600,   bg: blue50   },
      { label: 'FYC YTD',   value: rm(ytdFyc),          sub: `Avg ${rm(avgFyc)} / mo`,  color: green600,  bg: green50  },
      { label: 'ACE YTD',   value: rm(ytdAce),          sub: `Avg ${rm(avgAce)} / mo`,  color: teal600,   bg: teal50   },
      { label: 'NOC YTD',   value: String(ytdNoc),      sub: `${avgNoc.toFixed(1)} avg / mo`,  color: purple600, bg: purple50 },
    ];
    kpiCards.forEach((c, i) => {
      const cx = M + i * (cardW + 3);
      // Card background
      doc.setFillColor(...c.bg);
      doc.setDrawColor(...c.color);
      doc.roundedRect(cx, y, cardW, 24, 2, 2, 'FD');
      // Coloured top strip
      doc.setFillColor(...c.color);
      doc.roundedRect(cx, y, cardW, 4, 2, 2, 'F');
      doc.rect(cx, y + 2, cardW, 2, 'F'); // fill lower corners of strip
      // Label
      doc.setTextColor(...c.color);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(c.label, cx + cardW / 2, y + 10, { align: 'center' });
      // Value
      doc.setTextColor(...slate700);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(c.value, cx + cardW / 2, y + 17, { align: 'center' });
      // Sub-label
      doc.setTextColor(...slate500);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text(c.sub, cx + cardW / 2, y + 22, { align: 'center' });
    });
    y += 31;

    // ── Target Progress Bars ──
    // Section label
    doc.setFillColor(...slate50c);
    doc.setDrawColor(...slate200);
    doc.roundedRect(M, y, CW, 7, 1.5, 1.5, 'FD');
    doc.setTextColor(...slate700);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Sales Target Progress', M + 4, y + 5);
    y += 11;

    const drawProgressBar = (
      label: string, value: number, target: number,
      color: [number,number,number],
    ) => {
      const pct    = target > 0 ? Math.min(value / target, 1) : 0;
      const fillW  = pct * CW;
      const pctStr = `${(pct * 100).toFixed(1)}%`;
      const short  = Math.max(target - value, 0);
      // Label row
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...color);
      doc.text(label, M, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...slate500);
      doc.text(`${rm(value)}  of  ${rm(target)}`, PW - M - 18, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...color);
      doc.text(pctStr, PW - M, y, { align: 'right' });
      y += 4.5;
      // Track
      doc.setFillColor(...slate200);
      doc.roundedRect(M, y, CW, 5, 2, 2, 'F');
      // Fill
      if (fillW > 0.5) {
        doc.setFillColor(...color);
        doc.roundedRect(M, y, fillW, 5, 2, 2, 'F');
      }
      y += 7.5;
      // Shortage chip
      if (short > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(...red500);
        doc.text(`Shortage: ${rm(short)}`, PW - M, y - 1, { align: 'right' });
      }
      y += 2;
    };

    drawProgressBar('FYCt', ytdFyct, salesTarget, blue600);
    drawProgressBar('FYC',  ytdFyc,  fycTarget,   green600);
    y += 4;

    // ── Pipeline ──
    checkPage(55);
    doc.setFillColor(...slate50c);
    doc.setDrawColor(...slate200);
    doc.roundedRect(M, y, CW, 7, 1.5, 1.5, 'FD');
    doc.setTextColor(...slate700);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Pipeline', M + 4, y + 5);
    y += 11;

    autoTable(doc, {
      startY: y,
      head: [['Stage', 'MTD', 'YTD', 'Conv. Rate (YTD)']],
      body: [
        ['Prospects',      String(g), String(G), '—'],
        ['Appointments',   String(h), String(H), divOrDash(H, G)],
        ['Sales Meetings', String(i), String(I), divOrDash(I, H)],
        ['Sales (Closed)', String(j), String(J), divOrDash(J, I)],
      ],
      headStyles:           { fillColor: navy, textColor: white, fontStyle: 'bold', fontSize: 8.5, cellPadding: 3 },
      bodyStyles:           { fontSize: 8.5, cellPadding: 2.5 },
      alternateRowStyles:   { fillColor: slate50c },
      columnStyles:         { 3: { fontStyle: 'bold', textColor: [37, 99, 235] } },
      margin:               { left: M, right: M },
    });
    y = (doc as any).lastAutoTable.finalY + 6;

    // Conversion rate summary chips (3 in a row)
    const convData = [
      { label: 'Appt Rate',    value: divOrDash(H, G), color: [99,  102, 241] as [number,number,number], bg: [238, 242, 255] as [number,number,number] },
      { label: 'Show-up Rate', value: divOrDash(I, H), color: [14,  165, 233] as [number,number,number], bg: [240, 249, 255] as [number,number,number] },
      { label: 'Closing Rate', value: divOrDash(J, I), color: [16,  185, 129] as [number,number,number], bg: [240, 253, 250] as [number,number,number] },
    ];
    const chipW = (CW - 6) / 3;
    checkPage(18);
    convData.forEach((cr, i) => {
      const cx = M + i * (chipW + 3);
      doc.setFillColor(...cr.bg);
      doc.setDrawColor(...cr.color);
      doc.roundedRect(cx, y, chipW, 15, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(...cr.color);
      doc.text(cr.value, cx + chipW / 2, y + 9, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...slate500);
      doc.text(cr.label, cx + chipW / 2, y + 13.5, { align: 'center' });
    });
    y += 21;

    // ── ETL Summary table ──
    checkPage(40);
    doc.setFillColor(...slate50c);
    doc.setDrawColor(...slate200);
    doc.roundedRect(M, y, CW, 7, 1.5, 1.5, 'FD');
    doc.setTextColor(...slate700);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('ETL Summary', M + 4, y + 5);
    y += 11;

    autoTable(doc, {
      startY: y,
      head: [['Metric', 'MTD', 'YTD', 'Profile Target', '% of Target', 'Shortage']],
      body: [
        ['FYCt', rm(mtdFyct), rm(ytdFyct), rm(salesTarget), `${(salesTarget > 0 ? (ytdFyct / salesTarget) * 100 : 0).toFixed(1)}%`, rm(Math.max(salesTarget - ytdFyct, 0))],
        ['FYC',  rm(mtdFyc),  rm(ytdFyc),  rm(fycTarget),  `${(fycTarget  > 0 ? (ytdFyc  / fycTarget)  * 100 : 0).toFixed(1)}%`, rm(Math.max(fycTarget  - ytdFyc,  0))],
        ['ACE',  rm(mtdAce),  rm(ytdAce),  '—', '—', '—'],
        ['NOC',  String(mtdNoc), String(ytdNoc), '—', '—', '—'],
      ],
      headStyles:         { fillColor: navy, textColor: white, fontStyle: 'bold', fontSize: 8.5, cellPadding: 3 },
      bodyStyles:         { fontSize: 8.5, cellPadding: 2.5 },
      alternateRowStyles: { fillColor: slate50c },
      columnStyles: {
        4: { fontStyle: 'bold', textColor: blue600 },
        5: { textColor: red500 },
      },
      margin: { left: M, right: M },
    });
    y = (doc as any).lastAutoTable.finalY + 8;

    // ── Products ──
    if (productRows.length > 0) {
      checkPage(40);
      doc.setFillColor(...slate50c);
      doc.setDrawColor(...slate200);
      doc.roundedRect(M, y, CW, 7, 1.5, 1.5, 'FD');
      doc.setTextColor(...slate700);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('Product Summary', M + 4, y + 5);
      y += 11;

      autoTable(doc, {
        startY: y,
        head: [['Product', 'Cases', 'Total ACE']],
        body: [
          ...productRows.map(r => [r.name, String(r.count), rm(r.ace)]),
        ],
        foot: [['Total', String(totalProdCount), rm(totalProdACE)]],
        headStyles:   { fillColor: navy, textColor: white, fontStyle: 'bold', fontSize: 8.5, cellPadding: 3 },
        bodyStyles:   { fontSize: 8.5, cellPadding: 2.5 },
        footStyles:   { fillColor: slate200, fontStyle: 'bold', fontSize: 8.5, cellPadding: 2.5, textColor: slate700 },
        alternateRowStyles: { fillColor: slate50c },
        margin: { left: M, right: M },
      });
      y = (doc as any).lastAutoTable.finalY + 8;
    }

    // ════════════════════════════════════════════════════════════
    // PAGE 2 — MONTHLY BREAKDOWN
    // ════════════════════════════════════════════════════════════
    if (myReport) {
      doc.addPage();

      // Thin header bar on continuation pages
      doc.setFillColor(...navy);
      doc.rect(0, 0, PW, 14, 'F');
      doc.setFillColor(...blue600);
      doc.rect(0, 0, PW, 2.5, 'F');
      doc.setTextColor(...white);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('VistaQ  ·  Monthly Breakdown', M, 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...muted);
      doc.text(periodLabel, PW - M, 10, { align: 'right' });
      y = 22;

      autoTable(doc, {
        startY: y,
        head: [['Month', 'FYCt', 'FYC', 'ACE', 'NOC']],
        body: MONTH_LABELS.map((month, idx) => [
          month,
          rm(myReport!.month_fyct?.[idx] ?? 0),
          rm(myReport!.month_fyc?.[idx]  ?? 0),
          rm(myReport!.month_ace?.[idx]  ?? 0),
          String(myReport!.month_noc?.[idx] ?? 0),
        ]),
        foot: [
          ['YTD Total',    rm(ytdFyct), rm(ytdFyc), rm(ytdAce), String(ytdNoc)],
          ['Monthly Avg',  rm(avgFyct), rm(avgFyc), rm(avgAce), avgNoc.toFixed(1)],
        ],
        headStyles:   { fillColor: navy, textColor: white, fontStyle: 'bold', fontSize: 9, cellPadding: 3.5 },
        bodyStyles:   { fontSize: 9, cellPadding: 3 },
        footStyles:   { fillColor: slate200, fontStyle: 'bold', fontSize: 9, cellPadding: 3, textColor: slate700 },
        alternateRowStyles: { fillColor: slate50c },
        columnStyles: {
          1: { textColor: blue600 },
          2: { textColor: green600 },
          3: { textColor: teal600 },
          4: { textColor: purple600 },
        },
        margin: { left: M, right: M },
      });
    }

    // ════════════════════════════════════════════════════════════
    // FOOTER — all pages
    // ════════════════════════════════════════════════════════════
    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let p = 1; p <= pageCount; p++) {
      doc.setPage(p);
      doc.setFillColor(...navy);
      doc.rect(0, PH - 10, PW, 10, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...muted);
      doc.text('VistaQ  ·  Sales Performance Report  ·  Confidential', M, PH - 3.5);
      doc.text(`Page ${p} of ${pageCount}`, PW - M, PH - 3.5, { align: 'right' });
    }

    doc.save(`VistaQ_SalesReport_${MONTH_LABELS[n - 1]}_${selectedYear}.pdf`);
  };

  // ─── what the screen shows ────────────────────────────────────────────────
  const month = MONTH_LABELS[n - 1];
  const yearToDate = n === 1 ? `Jan ${selectedYear}` : periodLabel;
  const shownPeriod = isYtd ? yearToDate : `${month} ${selectedYear}`;
  const pendingLabel = pendingMonths.length === 0 ? '' : pendingMonths.length === 1
    ? MONTH_LABELS[pendingMonths[0]]
    : `${MONTH_LABELS[pendingMonths[0]]}–${MONTH_LABELS[pendingMonths[pendingMonths.length - 1]]}`;

  const noSalesShort = salesFailed ? 'Sales figures are not available right now.' : `No sales data for ${selectedYear} yet.`;
  const noSalesText = salesFailed ? noSalesShort : `${noSalesShort} ${viewedAgentId ? 'Figures show here once a sales report has been uploaded.' : 'Contact your admin to upload the monthly sales report.'}`;
  const noFiguresYet = isYtd ? pendingMonths.length === n : pendingMonths.includes(n - 1);
  const figure = (value: string, hint: string) => {
    if (!hasSales) return { value: null, hint: salesFailed ? "Didn't load" : `No report for ${selectedYear}` };
    if (noFiguresYet) return { value: null, hint: `No ${month} figures yet` };
    return { value, hint };
  };
  const monthShare = (value: number, target: number) => (target > 0 ? `${((value / (target / 12)) * 100).toFixed(1)}% of the monthly target` : 'No target set');

  const steps = [
    { label: 'Prospects',      value: isYtd ? G : g },
    { label: 'Appointments',   value: isYtd ? H : h, rate: 'Appointment rate', share: isYtd ? divOrDash(H, G) : divOrDash(h, g) },
    { label: 'Sales meetings', value: isYtd ? I : i, rate: 'Show-up rate',     share: isYtd ? divOrDash(I, H) : divOrDash(i, h) },
    { label: 'Closed sales',   value: isYtd ? J : j, rate: 'Closing rate',     share: isYtd ? divOrDash(J, I) : divOrDash(j, i) },
  ];
  const maxStep = Math.max(...steps.map(s => s.value), 1);
  const noProspects = <p className="py-6 text-sm text-muted-foreground">Prospect figures are not available right now.</p>;

  const agentName = viewedReport?.agent_name;

  // ─── render ───────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={viewedAgentId ? agentName ?? 'Agent sales report' : 'Sales Report'}
        description={viewedAgentId
          ? `${agentName ? `${viewedReport?.agent_code ? `${viewedReport.agent_code}, sales report. ` : 'Sales report. '}` : ''}Company records against this agent's own targets.`
          : 'Company sales records against the targets in your profile.'}
        back={viewedAgentId ? { label: 'Group Sales Report', to: '/group-sales-report' } : undefined}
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
                <Button variant="outline" className="bg-card" disabled={salesLoading || salesFailed}><Download aria-hidden /> Download <ChevronDown aria-hidden /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem disabled={prospectsMissing} onSelect={() => downloadPDF()}>PDF report</DropdownMenuItem>
                <DropdownMenuItem disabled={!hasSales} onSelect={() => downloadExcel()}>Excel report</DropdownMenuItem>
                <DropdownMenuItem disabled={!hasSales} onSelect={() => downloadCSV()}>CSV report</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <SectionNav />

      {(salesFailed || prospectsError) && (
        <LoadError
          title={salesFailed && prospectsError ? "Sales and prospect figures didn't load" : salesFailed ? "Sales figures didn't load" : "Prospect figures didn't load"}
          onRetry={() => { if (salesFailed) loadSales(); if (prospectsError) refetchProspects(); }}
        />
      )}

      {/* ── Target: always the whole year up to the chosen month ── */}
      <section id="milestone" tabIndex={-1} aria-label="Target" className={SECTION_CLASS}>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>{viewedAgentId ? `${selectedYear} target` : `Your ${selectedYear} target`}</CardTitle>
            <CardDescription>
              {yearToDate}{hasSales && pendingLabel && `, no ${pendingLabel} figures yet`}{monthsLeft > 0 && `, ${monthsLeft} month${monthsLeft !== 1 ? 's' : ''} to year end`}
            </CardDescription>
            {!viewedAgentId && (
              <CardAction>
                <Button asChild variant="link" size="sm" className="-my-1.5 -mr-3"><Link to="/profile">{usesDefaultTarget ? 'Set my target' : 'Update my target'}</Link></Button>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            {salesLoading ? (
              <div className="grid gap-6 md:grid-cols-2 md:gap-10"><Skeleton className="h-19 w-full" /><Skeleton className="h-19 w-full" /></div>
            ) : !hasSales ? (
              <p className="py-2 text-sm text-muted-foreground">{noSalesText}</p>
            ) : (
              <>
                <div className="grid gap-6 md:grid-cols-2 md:gap-10">
                  <TargetProgress label="FYCt" value={ytdFyct} target={salesTarget} />
                  <TargetProgress label="FYC" value={ytdFyc} target={fycTarget} />
                </div>
                {usesDefaultTarget && (
                  <p className="mt-4 text-sm text-muted-foreground">
                    {viewedAgentId ? 'This agent has no' : "You haven't set an"} {hasFycTarget ? 'FYCt target' : 'annual target'} yet, so {hasFycTarget ? 'FYCt' : 'this'} uses the {formatRM(DEFAULT_TARGET)} default.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {/* ── Figures: this switch also drives the pipeline below ── */}
      <section id="figures" tabIndex={-1} aria-labelledby="figures-title" className={SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h2 id="figures-title" className="text-base font-semibold">Figures</h2>
          <Segmented<'ytd' | 'mtd'>
            label="Period"
            value={period}
            onChange={setPeriod}
            options={[{ value: 'ytd', label: 'Year to date' }, { value: 'mtd', label: `${month} only` }]}
          />
        </div>
        <StatStrip
          loading={salesLoading}
          stats={[
            { label: 'FYCt', ...figure(formatRM(isYtd ? ytdFyct : mtdFyct), isYtd ? `${formatRM(avgFyct)} monthly average` : monthShare(mtdFyct, salesTarget)) },
            { label: 'FYC', ...figure(formatRM(isYtd ? ytdFyc : mtdFyc), isYtd ? `${formatRM(avgFyc)} monthly average` : monthShare(mtdFyc, fycTarget)) },
            { label: 'ACE', ...figure(formatRM(isYtd ? ytdAce : mtdAce), isYtd ? `${formatRM(avgAce)} monthly average` : 'Annualised contribution') },
            { label: 'NOC', ...figure(formatNumber(isYtd ? ytdNoc : mtdNoc), isYtd ? `${avgNoc.toFixed(1)} monthly average` : 'Number of cases') },
          ]}
        />
      </section>

      {/* ── Pipeline and how long open work has waited ── */}
      <section id="pipeline" tabIndex={-1} aria-label="Pipeline" className={cn(SECTION_CLASS, 'grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]')}>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Pipeline</CardTitle>
            <CardDescription>{shownPeriod}, with the share that moved on at each step</CardDescription>
          </CardHeader>
          <CardContent>
            {prospectsLoading ? <Skeleton className="h-44 w-full" /> : prospectsError ? noProspects : (
              <ol className="flex flex-col gap-4">
                {steps.map(s => (
                  <li key={s.label} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-sm">
                    <span>{s.label}</span>
                    <span className="text-right tabular-nums">
                      {s.rate && <span className="mr-3 text-muted-foreground">{s.rate} {s.share}</span>}
                      <span className="font-semibold">{formatNumber(s.value)}</span>
                    </span>
                    <Bar share={s.value / maxStep} className="col-span-2 h-2" />
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Prospect and meeting aging</CardTitle>
            <CardDescription>Still open today, by days since they were added or the appointment was completed</CardDescription>
          </CardHeader>
          <CardContent>
            {prospectsLoading ? <Skeleton className="h-52 w-full" /> : prospectsError ? noProspects : (
              <div className="grid gap-8 md:grid-cols-2 md:gap-10">
                <AgingList title="Open prospects" days={openProspects.map(p => daysSince(p.prospect_entered_at))} />
                <AgingList title="Open sales meetings" days={openMeetings.map(p => daysSince(p.appointment_completed_at))} />
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section id="products" tabIndex={-1} aria-label="Products" className={SECTION_CLASS}>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Products</CardTitle>
            <CardDescription>All successful sales so far, whatever the period above</CardDescription>
          </CardHeader>
          <CardContent>
            {prospectsLoading ? <Skeleton className="h-24 w-full" /> : prospectsError ? noProspects : productRows.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">No successful sales recorded yet.</p>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="pl-0">Product</TableHead>
                        <TableHead className="w-2/5">Share of ACE</TableHead>
                        <TableHead className="w-24 text-right">Cases</TableHead>
                        <TableHead className="w-36 pr-0 text-right">Total ACE</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {productRows.map(r => (
                        <TableRow key={r.name} className="hover:bg-transparent">
                          <TableCell className="pl-0 font-medium whitespace-normal">{r.name}</TableCell>
                          <TableCell>
                            <span className="flex items-center gap-3 tabular-nums">
                              <Bar share={totalProdACE > 0 ? r.ace / totalProdACE : 0} className="flex-1" />
                              <span className="w-12 text-right">{totalProdACE > 0 ? `${Math.round((r.ace / totalProdACE) * 100)}%` : '–'}</span>
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{formatNumber(r.count)}</TableCell>
                          <TableCell className="pr-0 text-right tabular-nums">{formatRM(r.ace)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter className="bg-transparent">
                      <TableRow className="hover:bg-transparent">
                        <TableCell className="pl-0" colSpan={2}>Total</TableCell>
                        <TableCell className="text-right tabular-nums">{formatNumber(totalProdCount)}</TableCell>
                        <TableCell className="pr-0 text-right tabular-nums">{formatRM(totalProdACE)}</TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
                <ul className="flex flex-col gap-4 md:hidden">
                  {productRows.map(r => (
                    <li key={r.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 text-sm tabular-nums">
                      <span className="font-medium">{r.name}</span>
                      <span className="text-right font-semibold">{formatRM(r.ace)}</span>
                      <Bar share={totalProdACE > 0 ? r.ace / totalProdACE : 0} className="col-span-2" />
                      <span className="col-span-2 text-muted-foreground">{formatNumber(r.count)} {r.count === 1 ? 'case' : 'cases'}{totalProdACE > 0 && `, ${Math.round((r.ace / totalProdACE) * 100)}% of ACE`}</span>
                    </li>
                  ))}
                  <li className="flex justify-between gap-4 border-t pt-3 text-sm font-medium tabular-nums">
                    <span>Total, {formatNumber(totalProdCount)} {totalProdCount === 1 ? 'case' : 'cases'}</span>
                    <span>{formatRM(totalProdACE)}</span>
                  </li>
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </section>

      <section id="trends" tabIndex={-1} aria-label="Trends" className={SECTION_CLASS}>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Monthly trends</CardTitle>
            <CardDescription>
              {yearToDate}{hasSales && pendingLabel && `. No company figures for ${pendingLabel} yet, so the sales lines stop before it.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-8 lg:grid-cols-2">
              <TrendChart
                title="Sales in RM" period={yearToDate} data={trendData} series={SALES_SERIES} shown={trendLines} onToggle={toggleTrendLine}
                format={formatRM} emptyText={noSalesShort} loading={salesLoading}
              />
              <TrendChart
                title="Prospects and cases" period={yearToDate} data={trendData} series={COUNT_SERIES} shown={trendLines} onToggle={toggleTrendLine}
                format={formatNumber} emptyText={prospectsError ? 'Prospect figures are not available right now.' : 'No figures for this period yet.'} loading={salesLoading || prospectsLoading}
              />
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
};

export default SalesReportPage;
