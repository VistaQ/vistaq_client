import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import MyCalendar from '../../pages/MyCalendar';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import td from '../fixtures/testData.json';

function renderCalendar() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <MyCalendar />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

async function openCreateEventModal() {
  const createBtn = await screen.findByRole('button', { name: /new event|create event/i });
  await userEvent.click(createBtn);
}

describe('MyCalendar — Create Event Audience section', () => {
  it('shows groups in Audience section for trainer', async () => {
    // Previously broken: User/UserIcon import clash + managedGroupIds filter
    loginAs('mdrt_stars_trainer');
    renderCalendar();
    await openCreateEventModal();
    await waitFor(() => {
      expect(screen.getAllByText(td.groups.mdrt_stars.name).length).toBeGreaterThan(0);
    });
    // Should NOT show groups outside their scope
    expect(screen.queryAllByText(td.groups.kpi_busters.name)).toHaveLength(0);
  });

  it('shows all groups in Audience section for admin', async () => {
    loginAs('admin');
    renderCalendar();
    await openCreateEventModal();
    await waitFor(() => {
      expect(screen.getAllByText(td.groups.mdrt_stars.name).length).toBeGreaterThan(0);
      expect(screen.getAllByText(td.groups.kpi_busters.name).length).toBeGreaterThan(0);
      expect(screen.getAllByText(td.groups.power_rangers.name).length).toBeGreaterThan(0);
    });
  });

  it('shows all groups in Audience section for master_trainer', async () => {
    loginAs('masterTrainer1');
    renderCalendar();
    await openCreateEventModal();
    await waitFor(() => {
      expect(screen.getAllByText(td.groups.mdrt_stars.name).length).toBeGreaterThan(0);
      expect(screen.getAllByText(td.groups.kpi_busters.name).length).toBeGreaterThan(0);
    });
  });

  it('shows individual agents in Audience section for trainer', async () => {
    loginAs('mdrt_stars_trainer');
    renderCalendar();
    await openCreateEventModal();
    // Switch to Individual Agents tab if needed
    const individualTab = screen.queryByRole('button', { name: /individual/i });
    if (individualTab) await userEvent.click(individualTab);
    await waitFor(() => {
      // Agents in the trainer's managed group should appear
      expect(screen.getByText(td.users.mdrt_stars_agent.name)).toBeInTheDocument();
    });
  });
});

/** An event as GET /events returns it, created by the admin. */
const event = (id: string, title: string, start: string, end: string, extra = {}) => ({
  id, event_title: title, start_date: start, end_date: end, status: 'upcoming', type: 'Face to Face',
  description: 'Bring two live cases.', meeting_link: null, venue: 'Level 12, Menara Zurich',
  created_by: td.users.admin.id, created_by_role: 'admin', created_at: start, updated_at: start, visibility: 'private',
  groupIds: [td.groups.mdrt_stars.id], agentIds: [], ...extra,
});

const serveEvents = (...events: object[]) => server.use(http.get('*/events', () => HttpResponse.json({ data: events })));

/** Collects the body of every PUT /events/:id. */
const recordUpdates = () => {
  const bodies: Record<string, unknown>[] = [];
  server.use(http.put('*/events/:id', async ({ request }) => {
    bodies.push(await request.json() as Record<string, unknown>);
    return HttpResponse.json({ data: {} });
  }));
  return bodies;
};

