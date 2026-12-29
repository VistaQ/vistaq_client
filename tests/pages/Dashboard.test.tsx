import { describe, it, expect } from 'vitest';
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
