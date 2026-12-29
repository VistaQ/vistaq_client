import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import Dashboard from '../../pages/Dashboard';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';

function renderDashboard() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <Dashboard />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const PERSONAL = /^Your \d{4} target$/;
const MANAGEMENT = 'Groups by ACE';
const view = (name: string | RegExp) => screen.findByRole('heading', { name });

describe('Dashboard — correct view per role', () => {
  it.each(['mdrt_stars_agent', 'mdrt_stars_leader'] as const)('%s sees their own target, not the group ranking', async user => {
    loginAs(user);
    renderDashboard();

    expect(await view(PERSONAL)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: MANAGEMENT })).toBeNull();
  });

  it.each(['mdrt_stars_trainer', 'masterTrainer1', 'admin'] as const)('%s sees the group ranking, not a personal target', async user => {
    loginAs(user);
    renderDashboard();

    expect(await view(MANAGEMENT)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: PERSONAL })).toBeNull();
  });
});

describe('Dashboard — figures that fail to load', () => {
  it('says so and shows a dash instead of zero', async () => {
    server.use(
      http.get('*/api/dashboard/stats', () => new HttpResponse(null, { status: 500 })),
      http.get('*/api/sales-reports', () => new HttpResponse(null, { status: 500 })),
    );
    loginAs('admin');
    renderDashboard();

    expect(await screen.findByText("Some figures didn't load")).toBeInTheDocument();
    const ace = screen.getByText('ACE').parentElement;
    expect(ace).toHaveTextContent(/not available/);
    expect(ace).not.toHaveTextContent('RM 0');
  });
});

describe('Dashboard — ACE by month', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-04-10T04:00:00Z') }); });
  afterEach(() => { vi.useRealTimers(); });

  const months = (...values: number[]) => [...values, ...Array(12 - values.length).fill(0)];
  const report = (id: string, year: number) => ({
    id, agent_id: id, agent_code: id, agent_name: id, year, imported_at: `${year}-04-02T08:00:00.000Z`, ace_ytd: 9000, noc_ytd: 3, fyct_ytd: 0, fyc_ytd: 0,
    month_ace: months(2000, 3000, 4000), month_noc: months(1, 1, 1), month_fyct: months(), month_fyc: months(),
  });
  const card = async () => (await screen.findByRole('heading', { name: 'ACE by month' })).closest<HTMLElement>('[data-slot=card]')!;
  const chart = { name: 'Line chart of ACE by month, Jan–Apr 2026' };

  it("plots an agent's own report and names the month without figures", async () => {
    server.use(http.get('*/api/sales-reports/me', () => HttpResponse.json({ success: true, data: report('a1', 2026) })));
    loginAs('mdrt_stars_agent');
    renderDashboard();

    expect(await screen.findByRole('group', chart)).toBeInTheDocument();
    expect(await card()).toHaveTextContent('From your sales report, Jan–Apr 2026. No figures for Apr yet.');
  });

  it('plots the reports of everyone an admin looks after', async () => {
    server.use(http.get('*/api/sales-reports', () => HttpResponse.json({ success: true, data: [report('a1', 2026), report('a2', 2026)] })));
    loginAs('admin');
    renderDashboard();

    expect(await screen.findByRole('group', chart)).toBeInTheDocument();
    expect(await card()).toHaveTextContent('From sales reports, Jan–Apr 2026. No figures for Apr yet.');
  });

  it("does not plot another year's report as this year's", async () => {
    server.use(http.get('*/api/sales-reports', () => HttpResponse.json({ success: true, data: [report('a1', 2025)] })));
    loginAs('admin');
    renderDashboard();

    expect(await screen.findByText('No sales data for 2026 yet.')).toBeInTheDocument();
    expect(screen.queryByRole('group', chart)).toBeNull();
  });

  it('says the figures are missing when the reports fail to load', async () => {
    server.use(http.get('*/api/sales-reports', () => new HttpResponse(null, { status: 500 })));
    loginAs('admin');
    renderDashboard();

    expect(await screen.findByText('Sales figures are not available right now.')).toBeInTheDocument();
  });
});
