import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('@lottiefiles/react-lottie-player', () => ({
  Player: () => null,
}));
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

  /** Opens the history of one category card: 0 = prospects, 1 = sales, 2 = coaching. */
  async function openHistory(card: number) {
    loginAs('mdrt_stars_agent');
    server.use(
      http.get(`${BASE}/agent-points`, () => HttpResponse.json(agentPointsFixture))
    );
    renderWithProviders(<PointsHistory />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'See History' }))[card]);
  }

  it('shows positive-points rows with a "+" prefix in a green badge', async () => {
    await openHistory(0);

    expect(await screen.findByText('Alice Tan')).toBeInTheDocument();
    expect(screen.getByText('+3 pts').className).toMatch(/green/);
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
});
