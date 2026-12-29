import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import SalesReport from '../../pages/SalesReport';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';

function renderSalesReport() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <SalesReport />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const year = new Date().getFullYear();
const january = (value: number) => [value, ...Array(11).fill(0)];
const report = {
  id: 'r1', agent_id: 'a1', agent_code: 'T10001A', agent_name: 'TEST AGENT', year, imported_at: `${year}-02-03T08:00:00.000Z`,
  ace_ytd: 5000, noc_ytd: 1, fyct_ytd: 2000, fyct_pct: 0.0083, mdrt_shortage_fyct: 238000, fyc_ytd: 1000, fyc_pct: 0.0083, mdrt_shortage_fyc: 119000,
  month_ace: january(5000), month_noc: january(1), month_fyct: january(2000), month_fyc: january(1000), fyct_target: 240000, fyc_target: 120000,
};

/** The value and hint under a label in the strip of figures. */
const figure = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement;

describe('SalesReport', () => {
  it('measures a month of FYC against the FYC target, not the FYCt target', async () => {
    const user = loginAs('mdrt_stars_agent');
    Object.assign(user, { fyct_target: 240000, fyc_target: 120000 });
    localStorage.setItem('authUser', JSON.stringify(user));
    server.use(http.get('*/api/sales-reports/me', () => HttpResponse.json({ success: true, data: report })));
    renderSalesReport();
    await screen.findByRole('progressbar', { name: /^FYC:/ });

    await userEvent.selectOptions(screen.getByLabelText('Month'), 'Jan');
    await userEvent.click(screen.getByRole('radio', { name: 'Jan only' }));

    expect(figure('FYCt')).toHaveTextContent('10.0% of the monthly target');
    expect(figure('FYC')).toHaveTextContent('10.0% of the monthly target');
  });

  it('says a failed request failed, instead of showing no data or zero', async () => {
    server.use(http.get('*/api/sales-reports/me', () => new HttpResponse(null, { status: 500 })));
    loginAs('mdrt_stars_agent');
    renderSalesReport();

    expect(await screen.findByText("Sales figures didn't load")).toBeInTheDocument();
    expect(figure('FYCt')).toHaveTextContent(/not available/);
    expect(screen.queryByText(/No sales data/)).toBeNull();
  });
});
