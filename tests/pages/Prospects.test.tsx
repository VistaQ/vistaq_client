import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import Prospects from '../../pages/Prospects';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import { ConfirmHost } from '../../components/app/confirm';
import td from '../fixtures/testData.json';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>{ui}</DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Prospects', () => {
  it('renders without crashing for admin', async () => {
    loginAs('admin');
    const { container } = renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('renders without crashing for agent', async () => {
    loginAs('mdrt_stars_agent');
    const { container } = renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('shows Add Prospect button for agent', async () => {
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);

    await waitFor(() => {
      expect(screen.getByText('Add prospect')).toBeInTheDocument();
    });
  });

  it('does NOT show Add Prospect button for admin (isViewOnly)', async () => {
    loginAs('admin');
    renderWithProviders(<Prospects />);

    // Wait for the page to render fully
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Prospects' })).toBeInTheDocument();
    });

    expect(screen.queryByText('Add prospect')).not.toBeInTheDocument();
  });
});

// Helper: a prospect with specific fields to test getStageBadge priority
function makeProspect(overrides: Record<string, any>) {
  return {
    id: 'px1',
    agent_id: td.users.mdrt_stars_agent.id,
    group_id: td.groups.mdrt_stars.id,
    prospect_name: 'Test Person',
    prospect_phone: '+601234',
    current_stage: 'prospect',
    updated_at: '2026-03-01T00:00:00Z',
    ...overrides,
  };
}

/** One prospect's table row. The filter buttons above the list use the same words as the badges. */
async function findRow(name: string) {
  return within((await screen.findByText(name)).closest('tr')!);
}

describe('Prospects — getStageBadge priority', () => {
  it('sales_outcome=successful overrides appointment_status=declined → Successful badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({ data: [makeProspect({ current_stage: 'sales', sales_outcome: 'successful', appointment_status: 'declined' })] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Successful')).toBeInTheDocument();
    expect(row.queryByText('Declined')).toBeNull();
  });

  it('sales_outcome=unsuccessful → Non-Successful badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({ data: [makeProspect({ current_stage: 'sales', sales_outcome: 'unsuccessful' })] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Non-successful')).toBeInTheDocument();
  });

  it('appointment_status=scheduled (no sales_outcome) → Scheduled badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({ data: [makeProspect({ current_stage: 'appointment', appointment_status: 'scheduled', sales_outcome: null })] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Scheduled')).toBeInTheDocument();
  });

  it('appointment_status=done (no sales_outcome) → Appointment Completed badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({ data: [makeProspect({ current_stage: 'appointment', appointment_status: 'done', sales_outcome: null })] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Appointment completed')).toBeInTheDocument();
  });

  it('no appointment or sales fields → New Prospect badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({ data: [makeProspect({ current_stage: 'prospect', appointment_status: null, sales_outcome: null })] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('New prospect')).toBeInTheDocument();
  });
});

describe('Prospects — trainer is view-only', () => {
  it('trainer sees View buttons, not Edit, for prospects in their group', async () => {
    loginAs('mdrt_stars_trainer');
    renderWithProviders(<Prospects />);
    const row = await findRow('Alice Tan');

    expect(row.getByRole('button', { name: 'View' })).toBeInTheDocument();
    expect(row.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

describe('Prospects — search filter', () => {
  it('filters by name in real time', async () => {
    loginAs('admin');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Alice Tan')).toBeInTheDocument();
    });
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'Bob');
    await waitFor(() => {
      expect(screen.queryByText('Alice Tan')).toBeNull();
      expect(screen.getByText('Bob Lim')).toBeInTheDocument();
    });
  });

  it('filters by phone number in real time', async () => {
    loginAs('admin');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Alice Tan')).toBeInTheDocument();
    });
    // Bob Lim's phone is +60222222222; Alice Tan's is +60111111111
    await userEvent.type(screen.getByPlaceholderText(/search/i), '+60222');
    await waitFor(() => {
      expect(screen.queryByText('Alice Tan')).toBeNull();
      expect(screen.getByText('Bob Lim')).toBeInTheDocument();
    });
  });

  it('shows "No prospects found." when search has no matches', async () => {
    loginAs('admin');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Alice Tan')).toBeInTheDocument();
    });
    await userEvent.type(screen.getByPlaceholderText(/search/i), 'zzz');
    await waitFor(() => {
      expect(screen.getByText(/no prospects found/i)).toBeInTheDocument();
    });
  });
});

