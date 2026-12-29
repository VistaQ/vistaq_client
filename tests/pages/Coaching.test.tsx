import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import td from '../fixtures/testData.json';
import Coaching from '../../pages/Coaching';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import { Toaster } from '../../components/ui/sonner';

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

  it('trainer can see the Create session button', async () => {
    loginAs('mdrt_stars_trainer');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create session')).toBeTruthy();
    });
  });

  it('admin can see the Create session button', async () => {
    loginAs('admin');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create session')).toBeTruthy();
    });
  });

  it('agent does NOT see the Create session button', async () => {
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Coaching />);

    // Wait for page to render the heading
    await waitFor(() => {
      expect(screen.getAllByText(/Coaching/i).length).toBeGreaterThan(0);
    });

    // Agent role is not management, so no create button
    expect(screen.queryByText('Create session')).toBeNull();
  });

  it('agent sees the empty state', async () => {
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('No sessions found')).toBeTruthy();
    });
  });

  it('group leader can see the Create session button', async () => {
    loginAs('mdrt_stars_leader');
    renderWithProviders(<Coaching />);

    await waitFor(() => {
      expect(screen.getByText('Create session')).toBeTruthy();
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

  it('reloads the list once after marking several sessions, even when one of them fails', async () => {
    const calls: string[] = [];
    const ended = { start_date: at(-10 * HOUR), end_date: at(-9 * HOUR) };
    const marks = () => calls.filter(c => c !== 'list');
    loginAs('mdrt_stars_trainer');
    server.use(
      http.get('/api/coaching-sessions', () => {
        calls.push('list');
        const title = marks().length === 3 ? 'After Marking' : 'Before Marking';
        return HttpResponse.json({ success: true, data: ['a', 'b', 'c'].map(id => makeSession({ ...ended, id, title })) });
      }),
      http.post('/api/coaching-sessions/:id/mark-non-attendees', ({ params }) => {
        calls.push(params.id as string);
        return params.id === 'b' ? HttpResponse.json({ message: 'boom' }, { status: 500 }) : HttpResponse.json({ success: true });
      }),
    );
    renderWithProviders(<Coaching />);

    expect(await screen.findAllByText('After Marking')).toHaveLength(3);
    expect(marks()).toEqual(['a', 'b', 'c']);
    expect(calls.slice(calls.lastIndexOf('c') + 1)).toEqual(['list']);
  });
});

describe('Coaching: what an agent sees', () => {
  const HOUR = 60 * 60 * 1000;
  const at = (offset: number) => new Date(Date.now() + offset).toISOString();
  const session = (id: string, title: string, startsIn: number, overrides: Record<string, unknown> = {}) => ({
    id, title, coaching_type: 'group_coaching', training_mode: 'online', start_date: at(startsIn), end_date: at(startsIn + HOUR),
    status: 'scheduled', created_by: 'someone', created_by_name: 'Trainer', created_at: at(0), updated_at: at(0),
    targetGroupIds: [], targetAgentIds: [], attendance_total: 2, attendance_joined: 0, my_attendance: 'pending', link: null, ...overrides,
  });
  const listReturns = (...sessions: object[]) =>
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({ success: true, data: sessions })));
  const titles = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);

  it('puts the session that can be joined first, then the next ones, then past ones, newest first', async () => {
    loginAs('mdrt_stars_agent');
    listReturns(session('a', 'Long past', -90 * HOUR), session('b', 'Later', 90 * HOUR), session('c', 'Next', 9 * HOUR),
      session('d', 'Joinable', HOUR), session('e', 'Just past', -9 * HOUR));
    renderWithProviders(<Coaching />);

    await screen.findByText('Joinable');
    expect(titles()).toEqual(['Joinable', 'Next', 'Later', 'Just past', 'Long past']);
  });

  it('opens joining 2 hours before the start and closes it 2 hours after the end', async () => {
    const MIN = 60 * 1000;
    loginAs('mdrt_stars_agent');
    listReturns(session('a', 'Too early', 2 * HOUR + 5 * MIN), session('b', 'Just open', 2 * HOUR - 5 * MIN),
      session('c', 'Nearly closed', -3 * HOUR + 5 * MIN), session('d', 'Closed', -3 * HOUR - 5 * MIN), session('e', 'Dropped', 0, { status: 'cancelled' }));
    renderWithProviders(<Coaching />);

    const row = async (title: string) => within((await screen.findByText(title)).closest('li')!);
    expect((await row('Too early')).getByText(/joining opens in 5m|joining opens in 4m/i)).toBeInTheDocument();
    expect((await row('Just open')).getByRole('button', { name: /join session/i })).toBeInTheDocument();
    expect((await row('Nearly closed')).getByRole('button', { name: /join session/i })).toBeInTheDocument();
    expect((await row('Closed')).getByText('Did not attend')).toBeInTheDocument();
    expect((await row('Dropped')).getByText('Cancelled')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /join session/i })).toHaveLength(2);
  });

  it('says "Did not attend" only on sessions the agent was invited to', async () => {
    loginAs('mdrt_stars_agent');
    // Everyone invited has an attendance record, for sessions open to everyone too. No record: never invited.
    listReturns(
      session('before', 'Before I joined the group', -30 * HOUR, { targetGroupIds: ['g1'], my_attendance: null }),
      session('marked', 'Open to everyone', -8 * HOUR, { my_attendance: 'did_not_attend' }),
      session('unmarked', 'Not marked yet', -5 * HOUR, { my_attendance: 'pending' }),
    );
    renderWithProviders(<Coaching />);

    const row = (title: string) => within(screen.getByRole('heading', { name: title }).closest('li')!);
    await screen.findByText('Before I joined the group');
    expect(row('Before I joined the group').queryByText('Did not attend')).not.toBeInTheDocument();
    expect(row('Open to everyone').getByText('Did not attend')).toBeInTheDocument();
    expect(row('Not marked yet').getByText('Did not attend')).toBeInTheDocument();
  });

  it("doesn't tell group leaders they missed a session they ran without being invited", async () => {
    const leader = loginAs('mdrt_stars_leader');
    listReturns(
      session('ran', 'Peer circle I ran', -5 * HOUR, { created_by: leader.id, attendance_joined: 2, my_attendance: null }),
      session('missed', 'Clinic I missed', -8 * HOUR, { my_attendance: 'did_not_attend' }),
    );
    renderWithProviders(<Coaching />);

    await screen.findByText('Peer circle I ran');
    expect(screen.getAllByText('Did not attend')).toHaveLength(1);
  });

  it('says so when joining fails, and leaves the Join button', async () => {
    loginAs('mdrt_stars_agent');
    listReturns(session('a', 'Joinable', 0));
    let calls = 0;
    server.use(http.post('/api/coaching-sessions/a/join', () => { calls += 1; return HttpResponse.json({ message: 'Not invited' }, { status: 403 }); }));
    render(<Toaster />);
    renderWithProviders(<Coaching />);
    await userEvent.click(await screen.findByRole('button', { name: /join session/i }));

    expect(await screen.findByText('You have not joined the session')).toBeInTheDocument();
    expect(calls).toBe(1);
    expect(screen.getByRole('button', { name: /join session/i })).toBeEnabled();
  });

  it('shows a failed load as a failure, with a retry, and never as no sessions', async () => {
    loginAs('mdrt_stars_agent');
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({ message: 'x' }, { status: 500 })));
    renderWithProviders(<Coaching />);

    expect(await screen.findByText("Coaching sessions didn't load")).toBeInTheDocument();
    expect(screen.queryByText('No sessions found')).toBeNull();
    listReturns(session('a', 'Back again', 9 * HOUR));
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Back again')).toBeInTheDocument();
  });
});

