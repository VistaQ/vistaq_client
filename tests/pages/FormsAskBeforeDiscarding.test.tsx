import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import { ConfirmHost } from '../../components/app/confirm';
import AdminGroups from '../../pages/AdminGroups';
import AdminUsers from '../../pages/AdminUsers';
import Coaching from '../../pages/Coaching';
import MyCalendar from '../../pages/MyCalendar';

const FORMS = [
  { form: 'coaching session', Page: Coaching, open: 'Create session', field: 'Title' },
  { form: 'event', Page: MyCalendar, open: 'Create event', field: /^Title/ },
  { form: 'group', Page: AdminGroups, open: 'Create group', field: 'Group name' },
  { form: 'user', Page: AdminUsers, open: 'Add user', field: 'Name' },
];

async function openForm({ Page, open }: (typeof FORMS)[number]) {
  loginAs('admin');
  render(<MemoryRouter><AuthProvider><DataProvider><Page /><ConfirmHost /></DataProvider></AuthProvider></MemoryRouter>);
  const opener = await screen.findByRole('button', { name: open });
  await waitFor(() => expect(opener).toBeEnabled());
  await userEvent.click(opener);
  await screen.findByRole('dialog');
  return opener;
}
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe.each(FORMS)('The $form form', each => {
  it.each([
    ['Cancel', () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))],
    ['the X', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ["the phone's Back button", async () => { window.history.back(); }],
  ])('asks before %s throws away what was typed', async (_way, close) => {
    await openForm(each);
    await userEvent.type(screen.getByLabelText(each.field), 'Draft');

    await close();
    await userEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText(each.field)).toHaveValue('Draft');

    await close();
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await closed();
  });

  it('closes without asking when nothing was typed, and gives focus back', async () => {
    const opener = await openForm(each);

    await userEvent.keyboard('{Escape}');

    await closed();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe('Inside a form', () => {
  it.each(FORMS.slice(0, 3))('Enter in a search box of the $form form does not save it', async each => {
    const sent: string[] = [];
    server.use(http.post('/api/*', ({ request }) => { sent.push(request.url); return HttpResponse.json({ data: {} }); }));
    await openForm(each);
    const [search] = await within(screen.getByRole('dialog')).findAllByRole('searchbox');

    await userEvent.type(search, 'a{Enter}');

    expect(within(screen.getByRole('dialog')).queryByText(/^(Enter a (title|group name)|Choose a date)\.$/)).toBeNull();
    expect(sent).toEqual([]);
  });

  it('"Try again" in the event form loads the groups and does not publish the event', async () => {
    server.use(http.get('/api/groups', () => new HttpResponse(null, { status: 500 })));
    await openForm(FORMS[1]);

    await userEvent.click(await within(screen.getByRole('dialog')).findByRole('button', { name: 'Try again' }));

    expect(screen.queryByText('Enter a title.')).toBeNull();
  });

  it('gives focus back to the event when its form was opened from the details', async () => {
    const start = new Date(); start.setHours(12, 0, 0, 0);
    server.use(http.get('/api/events', () => HttpResponse.json({ data: [
      { id: 'e1', event_title: 'Weekly huddle', description: 'Plan', type: 'Online', meeting_link: 'https://meet.example.com', start_date: start.toISOString(), end_date: null, status: 'upcoming', groupIds: ['g1'], agentIds: [], created_by: 'x' },
    ] })));
    loginAs('admin');
    render(<MemoryRouter><AuthProvider><DataProvider><MyCalendar /><ConfirmHost /></DataProvider></AuthProvider></MemoryRouter>);
    const [event] = await screen.findAllByRole('button', { name: /Weekly huddle/ });
    await userEvent.click(event);
    await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /^Edit/ }));
    await screen.findByRole('heading', { name: 'Edit event' });

    await userEvent.keyboard('{Escape}');

    await closed();
    await waitFor(() => expect(event).toHaveFocus());
  });
});
