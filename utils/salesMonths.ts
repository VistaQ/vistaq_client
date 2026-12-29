import { MONTH_LABELS, SalesReport } from '../types';

type MonthKey = 'month_fyct' | 'month_fyc' | 'month_ace' | 'month_noc';
const MONTH_KEYS: MonthKey[] = ['month_fyct', 'month_fyc', 'month_ace', 'month_noc'];

/**
 * The months (0 = Jan) up to `upTo` (1 = Jan) that nobody has uploaded yet.
 * The API sends 0 both for "no sales" and for a month nobody has uploaded. A month is only taken as
 * not uploaded when nobody has a figure and it was still running when the reports were last written.
 */
export function findPendingMonths(reports: SalesReport[], year: number, upTo: number): number[] {
  const importedMonth = reports.reduce((latest, r) => (r.imported_at > latest ? r.imported_at : latest), '').slice(0, 7);
  if (!importedMonth) return [];
  return MONTH_LABELS.slice(0, upTo).flatMap((_, idx) => {
    const noFigures = reports.every(r => MONTH_KEYS.every(key => !r[key]?.[idx]));
    return noFigures && `${year}-${String(idx + 1).padStart(2, '0')}` >= importedMonth ? [idx] : [];
  });
}

/** "Dec", "Nov–Dec", or nothing when no month is pending. */
export function pendingMonthsLabel(pending: number[]): string {
  if (pending.length === 0) return '';
  const first = MONTH_LABELS[pending[0]];
  return pending.length === 1 ? first : `${first}–${MONTH_LABELS[pending[pending.length - 1]]}`;
}

/** "Jan 2026" or "Jan–Dec 2026". */
export function yearToDateLabel(year: number, upTo: number): string {
  return upTo === 1 ? `Jan ${year}` : `Jan–${MONTH_LABELS[upTo - 1]} ${year}`;
}

/** One figure added up over all reports, by month. A pending month is `null`, not 0. */
export function monthlyTotals(reports: SalesReport[], key: MonthKey, upTo: number, pending: number[]): (number | null)[] {
  return MONTH_LABELS.slice(0, upTo).map((_, idx) =>
    pending.includes(idx) ? null : reports.reduce((sum, r) => sum + (r[key]?.[idx] ?? 0), 0));
}
