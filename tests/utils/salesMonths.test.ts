import { describe, it, expect } from 'vitest';
import type { SalesReport } from '../../types';
import { findPendingMonths, monthlyTotals, pendingMonthsLabel, yearToDateLabel } from '../../utils/salesMonths';

const months = (values: number[]) => [...values, ...Array(12 - values.length).fill(0)];
const report = (ace: number[], importedAt: string) => ({
  year: 2026, imported_at: importedAt,
  month_ace: months(ace), month_noc: months(ace.map(v => (v ? 1 : 0))), month_fyct: months(ace), month_fyc: months(ace),
}) as unknown as SalesReport;

describe('months without figures', () => {
  it('leaves out months still running at the last upload, but keeps an earlier month without sales as 0', () => {
    const reports = [report([100, 0, 300], '2026-04-02 08:00:00+00:00')];

    const pending = findPendingMonths(reports, 2026, 5);

    expect(pending).toEqual([3, 4]);
    expect(monthlyTotals(reports, 'month_ace', 5, pending)).toEqual([100, 0, 300, null, null]);
    expect(pendingMonthsLabel(pending)).toBe('Apr–May');
  });

  it('keeps a month as soon as one agent has a figure for it, and adds the agents up', () => {
    const reports = [report([100, 200, 300, 50], '2026-04-20 08:00:00+00:00'), report([10, 20, 30], '2026-04-02 08:00:00+00:00')];

    const pending = findPendingMonths(reports, 2026, 4);

    expect(pending).toEqual([]);
    expect(monthlyTotals(reports, 'month_ace', 4, pending)).toEqual([110, 220, 330, 50]);
  });

  it('names a single month on its own', () => {
    expect(pendingMonthsLabel([11])).toBe('Dec');
    expect(pendingMonthsLabel([])).toBe('');
    expect(yearToDateLabel(2026, 1)).toBe('Jan 2026');
    expect(yearToDateLabel(2026, 12)).toBe('Jan–Dec 2026');
  });
});
