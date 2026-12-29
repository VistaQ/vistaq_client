import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import AdminGroups from '../../pages/AdminGroups';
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

describe('AdminGroups', () => {
  it('renders without crashing for admin', async () => {
    loginAs('admin');
    const { container } = renderWithProviders(<AdminGroups />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('populates the groups list with group names from test data', async () => {
    loginAs('admin');
    renderWithProviders(<AdminGroups />);

    await waitFor(() => {
      expect(screen.getByText('MDRT Stars')).toBeInTheDocument();
    });
    expect(screen.getByText('KPI Busters')).toBeInTheDocument();
    expect(screen.getByText('Power Rangers')).toBeInTheDocument();
  });

  it('filters groups when searching by name', async () => {
    loginAs('admin');
    renderWithProviders(<AdminGroups />);

    // Wait for groups to load
    await waitFor(() => {
      expect(screen.getByText('MDRT Stars')).toBeInTheDocument();
    });

    // Type "KPI" into the search input
    const searchInput = screen.getByPlaceholderText('Search groups...');
    fireEvent.change(searchInput, { target: { value: 'KPI' } });

    // KPI Busters should still be visible
    expect(screen.getByText('KPI Busters')).toBeInTheDocument();

    // Other groups should be filtered out
    expect(screen.queryByText('MDRT Stars')).not.toBeInTheDocument();
    expect(screen.queryByText('Power Rangers')).not.toBeInTheDocument();
  });

  it('shows the Create group button', async () => {
    loginAs('admin');
    renderWithProviders(<AdminGroups />);

    await waitFor(() => {
      expect(screen.getByText('Create group')).toBeInTheDocument();
    });
  });

  describe('editing a group', () => {
    const person = (id: string, name: string, role: string, group_id: string | null, managed_group_ids: string[] = []) =>
      ({ id, name, email: `${id}@test.com`, role, group_id, managed_group_ids, status: 'active' });

    /** Falcons has a leader, a trainer and one agent. Two more agents are in Eagles. */
    async function openFalcons({ leaderDeleted = false } = {}) {
      const saved: unknown[] = [];
      server.use(
        http.get('/api/groups', () => HttpResponse.json({ success: true, data: [
          { id: 'g1', name: 'Falcons', leader_id: 'lead', status: 'active' },
          { id: 'g2', name: 'Eagles', leader_id: null, status: 'active' },
        ] })),
        http.get('/api/users', () => HttpResponse.json({ success: true, data: [
          person('eve', 'Eve Tan', 'agent', 'g2'), person('fay', 'Fay Lim', 'agent', 'g2'),
          ...(leaderDeleted ? [] : [person('lead', 'Lee Leader', 'group_leader', 'g1')]), person('amy', 'Amy Agent', 'agent', 'g1'),
          person('tom', 'Tom Trainer', 'trainer', null, ['g1']),
        ] })),
        http.put('/api/groups/:id', async ({ request }) => { saved.push(await request.json()); return HttpResponse.json({ success: true, data: {} }); }),
      );
      loginAs('admin');
      renderWithProviders(<AdminGroups />);
      await userEvent.click(await screen.findByRole('button', { name: 'Edit Falcons' }));
      return { saved, dialog: within(screen.getByRole('dialog')) };
    }

    it('lists current members first, and says who would move from another group', async () => {
      const { dialog } = await openFalcons();
      const agents = within(dialog.getByRole('group', { name: /^Agents/ })).getAllByRole('checkbox');
      expect(agents[0]).toHaveAccessibleName(/Amy Agent/);
      expect(agents[0]).toBeChecked();
      expect(dialog.getByRole('checkbox', { name: /Eve Tan.*Currently in: Eagles/ })).not.toBeChecked();
    });

    it('does not save when Enter is pressed in a search box', async () => {
      const { saved, dialog } = await openFalcons();
      await userEvent.type(dialog.getByPlaceholderText('Search agents...'), 'eve{Enter}');
      expect(dialog.getByRole('checkbox', { name: /Eve Tan/ })).toBeInTheDocument();
      expect(dialog.queryByRole('checkbox', { name: /Fay Lim/ })).not.toBeInTheDocument();
      expect(saved).toEqual([]);
    });

    it('will not save an existing group without a leader', async () => {
      const { saved, dialog } = await openFalcons();
      await userEvent.selectOptions(dialog.getByLabelText('Group leader'), '');
      await userEvent.click(dialog.getByRole('button', { name: 'Save group' }));
      expect(dialog.getByRole('alert')).toHaveTextContent(/can't go back to having no leader/i);
      expect(saved).toEqual([]);
    });

    it('moves only the leader who was finally chosen', async () => {
      const { saved, dialog } = await openFalcons();
      await userEvent.selectOptions(dialog.getByLabelText('Group leader'), 'eve');
      await userEvent.selectOptions(dialog.getByLabelText('Group leader'), 'fay');
      await userEvent.click(dialog.getByRole('button', { name: 'Save group' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(saved).toEqual([{ name: 'Falcons', leader_id: 'fay', trainer_ids: ['tom'], member_ids: ['lead', 'amy', 'fay'] }]);
    });

    describe('whose leader was deleted', () => {
      it('saves its other details without the deleted person', async () => {
        const { saved, dialog } = await openFalcons({ leaderDeleted: true });
        expect(dialog.getByLabelText('Group leader')).toHaveDisplayValue('No leader');
        expect(dialog.getByLabelText('Group leader')).toHaveAccessibleDescription(/previous leader's account was deleted/i);

        await userEvent.click(dialog.getByRole('checkbox', { name: /Eve Tan/ }));
        await userEvent.click(dialog.getByRole('button', { name: 'Save group' }));

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(saved).toEqual([{ name: 'Falcons', trainer_ids: ['tom'], member_ids: ['amy', 'eve'] }]);
      });

      it('explains why a new leader is refused', async () => {
        const { dialog } = await openFalcons({ leaderDeleted: true });
        server.use(http.put('/api/groups/:id', () => HttpResponse.json({ success: false, message: 'User not found' }, { status: 404 })));

        await userEvent.selectOptions(dialog.getByLabelText('Group leader'), 'amy');
        await userEvent.click(dialog.getByRole('button', { name: 'Save group' }));

        expect(await dialog.findByRole('alert')).toHaveTextContent(/Choose "No leader" to save the rest/);
      });
    });
  });

  it('says the groups failed to load when the people in them did not', async () => {
    server.use(http.get('/api/users', () => HttpResponse.json({ message: 'boom' }, { status: 500 })));
    loginAs('admin');
    renderWithProviders(<AdminGroups />);

    expect(await screen.findByText("Groups didn't load")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create group' })).toBeDisabled();
  });
});
