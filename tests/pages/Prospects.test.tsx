import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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

  it('Trainer sees every prospect the server sends, which has already limited them to the managed groups', async () => {
    const trainer = loginAs('mdrt_stars_trainer');
    // The real sign-in answer doesn't say which groups a trainer manages.
    localStorage.setItem('authUser', JSON.stringify({ ...trainer, managed_group_ids: undefined, managedGroupIds: [] }));
    server.use(
      http.get('/api/auth/me', () => HttpResponse.json({ success: true, data: { ...trainer, managed_group_ids: undefined, managedGroupIds: undefined } })),
      http.get('/api/prospects', () => HttpResponse.json({ data: [makeProspect({})] })),
    );
    renderWithProviders(<Prospects />);

    expect(await screen.findByRole('link', { name: 'Test Person' })).toBeInTheDocument();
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

describe('Prospects — adding one', () => {
  const Where = () => { const { pathname, search } = useLocation(); return <output aria-label="address">{pathname + search}</output>; };

  function renderList(sent: unknown[] = []) {
    server.use(http.post('/api/prospects', async ({ request }) => {
      const body = await request.json() as Record<string, unknown>;
      sent.push(body);
      return HttpResponse.json({ data: makeProspect({ id: 'new-1', prospect_name: body.fullName, prospect_phone: body.phoneNum }) }, { status: 201 });
    }));
    loginAs('mdrt_stars_agent');
    renderWithProviders(<><Routes><Route path="/" element={<Prospects />} /><Route path="*" element={null} /></Routes><Where /><ConfirmHost /></>);
    return sent;
  }
  const openForm = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Add prospect' }));
    return within(await screen.findByRole('dialog'));
  };

  it('saves with Enter as one request, without an appointment, then leads to booking one', async () => {
    const sent = renderList();
    const dialog = await openForm();

    await userEvent.type(dialog.getByLabelText('Full name'), 'Siti Aminah');
    await userEvent.type(dialog.getByLabelText('Phone number'), '0123456789{Enter}');
    expect(await dialog.findByText('Prospect added')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Book appointment' }));

    expect(sent).toEqual([{ fullName: 'Siti Aminah', phoneNum: '+60123456789' }]);
    expect(screen.getByLabelText('address')).toHaveTextContent('/prospects/new-1');
  });

  it('starts an empty form for the next one', async () => {
    const sent = renderList();
    const dialog = await openForm();
    await userEvent.type(dialog.getByLabelText('Full name'), 'Siti Aminah');
    await userEvent.type(dialog.getByLabelText('Phone number'), '123456789{Enter}');

    await userEvent.click(await dialog.findByRole('button', { name: 'Add another' }));

    expect(dialog.getByLabelText('Full name')).toHaveValue('');
    expect(dialog.getByLabelText('Full name')).toHaveFocus();
    expect(sent).toHaveLength(1);
  });

  it('says what is wrong and sends nothing', async () => {
    const sent = renderList();
    const dialog = await openForm();
    await userEvent.type(dialog.getByLabelText('Phone number'), '012');

    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

    expect(dialog.getByLabelText('Full name')).toHaveAccessibleDescription('Enter their name.');
    expect(dialog.getByLabelText('Full name')).toHaveFocus();
    expect(dialog.getByLabelText('Phone number')).toHaveAccessibleDescription(/Malaysian number/);
    expect(sent).toEqual([]);
  });

  it.each([
    ['the X', () => userEvent.click(screen.getByRole('button', { name: 'Close' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
    ["the phone's Back button", async () => { window.history.back(); }],
  ])('asks before %s throws away what was typed', async (_way, close) => {
    renderList();
    const dialog = await openForm();
    await userEvent.type(dialog.getByLabelText('Full name'), 'Siti');

    await close();
    await userEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Full name')).toHaveValue('Siti');

    await close();
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes an untouched form without asking', async () => {
    renderList();
    await openForm();

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('keeps the stage filter in the address and the searched name out of it', async () => {
    renderList();
    await screen.findByRole('button', { name: 'Add prospect' });

    await userEvent.type(await screen.findByLabelText('Search prospects by name or phone'), 'Alice');
    await userEvent.click(screen.getByRole('button', { name: /^KIV/ }));

    expect(screen.getByLabelText('address')).toHaveTextContent('/?stage=kiv');
    expect(screen.getByLabelText('Search prospects by name or phone')).toHaveValue('Alice');
  });
});