describe('Prospects — role permissions (extended)', () => {
  it('Group Leader sees the Add Prospect button', async () => {
    loginAs('mdrt_stars_leader');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Add prospect')).toBeInTheDocument();
    });
  });

  it('Master Trainer is view-only — sees View buttons, no Edit', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({
          data: [
            makeProspect({ prospect_name: 'Alice Tan', prospect_phone: '+60111111111' }),
          ],
        })
      )
    );
    loginAs('masterTrainer1');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Alice Tan')).toBeInTheDocument();
    });
    const viewButtons = screen.getAllByRole('button', { name: /view/i });
    expect(viewButtons.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^edit$/i })).toBeNull();
  });

  it('Trainer sees prospects list but no Add Prospect and no Export Excel', async () => {
    // Export Excel is guarded by (isAdmin || canAddProspect); trainer is neither.
    loginAs('mdrt_stars_trainer');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Prospects' })).toBeInTheDocument();
    });
    expect(screen.queryByText('Add prospect')).toBeNull();
    expect(screen.queryByRole('button', { name: /export excel/i })).toBeNull();
  });

  it('Agent sees only their own prospects — not those of another agent', async () => {
    // mdrt_stars_agent owns p001 (Alice Tan) and p002 (Bob Lim)
    // power_rangers_agent owns p003 (Charlie Wong)
    // MSW scopedProspects filters by agent_id for the 'agent' role
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    await waitFor(() => {
      expect(screen.getByText('Alice Tan')).toBeInTheDocument();
    });
    expect(screen.queryByText('Charlie Wong')).toBeNull();
  });
});

describe('Prospects — stage badges (remaining)', () => {
  it('sales_outcome=kiv → KIV badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({
          data: [makeProspect({ current_stage: 'sales', sales_outcome: 'kiv', appointment_status: null })],
        })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('KIV')).toBeInTheDocument();
  });

  it('appointment_status=rescheduled → Rescheduled badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({
          data: [makeProspect({ current_stage: 'appointment', appointment_status: 'rescheduled', sales_outcome: null })],
        })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Rescheduled')).toBeInTheDocument();
  });

  it('appointment_status=kiv → KIV badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({
          data: [makeProspect({ current_stage: 'appointment', appointment_status: 'kiv', sales_outcome: null })],
        })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('KIV')).toBeInTheDocument();
  });

  it('appointment_status=not_done → Not Scheduled badge', async () => {
    server.use(
      http.get('/api/prospects', () =>
        HttpResponse.json({
          data: [makeProspect({ current_stage: 'appointment', appointment_status: 'not_done', sales_outcome: null })],
        })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    const row = await findRow('Test Person');
    expect(row.getByText('Not scheduled')).toBeInTheDocument();
  });
});

