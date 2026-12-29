import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import { savedProspect } from '../mocks/handlers';
import ProspectDetail from '../../pages/ProspectDetail';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import { ConfirmHost } from '../../components/app/confirm';
import td from '../fixtures/testData.json';

const ALL_PARTS = ['social', 'factFind', 'presentation'];
const booked = { current_stage: 'appointment', appointment_status: 'scheduled', appointment_date: '2026-03-05', appointment_start_time: '14:00', appointment_end_time: '15:00', appointment_location: 'KLCC' };
const met = { ...booked, appointment_status: 'done' };
const won = { ...met, current_stage: 'sales', sales_parts_completed: ALL_PARTS, sales_outcome: 'successful', products_sold: [{ productName: 'Takaful Term80', amount: 5000 }] };

/** Opens one prospect of the test agent and records every save, in order. */
async function open(fields: Record<string, unknown> = {}, as: Parameters<typeof loginAs>[0] = 'mdrt_stars_agent') {
  let row: Record<string, unknown> = {
    id: 'p1', agent_id: td.users.mdrt_stars_agent.id, prospect_name: 'Test Person', prospect_phone: '+60123456789', prospect_email: null,
    current_stage: 'prospect', created_at: '2026-03-01T00:00:00Z', updated_at: '2026-03-01T00:00:00Z', ...fields,
  };
  const sent: unknown[] = [];
  server.use(
    http.get('/api/prospects', () => HttpResponse.json({ data: [row] })),
    http.get('/api/prospects/:id', () => HttpResponse.json({ data: row })),
    http.put('/api/prospects/:id', async ({ request }) => {
      const body = await request.json() as Record<string, unknown>;
      sent.push(body);
      row = savedProspect(row, body);
      return HttpResponse.json({ data: row });
    }),
    http.delete('/api/prospects/:id', () => { sent.push('DELETE'); return new HttpResponse(null, { status: 204 }); }),
  );
  loginAs(as);
  render(
    <MemoryRouter initialEntries={['/prospects/p1']}>
      <AuthProvider>
        <DataProvider>
          <Routes>
            <Route path="/prospects/:prospectId" element={<ProspectDetail />} />
            <Route path="/prospects" element={<p>The list</p>} />
          </Routes>
          <ConfirmHost />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
  await screen.findByRole('heading', { level: 1, name: 'Test Person' });
  return sent;
}
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const dialog = async () => within(await screen.findByRole('dialog'));

describe('Prospect page — from booking to sale', () => {
  it('books the appointment as scheduled and moves on to it', async () => {
    const sent = await open();

    await press('Book appointment');
    const form = await dialog();
    fireEvent.change(form.getByLabelText('Date'), { target: { value: '2099-05-04' } });
    fireEvent.change(form.getByLabelText('Start'), { target: { value: '14:30' } });
    expect(form.getByLabelText('End')).toHaveValue('15:30');
    await userEvent.click(form.getByRole('button', { name: 'Book appointment' }));
    expect(await screen.findByRole('heading', { name: /^Meeting .*14:30$/ })).toHaveFocus();
    expect(sent).toEqual([{ appointmentDate: '2099-05-04', appointmentStartTime: '14:30', appointmentEndTime: '15:30', appointmentStatus: 'scheduled', currentStage: 'appointment' }]);
  });

  it('records that they met on its own, then the sale', async () => {
    const sent = await open(booked);
    expect(await screen.findByRole('heading', { name: 'What happened?' })).toBeInTheDocument();

    await press('We met');
    await screen.findByRole('heading', { name: 'How did the meeting go?' });
    await press('Record the meeting');
    const form = await dialog();
    for (const part of ['Social', 'Fact find', 'Presentation']) await userEvent.click(form.getByRole('checkbox', { name: part }));
    await userEvent.click(form.getByRole('radio', { name: 'Successful' }));
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    expect(form.getByText('Select a product for every entry.')).toBeInTheDocument();
    await userEvent.selectOptions(form.getByLabelText('Product'), 'Takaful Term80');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    expect(form.getByText('Total ACE must be more than RM 0.')).toBeInTheDocument();
    await userEvent.type(form.getByLabelText('ACE amount'), '21000');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Congratulations! You secured a sale of RM 21,000.')).toBeInTheDocument();
    expect(sent).toEqual([
      { appointmentStatus: 'done' },
      { salesMeetingStages: ALL_PARTS, products: [{ productName: 'Takaful Term80', amount: 21000 }], salesOutcome: 'successful', currentStage: 'sales' },
    ]);
  });

  it('accepts a no before the whole meeting took place, but only with a reason', async () => {
    const sent = await open(met);
    await press('Record the meeting');
    const form = await dialog();
    await userEvent.click(form.getByRole('checkbox', { name: 'Social' }));
    await userEvent.click(form.getByRole('radio', { name: 'Non-successful' }));

    await userEvent.click(form.getByRole('button', { name: 'Save' }));
    expect(form.getByLabelText('Reason')).toHaveAccessibleDescription(/Give a reason/);
    expect(sent).toEqual([]);
    await userEvent.selectOptions(form.getByLabelText('Reason'), 'Unable to afford');
    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    await screen.findByRole('heading', { name: 'Non-successful' });
    expect(sent).toEqual([{ salesMeetingStages: ['social'], salesOutcome: 'unsuccessful', unsuccessfulReason: 'Unable to afford', currentStage: 'sales' }]);
  });

  it.each(['Successful', 'KIV'])('still needs the whole meeting for %s', async outcome => {
    const sent = await open(met);
    await press('Record the meeting');
    const form = await dialog();
    await userEvent.click(form.getByRole('radio', { name: outcome }));

    await userEvent.click(form.getByRole('button', { name: 'Save' }));

    expect(form.getByText(/^Tick all three parts/)).toBeInTheDocument();
    expect(sent).toEqual([]);
  });
});

describe('Prospect page — changing something later', () => {
  it('corrects a phone number without touching the sale', async () => {
    const sent = await open({ ...won, prospect_phone: '+600123456789' });
    await press('Edit contact details');
    const form = await dialog();
    const phone = form.getByLabelText('Phone number');
    await userEvent.clear(phone);
    await userEvent.type(phone, '012-999 9999');
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(sent).toEqual([{ phoneNum: '+60129999999' }]));
  });

  it('replaces an outcome in one save', async () => {
    const sent = await open(won);
    await press('Change outcome');
    const form = await dialog();
    expect(form.queryByRole('radio', { name: 'No decision yet' })).toBeNull();
    await userEvent.click(form.getByRole('radio', { name: 'Non-successful' }));
    await userEvent.selectOptions(form.getByLabelText('Reason'), 'Needs more time');
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('heading', { name: 'Non-successful' })).toBeInTheDocument();
    expect(sent).toEqual([{ products: [{ productName: 'Takaful Term80', amount: 0 }], salesOutcome: 'unsuccessful', unsuccessfulReason: 'Needs more time' }]);
  });

  it('keeps what was typed when a save fails', async () => {
    await open(booked);
    server.use(http.put('/api/prospects/:id', () => new HttpResponse(null, { status: 500, headers: { 'x-correlation-id': 'JKZ1Lj8NKosEQOg=' } })));
    await press('Reschedule');
    const form = await dialog();
    await userEvent.clear(form.getByLabelText(/^Location/));
    await userEvent.type(form.getByLabelText(/^Location/), 'Bangsar');

    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));

    expect(await form.findByText("The appointment wasn't saved. Something went wrong. Please try again. Reference: JKZ1Lj8NKosEQOg=")).toBeInTheDocument();
    expect(form.getByLabelText(/^Location/)).toHaveValue('Bangsar');
  });

  it('asks before deleting, then returns to the list', async () => {
    const sent = await open();
    const remove = async () => { await press('More actions'); await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete prospect' })); };

    await remove();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(sent).toEqual([]);
    await remove();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete prospect' }));

    expect(await screen.findByText('The list')).toBeInTheDocument();
    expect(sent).toEqual(['DELETE']);
  });
});

describe('Prospect page — who can do what', () => {
  it.each(['admin', 'masterTrainer1', 'mdrt_stars_trainer', 'mdrt_stars_leader'] as const)('%s can read it and has nothing to change it with', async as => {
    await open(won, as);

    expect(screen.getByText('Takaful Term80')).toBeInTheDocument();
    expect(screen.queryAllByRole('button').map(b => b.textContent || b.getAttribute('aria-label'))).toEqual([]);
  });
});

describe('Prospect page — nothing to show', () => {
  it('says so when the prospect does not exist', async () => {
    server.use(http.get('/api/prospects/:id', () => HttpResponse.json({ message: 'Not found' }, { status: 404 })));
    loginAs('mdrt_stars_agent');
    render(
      <MemoryRouter initialEntries={['/prospects/nope']}>
        <AuthProvider><DataProvider><Routes><Route path="/prospects/:prospectId" element={<ProspectDetail />} /></Routes></DataProvider></AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Prospect not found')).toBeInTheDocument();
  });
});
