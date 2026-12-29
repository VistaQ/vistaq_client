import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import Profile from '../../pages/Profile';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import td from '../fixtures/testData.json';

function renderProfile() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <Profile />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Profile', () => {
  it('renders without crashing for agent role', async () => {
    loginAs('mdrt_stars_agent');
    const { container } = renderProfile();
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('renders without crashing for group_leader role', async () => {
    loginAs('mdrt_stars_leader');
    const { container } = renderProfile();
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('renders without crashing for trainer role', async () => {
    loginAs('mdrt_stars_trainer');
    const { container } = renderProfile();
    await waitFor(() => {
      expect(container.firstChild).not.toBeNull();
    });
  });

  it('displays current user name in the form', async () => {
    loginAs('mdrt_stars_agent');
    renderProfile();
    await waitFor(() => {
      const nameInput = screen.getByDisplayValue(td.users.mdrt_stars_agent.name!);
      expect(nameInput).toBeInTheDocument();
    });
  });

  it('displays group name correctly for a group leader', async () => {
    // Use group_leader role because the MSW handler returns the agent's group
    // for group_leader but returns [] for plain agents (matching RLS scoping)
    loginAs('mdrt_stars_leader');
    renderProfile();
    await waitFor(() => {
      const groupInput = screen.getByDisplayValue(td.groups.mdrt_stars.name);
      expect(groupInput).toBeInTheDocument();
    }, { timeout: 3000 });
    // Ensure it is not showing "undefined" or empty
    expect(screen.queryByDisplayValue('undefined')).not.toBeInTheDocument();
  });

  it('has agent code field as read-only', async () => {
    loginAs('mdrt_stars_agent');
    renderProfile();
    await waitFor(() => {
      const agentCodeInput = screen.getByDisplayValue(td.users.mdrt_stars_agent.agentCode!);
      expect(agentCodeInput).toBeInTheDocument();
      expect(agentCodeInput).toHaveAttribute('readOnly');
    });
  });

  it('has no password section', async () => {
    loginAs('mdrt_stars_agent');
    renderProfile();
    await screen.findByDisplayValue(td.users.mdrt_stars_agent.email);
    expect(screen.queryByText(/password/i)).not.toBeInTheDocument();
  });

  it('says the group did not load instead of calling the user unassigned', async () => {
    server.use(http.get('/api/groups', () => HttpResponse.json({ message: 'x' }, { status: 500 })));
    loginAs('mdrt_stars_leader');
    renderProfile();
    expect(await screen.findByText(/your group didn't load/i)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Unassigned')).not.toBeInTheDocument();
  });

  it('keeps an unsaved name when the tab regains focus and the user is fetched again', async () => {
    loginAs('mdrt_stars_agent');
    renderProfile();
    const name = await screen.findByLabelText('Full name');
    await waitFor(() => expect(name).toHaveValue(td.users.mdrt_stars_agent.name));
    await userEvent.clear(name);
    await userEvent.type(name, 'Half typed');

    let refetched = false;
    server.events.on('response:mocked', ({ request }) => { if (request.url.endsWith('/auth/me')) refetched = true; });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(refetched).toBe(true));
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(name).toHaveValue('Half typed');
  });
});