describe('MyCalendar on Wednesday 10 June 2026 in Malaysia', () => {
  const zone = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'Asia/Kuala_Lumpur';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-10T12:00:00+08:00') });
  });
  afterEach(() => {
    vi.useRealTimers();
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  });

  const openForEditing = async (day: RegExp, title: string) => {
    await userEvent.click(await screen.findByRole('button', { name: day }));
    await userEvent.click(screen.getByRole('button', { name: title }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit event' }));
    return screen.findByRole('dialog', { name: 'Edit event' });
  };

  it("lists today's items first, then those of the day that is chosen", async () => {
    serveEvents(
      event('e1', 'Team huddle', '2026-06-10T15:00:00+08:00', '2026-06-10T16:00:00+08:00'),
      event('e2', 'Quarter close', '2026-06-18T09:00:00+08:00', '2026-06-18T10:30:00+08:00', { status: 'cancelled' }),
    );
    loginAs('admin');
    renderCalendar();

    const today = await screen.findByRole('region', { name: /Wednesday 10 June/ });
    expect(await within(today).findByRole('button', { name: 'Team huddle' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Thursday 18 June 2026, 1 item' }));

    const chosen = screen.getByRole('region', { name: /Thursday 18 June/ });
    expect(within(chosen).getByRole('button', { name: 'Quarter close' })).toBeInTheDocument();
    expect(within(chosen).getByText(/Cancelled/)).toBeInTheDocument();
  });

  it('moves between days with the arrow keys, into the next month too', async () => {
    serveEvents(event('e1', 'Leaders breakfast', '2026-07-01T08:30:00+08:00', '2026-07-01T09:30:00+08:00'));
    loginAs('admin');
    renderCalendar();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: /^Wednesday 24 June 2026/ }));
    await userEvent.keyboard('{ArrowDown}');

    expect(screen.getByRole('button', { name: 'Wednesday 1 July 2026, 1 item' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Leaders breakfast' })).toBeInTheDocument();
  });

  it('says that events are missing when they fail to load, rather than that the day is free', async () => {
    server.use(http.get('*/events', () => HttpResponse.json({ message: 'down' }, { status: 500 })));
    loginAs('admin');
    renderCalendar();

    expect(await screen.findByText(/Missing: events\./)).toBeInTheDocument();
    expect(screen.queryByText('Nothing scheduled.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('keeps an event that runs past midnight joinable until it ends', async () => {
    serveEvents(event('e1', 'Late webinar', '2026-06-10T23:00:00+08:00', '2026-06-11T01:00:00+08:00', { type: 'Online', meeting_link: 'https://meet.example.com/late', venue: null }));
    loginAs('mdrt_stars_agent');
    renderCalendar();

    const today = await screen.findByRole('region', { name: /Wednesday 10 June/ });

    expect(await within(today).findByRole('button', { name: 'Late webinar' })).toBeInTheDocument();
    expect(within(today).getByRole('link', { name: /Join/ })).toHaveAttribute('href', 'https://meet.example.com/late');
  });

  const openDetails = async (extra: object) => {
    serveEvents(event('e1', 'Quarter close', '2026-06-18T09:00:00+08:00', '2026-06-18T10:30:00+08:00', extra));
    loginAs('mdrt_stars_agent');
    renderCalendar();
    await userEvent.click(await screen.findByRole('button', { name: /^Thursday 18 June 2026, 1 item/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Quarter close' }));
    return within(await screen.findByRole('dialog', { name: 'Quarter close' }));
  };

  it('copies the public link of a public event', async () => {
    const user = userEvent.setup(); // provides a clipboard, which jsdom doesn't have
    const details = await openDetails({ visibility: 'public' });

    await user.click(details.getByRole('button', { name: 'Copy link' }));

    expect(await details.findByText('Link copied')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/event/e1`);
  });

  it.each([
    ['a private event', { visibility: 'private' }],
    ['a cancelled event', { visibility: 'public', status: 'cancelled' }],
  ])('offers no link to %s, which the public page would not open', async (_event, extra) => {
    const details = await openDetails(extra);

    expect(details.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument();
    expect(details.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
  });

  it('opens an early-morning event for editing on the day it takes place', async () => {
    serveEvents(event('e1', 'Early briefing', '2026-06-18T07:30:00+08:00', '2026-06-18T08:30:00+08:00'));
    loginAs('admin');
    renderCalendar();

    const form = await openForEditing(/^Thursday 18 June 2026, 1 item/, 'Early briefing');

    expect(within(form).getByLabelText(/^Date/)).toHaveValue('2026-06-18');
    expect(within(form).getByLabelText(/^Start time/)).toHaveValue('07:30');
  });

  it('marks a past event as completed without sending the past start, which the API refuses', async () => {
    serveEvents(event('e1', 'Compliance refresher', '2026-06-08T09:00:00+08:00', '2026-06-08T10:00:00+08:00'));
    const updates = recordUpdates();
    loginAs('admin');
    renderCalendar();

    const form = await openForEditing(/^Monday 8 June 2026, 1 item/, 'Compliance refresher');
    await userEvent.selectOptions(within(form).getByLabelText('Status'), 'completed');
    await userEvent.click(within(form).getByRole('button', { name: 'Update event' }));

    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ title: 'Compliance refresher', status: 'completed', groupIds: [td.groups.mdrt_stars.id] });
    expect(updates[0]).not.toHaveProperty('startDate');
  });

  it('updates an event shared with agents only without sending an empty list of groups, which the API refuses', async () => {
    serveEvents(event('e1', 'One to one', '2026-06-18T14:00:00+08:00', '2026-06-18T15:00:00+08:00', { groupIds: [], agentIds: [td.users.mdrt_stars_agent.id] }));
    const updates = recordUpdates();
    loginAs('admin');
    renderCalendar();

    const form = await openForEditing(/^Thursday 18 June 2026, 1 item/, 'One to one');
    await userEvent.click(within(form).getByRole('button', { name: 'Update event' }));

    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ startDate: '2026-06-18T14:00:00+08:00', agentIds: [td.users.mdrt_stars_agent.id] });
    expect(updates[0]).not.toHaveProperty('groupIds');
  });

  it('makes a public event private when it is edited', async () => {
    serveEvents(event('e1', 'Team huddle', '2026-06-18T15:00:00+08:00', '2026-06-18T16:00:00+08:00', { visibility: 'public' }));
    const updates = recordUpdates();
    loginAs('admin');
    renderCalendar();

    const form = await openForEditing(/^Thursday 18 June 2026, 1 item/, 'Team huddle');
    expect(within(form).getByRole('radio', { name: 'Public' })).toBeChecked();
    await userEvent.click(within(form).getByRole('radio', { name: 'Private' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Update event' }));

    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({ visibility: 'private' });
  });

  it('keeps the form open and says why when an event is not saved', async () => {
    serveEvents(event('e1', 'Team huddle', '2026-06-18T15:00:00+08:00', '2026-06-18T16:00:00+08:00'));
    server.use(http.put('*/events/:id', () => HttpResponse.json({ message: 'endDate must be after startDate' }, { status: 400 })));
    loginAs('admin');
    renderCalendar();

    const form = await openForEditing(/^Thursday 18 June 2026, 1 item/, 'Team huddle');
    await userEvent.click(within(form).getByRole('button', { name: 'Update event' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent("The event wasn't saved. endDate must be after startDate");
    expect(within(form).getByLabelText(/^Title/)).toHaveValue('Team huddle');
  });

  it('names every field that is missing and sends nothing', async () => {
    const sent = vi.fn();
    server.use(http.post('*/events', () => { sent(); return HttpResponse.json({ data: { id: 'x' } }); }));
    loginAs('admin');
    renderCalendar();
    await openCreateEventModal();

    await userEvent.click(screen.getByRole('button', { name: 'Publish event' }));

    for (const message of ['Enter a title.', 'Choose a date.', 'Choose a start time.', 'Enter the meeting link.', 'Enter a description.', 'Choose at least one group or agent.']) {
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/^Title/)).toHaveFocus();
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('MyCalendar — a public or private event', () => {
  /** Fills in a new event and publishes it. Returns what was sent. */
  async function publish(userKey: Parameters<typeof loginAs>[0], choose: () => Promise<void> = async () => {}) {
    const sent: Record<string, unknown>[] = [];
    server.use(http.post('*/events', async ({ request }) => {
      sent.push(await request.json() as Record<string, unknown>);
      return HttpResponse.json({ data: { id: 'new' } }, { status: 201 });
    }));
    loginAs(userKey);
    renderCalendar();
    await openCreateEventModal();

    await userEvent.type(screen.getByLabelText(/^Title/), 'Town hall');
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: '2099-06-18' } });
    fireEvent.change(screen.getByLabelText(/^Start time/), { target: { value: '09:00' } });
    await userEvent.type(screen.getByLabelText(/^Meeting link/), 'https://meet.example.com/x');
    await userEvent.type(screen.getByLabelText(/^Description/), 'Quarter close');
    // A leader's own group is chosen already, and an agent's event is only for them.
    if (userKey !== 'mdrt_stars_leader' && userKey !== 'mdrt_stars_agent') {
      await userEvent.click(await screen.findByRole('checkbox', { name: td.groups.mdrt_stars.name }));
    }
    await choose();
    await userEvent.click(screen.getByRole('button', { name: 'Publish event' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    return sent[0];
  }

  it.each<[string, Parameters<typeof loginAs>[0]]>([
    ['an admin', 'admin'],
    ['a master trainer', 'masterTrainer1'],
    ['a trainer', 'mdrt_stars_trainer'],
    ['a group leader', 'mdrt_stars_leader'],
  ])('keeps an event from %s private unless they choose otherwise', async (_who, userKey) => {
    expect(await publish(userKey)).toMatchObject({ title: 'Town hall', visibility: 'private' });
  });

  it('publishes a public event', async () => {
    const sent = await publish('mdrt_stars_trainer', () => userEvent.click(screen.getByRole('radio', { name: 'Public' })));

    expect(sent).toMatchObject({ visibility: 'public' });
  });

  it("leaves an agent's own event to the API, without a choice", async () => {
    const sent = await publish('mdrt_stars_agent', async () => {
      expect(screen.queryByRole('radio', { name: 'Public' })).not.toBeInTheDocument();
    });

    expect(sent).not.toHaveProperty('visibility');
  });
});

describe('MyCalendar — coaching that is on now', () => {
  it('joins from the Coaching page, which records attendance', async () => {
    const start = new Date(Date.now() - 10 * 60_000).toISOString();
    const end = new Date(Date.now() + 50 * 60_000).toISOString();
    server.use(http.get('*/coaching-sessions', () => HttpResponse.json({ data: [{
      id: 's1', title: 'Closing with confidence', coaching_type: 'group_coaching', training_mode: 'online',
      link: 'https://meet.example.com/x', status: 'scheduled', start_date: start, end_date: end,
      created_by: td.users.mdrt_stars_trainer.id, created_at: start, updated_at: start,
      my_attendance: 'pending', attendance_total: 6, attendance_joined: 0,
    }] })));
    loginAs('mdrt_stars_agent');
    renderCalendar();

    const join = await screen.findByRole('link', { name: /Closing with confidence from Coaching/ });

    expect(join).toHaveAttribute('href', '/coaching');
  });
});
