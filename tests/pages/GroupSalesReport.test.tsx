import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import GroupSalesReport from '../../pages/GroupSalesReport';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';

function renderGroupSalesReport() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <GroupSalesReport />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const year = new Date().getFullYear();
const january = (value: number) => [value, ...Array(11).fill(0)];
const report = (id: string, agent_name: string, fyct: number) => ({
  id: `r-${id}`, agent_id: id, agent_code: `T1000${id}`, agent_name, year, imported_at: `${year}-02-03T08:00:00.000Z`,
  ace_ytd: fyct * 2, noc_ytd: 1, fyct_ytd: fyct, fyct_pct: 0, mdrt_shortage_fyct: 0, fyc_ytd: fyct / 2, fyc_pct: 0, mdrt_shortage_fyc: 0,
  month_ace: january(fyct * 2), month_noc: january(1), month_fyct: january(fyct), month_fyc: january(fyct / 2), fyct_target: 240000, fyc_target: 120000,
});

describe('GroupSalesReport', () => {
  it('keeps an agent\'s rank in the group when they are found by search', async () => {
    server.use(http.get('*/api/sales-reports', () => HttpResponse.json({ success: true, data: [report('1', 'LOWER SELLER', 1000), report('2', 'TOP SELLER', 9000)] })));
    loginAs('admin');
    renderGroupSalesReport();

    await userEvent.type(await screen.findByLabelText('Search agents by name or ID'), 'lower');

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getAllByRole('cell')[0]).toHaveTextContent('2');
  });

  it('says a failed request failed, instead of showing no data', async () => {
    server.use(http.get('*/api/sales-reports', () => new HttpResponse(null, { status: 500 })));
    loginAs('admin');
    renderGroupSalesReport();

    expect(await screen.findByText("Group sales didn't load")).toBeInTheDocument();
    expect(screen.queryByText(/No sales data/)).toBeNull();
  });
});
