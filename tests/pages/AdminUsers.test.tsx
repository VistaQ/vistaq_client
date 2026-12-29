import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import td from '../fixtures/testData.json';
import AdminUsers from '../../pages/AdminUsers';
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

describe('AdminUsers', () => {
  it('renders without crashing for admin', async () => {
    loginAs('admin');
    const { container } = renderWithProviders(<AdminUsers />);
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('populates the users table with user names from test data', async () => {
    loginAs('admin');
    renderWithProviders(<AdminUsers />);

    await waitFor(() => {
      expect(screen.getByText('Mylene Predovic')).toBeInTheDocument();
    });
    expect(screen.getByText('Marty Schultz')).toBeInTheDocument();
  });

  it('filters users when searching by name', async () => {
    loginAs('admin');
    renderWithProviders(<AdminUsers />);

    // Wait for users to load
    await waitFor(() => {
      expect(screen.getByText('Marty Schultz')).toBeInTheDocument();
    });

    // Type "Marty" into the search input
    const searchInput = screen.getByPlaceholderText('Search users...');
    fireEvent.change(searchInput, { target: { value: 'Marty' } });

    // Marty Schultz should still be visible
    expect(screen.getByText('Marty Schultz')).toBeInTheDocument();

    // Other users should be filtered out
    expect(screen.queryByText('Mylene Predovic')).not.toBeInTheDocument();
    expect(screen.queryByText('Byron Douglas')).not.toBeInTheDocument();
  });

  it('shows the Add user button', async () => {
    loginAs('admin');
    renderWithProviders(<AdminUsers />);

    await waitFor(() => {
      expect(screen.getByText('Add user')).toBeInTheDocument();
    });
  });

  describe('adding a user', () => {
    async function openAddUser() {
      loginAs('admin');
      renderWithProviders(<AdminUsers />);
      await userEvent.click(await screen.findByRole('button', { name: 'Add user' }));
      const dialog = within(screen.getByRole('dialog'));
      const [name, email, agentCode] = dialog.getAllByRole('textbox');
      await userEvent.type(name, 'Nur Aina');
      await userEvent.type(email, 'aina@test.com');
      return { dialog, agentCode };
    }

    it('creates an agent without a password', async () => {
      let sent: unknown;
      server.use(http.post('/api/users', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ success: true, data: { id: 'u1' } }, { status: 201 });
      }));
      const { dialog, agentCode } = await openAddUser();
      await userEvent.type(agentCode, 'AG009');
      await userEvent.click(dialog.getByRole('button', { name: /save user/i }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(sent).toEqual({ name: 'Nur Aina', email: 'aina@test.com', role: 'agent', agentCode: 'AG009' });
    });

    it('keeps the form open and shows why the API refused the user', async () => {
      server.use(http.post('/api/users', () => HttpResponse.json({ message: 'Invalid or already used agent code' }, { status: 400 })));
      const { dialog, agentCode } = await openAddUser();
      await userEvent.type(agentCode, 'USED1');
      await userEvent.click(dialog.getByRole('button', { name: /save user/i }));

      expect(await dialog.findByRole('alert')).toHaveTextContent('Invalid or already used agent code');
    });

    it('does not offer Group Leader, which only Group Management can set', async () => {
      const { dialog } = await openAddUser();
      expect(dialog.getByRole('option', { name: 'Agent' })).toBeInTheDocument();
      expect(dialog.queryByRole('option', { name: 'Group Leader' })).not.toBeInTheDocument();
    });

    it('asks for the agent code before sending a new agent', async () => {
      const { dialog } = await openAddUser();
      await userEvent.click(dialog.getByRole('button', { name: /save user/i }));
      expect(await dialog.findByRole('alert')).toHaveTextContent(/enter an agent code/i);
    });
  });

  it('leaves the role out when editing a group leader without changing it', async () => {
    let sent: unknown;
    server.use(http.put('/api/users/:id', async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ success: true, data: {} });
    }));
    loginAs('admin');
    renderWithProviders(<AdminUsers />);
    const leader = td.users.mdrt_stars_leader;
    const row = (await screen.findByText(leader.email)).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: `Actions for ${leader.name}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByRole('combobox')).toHaveDisplayValue('Group Leader');
    await userEvent.type(dialog.getAllByRole('textbox')[0], ' Jr');
    await userEvent.click(dialog.getByRole('button', { name: /save user/i }));

    await waitFor(() => expect(sent).toEqual({ name: `${leader.name} Jr`, email: leader.email }));
  });

  it('says the users failed to load, and loads them on retry', async () => {
    server.use(http.get('/api/users', () => HttpResponse.json({ message: 'boom' }, { status: 500 }), { once: true }));
    loginAs('admin');
    renderWithProviders(<AdminUsers />);

    expect(await screen.findByText("Users didn't load")).toBeInTheDocument();
    expect(screen.queryByText(/no users/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Marty Schultz')).toBeInTheDocument();
    expect(screen.queryByText("Users didn't load")).not.toBeInTheDocument();
  });

  it('counts the groups a trainer manages', async () => {
    const trainer = { id: 't9', name: 'Marta Fernandez', email: 'marta@test.com', role: 'trainer', status: 'active', managed_group_ids: ['g1', 'g2'] };
    server.use(http.get('/api/users', () => HttpResponse.json({ success: true, data: [trainer] })));
    loginAs('admin');
    renderWithProviders(<AdminUsers />);

    const row = (await screen.findByText('Marta Fernandez')).closest('tr')!;
    expect(within(row).getByText('Manages 2 groups')).toBeInTheDocument();
  });
});
