import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import td from '../fixtures/testData.json';
import Coaching from '../../pages/Coaching';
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

describe('Coaching', () => {
  it('renders without crashing for admin', async () => {
    loginAs('admin');
    const { container } = renderWithProviders(<Coaching />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('renders without crashing for trainer', async () => {
    loginAs('mdrt_stars_trainer');
    const { container } = renderWithProviders(<Coaching />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('renders without crashing for agent', async () => {
    loginAs('mdrt_stars_agent');
    const { container } = renderWithProviders(<Coaching />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('trainer can see the Create Session button', async () => {
    loginAs('mdrt_stars_trainer');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create Session')).toBeTruthy();
    });
  });

  it('admin can see the Create Session button', async () => {
    loginAs('admin');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create Session')).toBeTruthy();
    });
  });

  it('agent does NOT see the Create Session button', async () => {
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Coaching />);

    // Wait for page to render the heading
    await waitFor(() => {
      expect(screen.getAllByText(/Coaching/i).length).toBeGreaterThan(0);
    });

    // Agent role is not management, so no create button
    expect(screen.queryByText('Create Session')).toBeNull();
  });

  it('agent sees the empty state', async () => {
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('No Sessions Found')).toBeTruthy();
    });
  });

  it('group leader can see the Create Session button', async () => {
    loginAs('mdrt_stars_leader');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create Session')).toBeTruthy();
    });
  });
});

describe('Coaching — attendance', () => {
  const HOUR = 60 * 60 * 1000;
  const at = (offset: number) => new Date(Date.now() + offset).toISOString();

  /** A session as the list returns it: counts and my_attendance, no attendance records. */
  const makeSession = (overrides: Record<string, unknown>) => ({
    id: 's1', title: 'Objection Handling', coaching_type: 'group_coaching', training_mode: 'online',
    start_date: at(-HOUR), end_date: at(HOUR), status: 'scheduled',
    created_by: td.users.mdrt_stars_trainer.id, created_by_name: 'Trainer',
    created_at: at(-HOUR), updated_at: at(-HOUR), targetGroupIds: [], targetAgentIds: [],
    attendance_total: 2, attendance_joined: 1, my_attendance: null,
    ...overrides,
  });
  const listReturns = (...sessions: object[]) =>
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({ success: true, data: sessions })));

  it('shows an agent who joined as Joined, and one who has not a Join button', async () => {
    loginAs('mdrt_stars_agent');
    listReturns(
      makeSession({ id: 's1', my_attendance: 'joined' }),
      makeSession({ id: 's2', title: 'Second', my_attendance: 'pending' }),
    );
    renderWithProviders(<Coaching />);

    expect(await screen.findByText(/Joined · \+10 pts/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /join session/i })).toHaveLength(1);
  });

  it('loads the attendance records when a trainer opens the attendance list', async () => {
    loginAs('mdrt_stars_trainer');
    listReturns(makeSession({}));
    server.use(
      http.get('/api/coaching-sessions/s1', () => HttpResponse.json({
        success: true,
        data: { ...makeSession({}), attendance: [
          { id: 'a1', agent_id: 'u1', agent_name: 'Aina Joined', group_name: 'MDRT Stars', status: 'joined', joined_at: at(-HOUR) },
          { id: 'a2', agent_id: 'u2', agent_name: 'Ben Pending', group_name: null, status: 'pending', joined_at: null },
        ] },
      })),
    );
    renderWithProviders(<Coaching />);
    await userEvent.click(await screen.findByRole('button', { name: /^attendance$/i }));

    expect(await screen.findByText('Aina Joined')).toBeInTheDocument();
    expect(screen.getByText('Ben Pending')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 attended')).toBeInTheDocument();
  });

  it('offers a retry when the attendance records fail to load', async () => {
    loginAs('mdrt_stars_trainer');
    listReturns(makeSession({}));
    server.use(http.get('/api/coaching-sessions/s1', () => HttpResponse.json({ message: 'x' }, { status: 500 })));
    renderWithProviders(<Coaching />);
    await userEvent.click(await screen.findByRole('button', { name: /^attendance$/i }));

    expect(await screen.findByText(/could not load the attendance list/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('marks non-attendees only for sessions the user manages', async () => {
    const marked: string[] = [];
    const ended = { start_date: at(-10 * HOUR), end_date: at(-9 * HOUR) };
    loginAs('mdrt_stars_trainer');
    listReturns(
      makeSession({ ...ended, id: 'mine' }),
      makeSession({ ...ended, id: 'someone-elses', title: 'Not Mine', created_by: 'other-trainer' }),
      makeSession({ ...ended, id: 'all-joined', title: 'Full House', attendance_joined: 2 }),
    );
    server.use(
      http.post('/api/coaching-sessions/:id/mark-non-attendees', ({ params }) => {
        marked.push(params.id as string);
        return HttpResponse.json({ success: true });
      }),
    );
    renderWithProviders(<Coaching />);

    await screen.findByText('Not Mine');
    await waitFor(() => expect(marked).toEqual(['mine']));
  });
});
