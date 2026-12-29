import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import PointsHistory from '../../pages/PointsHistory';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>{ui}</DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const BASE = '/api';

const agentPointsFixture = {
  success: true,
  data: {
    total: 10,
    categories: { prospect: 0, sales: 0, coaching: 10 },
    breakdown: [
      {
        id: 'entry-001',
        date: '2026-04-01T10:00:00.000Z',
        category: 'prospect',
        action: 'Prospect Added',
        subject: 'Alice Tan',
        points: 3,
      },
      {
        id: 'entry-002',
        date: '2026-04-10T12:00:00.000Z',
        category: 'prospect',
        action: 'Prospect Deleted',
        subject: null,
        points: -3,
      },
      {
        id: 'entry-003',
        date: '2026-04-12T12:00:00.000Z',
        category: 'coaching',
        action: 'Group Coaching Attended',
        subject: null,
        points: 10,
      },
    ],
    pagination: { page: 1, limit: 100, total_count: 3, total_pages: 1 },
  },
};

describe('PointsHistory', () => {
  it('renders without crashing for an agent', async () => {
    loginAs('mdrt_stars_agent');
    server.use(
      http.get(`${BASE}/agent-points`, () => HttpResponse.json(agentPointsFixture))
    );

    const { container } = renderWithProviders(<PointsHistory />);
    await waitFor(() => expect(container.firstChild).not.toBeNull());
  });

  it('shows the level for the total, and how far the next one is', async () => {
    loginAs('mdrt_stars_agent');
    server.use(
      http.get(`${BASE}/agent-points`, () => HttpResponse.json({ ...agentPointsFixture, data: { ...agentPointsFixture.data, total: 2600 } }))
    );
    renderWithProviders(<PointsHistory />);

    expect(await screen.findByText('Level 3, Bronze')).toBeInTheDocument();
    expect(screen.getByText('2,400').parentElement).toHaveTextContent('2,400 points to Silver');
    expect(screen.getByRole('progressbar', { name: '4% of the way to level 4, Silver' })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Bronze');
  });

  /** Opens the history of one category: 0 = prospects, 1 = sales, 2 = coaching. */
  async function openHistory(card: number) {
    loginAs('mdrt_stars_agent');
    server.use(
      http.get(`${BASE}/agent-points`, () => HttpResponse.json(agentPointsFixture))
    );
    renderWithProviders(<PointsHistory />);
    await userEvent.click((await screen.findAllByRole('button', { name: /^See history/ }))[card]);
  }

  it('shows positive-points rows with a "+" prefix in the success colour', async () => {
    await openHistory(0);

    expect(await screen.findByText('Alice Tan')).toBeInTheDocument();
    expect(screen.getByText('+3 pts').className).toMatch(/text-success/);
  });

  it('leaves deleted prospects out of the prospect history', async () => {
    await openHistory(0);

    expect(await screen.findByText('Alice Tan')).toBeInTheDocument();
    expect(screen.queryByText('Prospect Deleted')).not.toBeInTheDocument();
    expect(screen.queryByText('-3 pts')).not.toBeInTheDocument();
  });

  it('keeps coaching entries that have no subject, showing the activity instead', async () => {
    await openHistory(2);

    expect(await screen.findByText('Group Coaching Attended')).toBeInTheDocument();
    expect(screen.getByText('+10 pts')).toBeInTheDocument();
  });

  it('does not present a count of the latest entries as the total when there are more', async () => {
    loginAs('mdrt_stars_agent');
    const { data } = agentPointsFixture;
    server.use(http.get(`${BASE}/agent-points`, () => HttpResponse.json({
      success: true,
      data: { ...data, pagination: { page: 1, limit: 100, total_count: 250, total_pages: 3 } },
    })));

    renderWithProviders(<PointsHistory />);
    await userEvent.click((await screen.findAllByRole('button', { name: /^See history/i }))[0]);

    expect(screen.queryByText(/activit(y|ies) recorded/)).not.toBeInTheDocument();
    expect(screen.getByText(/from your latest 3 across all categories/)).toBeInTheDocument();
  });

  it('returns focus to the button that opened the history', async () => {
    await openHistory(1);
    expect(screen.getByRole('dialog', { name: 'Sales completion history' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.getByRole('button', { name: 'See history for sales completion' })).toHaveFocus());
  });
});