describe('Coaching: managing sessions', () => {
  const GROUPS = [{ id: 'g1', name: 'Alpha' }, { id: 'g2', name: 'Beta' }];
  const twoGroups = () => server.use(http.get('/api/groups', () => HttpResponse.json({ data: GROUPS })));
  const booked = (createdBy: string) => ({
    id: 's1', title: 'Old name', coaching_type: 'group_coaching', training_mode: 'online', link: null, description: null,
    start_date: '2031-01-05T02:00:00.000Z', end_date: '2031-01-05T03:00:00.000Z', status: 'scheduled', created_by: createdBy, created_by_name: 'Trainer',
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', targetGroupIds: ['g1'], targetAgentIds: [],
    attendance_total: 2, attendance_joined: 0, my_attendance: null,
  });
  const putReturns = (bodies: any[]) => server.use(
    http.put('/api/coaching-sessions/s1', async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json({ data: {} }); }),
  );
  const chooseFromMenu = async (item: RegExp) => {
    await userEvent.click(await screen.findByRole('button', { name: 'More actions for Old name' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: item }));
  };

  it('invites only the groups a trainer picked', async () => {
    loginAs('mdrt_stars_trainer');
    twoGroups();
    const bodies: any[] = [];
    server.use(http.post('/api/coaching-sessions', async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json({ data: { id: 'x' } }); }));
    renderWithProviders(<Coaching />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create session' }));
    const form = within(await screen.findByRole('dialog'));
    await userEvent.click(form.getByRole('radio', { name: 'Group coaching' }));
    await userEvent.type(form.getByLabelText('Title'), 'Closing clinic');
    fireEvent.change(form.getByLabelText('Date'), { target: { value: '2031-01-05' } });
    await userEvent.click(form.getByRole('button', { name: 'Create session' }));
    expect(form.getByText('Choose at least one group.')).toBeInTheDocument();
    expect(bodies).toEqual([]);
    await userEvent.click(await form.findByRole('checkbox', { name: 'Beta' }));
    await userEvent.click(form.getByRole('button', { name: 'Create session' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ coachingType: 'group_coaching', title: 'Closing clinic', trainingMode: 'online', groupIds: ['g2'], agentIds: [] });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('lets a session be renamed without clashing with its own time slot', async () => {
    const trainer = loginAs('mdrt_stars_trainer');
    twoGroups();
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({ data: [booked(trainer.id)] })));
    const bodies: any[] = [];
    putReturns(bodies);
    renderWithProviders(<Coaching />);
    await chooseFromMenu(/edit session/i);
    const form = within(await screen.findByRole('dialog'));
    await userEvent.clear(form.getByLabelText('Title'));
    await userEvent.type(form.getByLabelText('Title'), 'New name');
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ title: 'New name', groupIds: ['g1'] });
  });

  it.each<[string, 'admin' | 'masterTrainer1']>([
    ['an admin', 'admin'],
    ['a master trainer', 'masterTrainer1'],
  ])("keeps a group leader's peer circle a peer circle when %s edits it", async (_who, userKey) => {
    const invited = [td.users.mdrt_stars_agent.id];
    loginAs(userKey);
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({
      data: [{ ...booked(td.users.mdrt_stars_leader.id), coaching_type: 'peer_circles', targetGroupIds: [], targetAgentIds: invited }],
    })));
    const bodies: any[] = [];
    putReturns(bodies);
    renderWithProviders(<Coaching />);
    await chooseFromMenu(/edit session/i);
    const form = within(await screen.findByRole('dialog'));
    await userEvent.clear(form.getByLabelText('Title'));
    await userEvent.type(form.getByLabelText('Title'), 'New name');
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ coachingType: 'peer_circles', title: 'New name', groupIds: [], agentIds: invited });
  });

  it('cancels a session only after the trainer confirms', async () => {
    const trainer = loginAs('mdrt_stars_trainer');
    server.use(http.get('/api/coaching-sessions', () => HttpResponse.json({ data: [booked(trainer.id)] })));
    const bodies: any[] = [];
    putReturns(bodies);
    renderWithProviders(<Coaching />);
    await chooseFromMenu(/cancel session/i);
    await userEvent.click(await screen.findByRole('button', { name: 'Keep session' }));
    expect(bodies).toHaveLength(0);
    await chooseFromMenu(/cancel session/i);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel session' }));

    await waitFor(() => expect(bodies).toEqual([{ status: 'cancelled' }]));
  });
});
