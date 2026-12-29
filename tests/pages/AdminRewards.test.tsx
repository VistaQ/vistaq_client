import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import { AuthProvider } from '../../context/AuthContext';
import AdminRewards from '../../pages/AdminRewards';

function renderAdminRewards() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <AdminRewards />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('AdminRewards — role guard', () => {
  it('renders nothing for a non-admin user (agent)', async () => {
    loginAs('mdrt_stars_agent');
    const { container } = renderAdminRewards();
    // Component returns null for non-admin — container should be empty
    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });

  it('renders nothing for a trainer', async () => {
    loginAs('mdrt_stars_trainer');
    const { container } = renderAdminRewards();
    await waitFor(() => {
      expect(container.firstChild).toBeNull();
    });
  });
});

describe('AdminRewards — renders for admin', () => {
  it('shows the "Rewards System Configuration" heading', async () => {
    loginAs('admin');
    renderAdminRewards();
    await waitFor(() => {
      expect(screen.getByText('Rewards System Configuration')).toBeInTheDocument();
    });
  });

  it('shows the "Point values per action" section', async () => {
    loginAs('admin');
    renderAdminRewards();
    await waitFor(() => {
      expect(screen.getByText('Point values per action')).toBeInTheDocument();
    });
  });

  it('shows Prospect management, Sales completion, and Personal development sub-sections', async () => {
    loginAs('admin');
    renderAdminRewards();
    await waitFor(() => {
      expect(screen.getByText('Prospect management')).toBeInTheDocument();
      expect(screen.getByText('Sales completion')).toBeInTheDocument();
      expect(screen.getByText('Personal development')).toBeInTheDocument();
    });
  });

  it('loads point config values from the API (prospect_created = 10)', async () => {
    loginAs('admin');
    renderAdminRewards();
    // Wait for loading to finish and inputs to appear
    await waitFor(() => {
      // The MSW handler returns prospect_created: 10 which maps to prospectBasicInfo
      const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
      const values = inputs.map(i => Number(i.value));
      expect(values).toContain(10);
    });
  });

  it('has Save Points button disabled before any changes are made', async () => {
    loginAs('admin');
    renderAdminRewards();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save points/i })).toBeDisabled();
    });
  });
});

describe('AdminRewards — saving', () => {
  async function changeSeminarTo(points: string) {
    loginAs('admin');
    renderAdminRewards();
    const seminar = await screen.findByRole('spinbutton', { name: 'Seminar' });
    await userEvent.clear(seminar);
    if (points) await userEvent.type(seminar, points);
    await userEvent.click(screen.getByRole('button', { name: /save points/i }));
    return seminar;
  }

  it('sends only the value that changed', async () => {
    const sent: unknown[] = [];
    server.use(http.put('/api/point-configs/:activity', async ({ request, params }) => {
      sent.push([params.activity, await request.json()]);
      return HttpResponse.json({ success: true });
    }));
    await changeSeminarTo('40');
    await waitFor(() => expect(screen.getByRole('button', { name: /save points/i })).toBeDisabled());
    expect(sent).toEqual([['coaching_seminar_attended', { points: 40 }]]);
  });

  it('keeps what was typed when saving fails, so it can be tried again', async () => {
    server.use(http.put('/api/point-configs/:activity', () => HttpResponse.json({ message: 'boom' }, { status: 500 })));
    const seminar = await changeSeminarTo('40');
    expect(await screen.findByRole('alert')).toHaveTextContent(/failed to save/i);
    expect(seminar).toHaveValue(40);
    expect(screen.getByRole('button', { name: /save points/i })).toBeEnabled();
  });

  it('does not send an empty value', async () => {
    const sent: unknown[] = [];
    server.use(http.put('/api/point-configs/:activity', () => { sent.push(1); return HttpResponse.json({ success: true }); }));
    await changeSeminarTo('');
    expect(screen.getByRole('alert')).toHaveTextContent(/whole numbers of 1 or more/i);
    expect(sent).toEqual([]);
  });
});

describe('AdminRewards — removed sections', () => {
  it('does NOT render the "Badge Tiers (Milestones)" section', async () => {
    loginAs('admin');
    renderAdminRewards();
    await waitFor(() => {
      expect(screen.getByText('Rewards System Configuration')).toBeInTheDocument();
    });
    expect(screen.queryByText(/badge tiers/i)).toBeNull();
    expect(screen.queryByText(/milestones/i)).toBeNull();
  });
});