describe('Prospects — failed load', () => {
  it('says the list failed instead of "no prospects", and loads it on retry', async () => {
    let fail = true;
    server.use(
      http.get('/api/prospects', () =>
        fail ? HttpResponse.json({ message: 'Down' }, { status: 500 }) : HttpResponse.json({ data: [makeProspect({})] })
      )
    );
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);

    expect(await screen.findByRole('alert')).toHaveTextContent("Your prospects didn't load");
    expect(screen.queryByText(/no prospects/i)).toBeNull();

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Test Person')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Prospects — the prospect dialog', () => {
  /** Opens one prospect of the signed-in user and records what the page sends to the API. */
  async function openProspect(as: Parameters<typeof loginAs>[0], overrides: Record<string, any> = {}) {
    const prospect = makeProspect(overrides);
    const sent: { method: string; body?: any }[] = [];
    server.use(
      http.get('/api/prospects', () => HttpResponse.json({ data: [prospect] })),
      http.get('/api/prospects/:id', () => HttpResponse.json({ data: prospect })),
      http.put('/api/prospects/:id', async ({ request }) => { sent.push({ method: 'PUT', body: await request.json() }); return HttpResponse.json({ data: {} }); }),
      http.delete('/api/prospects/:id', () => { sent.push({ method: 'DELETE' }); return new HttpResponse(null, { status: 204 }); }),
    );
    loginAs(as);
    renderWithProviders(<><Prospects /><ConfirmHost /></>);
    await userEvent.click((await findRow('Test Person')).getByRole('button'));
    return { dialog: within(await screen.findByRole('dialog', { name: 'Test Person' })), sent };
  }

  const atOutcome = { current_stage: 'appointment', appointment_status: 'done', sales_parts_completed: ['social', 'factFind', 'presentation'] };

  it('unlocks each step in turn and saves the closed sale', async () => {
    const { dialog, sent } = await openProspect('mdrt_stars_agent');
    expect(dialog.getByText('Unlocks once the appointment status is Completed')).toBeInTheDocument();
    expect(dialog.queryByRole('checkbox')).toBeNull();

    fireEvent.change(dialog.getByLabelText('Date'), { target: { value: '2099-05-04' } });
    fireEvent.change(dialog.getByLabelText('Start'), { target: { value: '14:30' } });
    await userEvent.type(dialog.getByLabelText('Location'), 'KLCC');
    await userEvent.selectOptions(dialog.getByLabelText('Status'), 'done');
    expect(dialog.getByText('Unlocks once all three meeting parts are ticked')).toBeInTheDocument();

    for (const part of ['Social', 'Fact find', 'Presentation']) await userEvent.click(dialog.getByRole('checkbox', { name: part }));

    await userEvent.click(dialog.getByRole('button', { name: 'Successful' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Total ACE must be more than RM 0');
    await userEvent.type(dialog.getByLabelText('ACE amount'), '21000');
    await userEvent.click(dialog.getByRole('button', { name: 'Successful' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Select a product for every entry');
    await userEvent.selectOptions(dialog.getByLabelText('Product'), 'Takaful Term80');
    await userEvent.click(dialog.getByRole('button', { name: 'Successful' }));
    expect(dialog.getByText('Congratulations! You secured a sale of RM 21,000.')).toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([{
      method: 'PUT',
      body: {
        currentStage: 'sales',
        appointmentStatus: 'done',
        appointmentLocation: 'KLCC',
        appointmentDate: '2099-05-04',
        appointmentStartTime: '14:30',
        appointmentEndTime: '15:30',
        salesMeetingStages: ['social', 'factFind', 'presentation'],
        products: [{ productName: 'Takaful Term80', amount: 21000 }],
        fullName: 'Test Person',
        phoneNum: '+601234',
        salesOutcome: 'successful',
      },
    }]);
  });

  it('does not save a non-successful outcome without a reason', async () => {
    const { dialog, sent } = await openProspect('mdrt_stars_agent', atOutcome);
    await userEvent.click(dialog.getByRole('button', { name: 'Non-successful' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Save and close' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Give a reason before you save');
    expect(sent).toEqual([]);

    await userEvent.selectOptions(dialog.getByLabelText('Reason'), 'Others');
    await userEvent.type(dialog.getByLabelText('Other reason'), 'Moved abroad');
    await userEvent.click(dialog.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent[0].body).toMatchObject({ salesOutcome: 'unsuccessful', unsuccessfulReason: 'Moved abroad' });
  });

  it('moves the end time along when a start time that has passed is replaced', async () => {
    const { dialog } = await openProspect('mdrt_stars_agent');
    fireEvent.change(dialog.getByLabelText('End'), { target: { value: '23:59' } });
    fireEvent.change(dialog.getByLabelText('Start'), { target: { value: '00:00' } });
    const start = (dialog.getByLabelText('Start') as HTMLInputElement).value;
    const [h, m] = start.split(':').map(Number);
    expect(dialog.getByLabelText('End')).toHaveValue(`${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  });

  it('asks before deleting', async () => {
    const { dialog, sent } = await openProspect('mdrt_stars_agent');
    await userEvent.click(dialog.getByRole('button', { name: 'Delete prospect' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(sent).toEqual([]);

    await userEvent.click(dialog.getByRole('button', { name: 'Delete prospect' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete prospect' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual([{ method: 'DELETE' }]);
  });

  it.each(['mdrt_stars_trainer', 'masterTrainer1'] as const)('%s can read a prospect but has nothing to change it with', async role => {
    const { dialog } = await openProspect(role, { ...atOutcome, sales_outcome: 'unsuccessful', unsuccessful_reason: 'Moved abroad' });
    expect(dialog.getByText('Moved abroad')).toBeInTheDocument();
    for (const control of ['textbox', 'combobox', 'checkbox', 'spinbutton']) expect(dialog.queryByRole(control)).toBeNull();
    expect(dialog.queryByRole('button', { name: /delete|save|change outcome/i })).toBeNull();
  });

  it('checks the contact details, creates the prospect, then moves on to the appointment', async () => {
    const created: any[] = [];
    server.use(http.post('/api/prospects', async ({ request }) => {
      created.push(await request.json());
      return HttpResponse.json({ data: makeProspect({ id: 'new1', prospect_name: 'Farah Aziz', prospect_phone: '+60123456789' }) });
    }));
    loginAs('mdrt_stars_agent');
    renderWithProviders(<Prospects />);
    await screen.findByText('Alice Tan');
    await userEvent.click(screen.getByRole('button', { name: 'Add prospect' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'New prospect' }));

    await userEvent.click(dialog.getByRole('button', { name: 'Save and continue' }));
    expect(dialog.getByText('Name is required')).toBeInTheDocument();
    expect(dialog.getByText('Phone is required')).toBeInTheDocument();
    expect(created).toEqual([]);

    await userEvent.type(dialog.getByLabelText('Full name'), 'Farah Aziz');
    await userEvent.type(dialog.getByLabelText('Phone number'), '12 345 6789');
    await userEvent.click(dialog.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByLabelText('Status')).toBeInTheDocument();
    expect(created).toEqual([{ fullName: 'Farah Aziz', phoneNum: '+60123456789' }]);
  });
});
