import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import Group from '../../pages/Group';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import td from '../fixtures/testData.json';

function renderGroup(path = '/group') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <DataProvider>
          <Group />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

const period = { prospects: 40, appointments_set: 30, sales_meetings: 20, sales_noc: 10, sales_ace: 500000 };
const detail = {
  group_id: 'group-1',
  group_name: 'Harbour Collective',
  ytd: { ...period, agents_count: 1 },
  mtd: period,
  agents: [{
    agent_id: 'agent-1', agent_name: 'Farah Aziz',
    ytd_prospects: 40, ytd_appointments_set: 30, ytd_sales_meetings: 20, ytd_sales_noc: 10, ytd_sales_ace: 500000,
    mtd_prospects: 4, mtd_appointments_set: 3, mtd_sales_meetings: 2, mtd_sales_noc: 1, mtd_sales_ace: 50000,
  }],
};

describe('Group Performance Dashboard', () => {
  it('shows all groups for admin', async () => {
    loginAs('admin');
    renderGroup();
    await waitFor(() => {
      expect(screen.getByText(td.groups.mdrt_stars.name)).toBeInTheDocument();
      expect(screen.getByText(td.groups.kpi_busters.name)).toBeInTheDocument();
      expect(screen.getByText(td.groups.power_rangers.name)).toBeInTheDocument();
    });
  });

  it('shows all groups for master_trainer', async () => {
    loginAs('masterTrainer1');
    renderGroup();
    await waitFor(() => {
      expect(screen.getByText(td.groups.mdrt_stars.name)).toBeInTheDocument();
      expect(screen.getByText(td.groups.kpi_busters.name)).toBeInTheDocument();
      expect(screen.getByText(td.groups.power_rangers.name)).toBeInTheDocument();
    });
  });

  it('shows only managed group for trainer — not blank', async () => {
    // Previously broken: managedGroupIds filter returned empty array
    loginAs('mdrt_stars_trainer');
    renderGroup();
    await waitFor(() => {
      expect(screen.getByText(td.groups.mdrt_stars.name)).toBeInTheDocument();
      // Should NOT show groups the trainer doesn't manage
      expect(screen.queryByText(td.groups.kpi_busters.name)).not.toBeInTheDocument();
      expect(screen.queryByText(td.groups.power_rangers.name)).not.toBeInTheDocument();
    });
  });

  it('does not report a failure when there are simply no prospects', async () => {
    loginAs('admin');
    server.use(http.get('/api/prospects', () => HttpResponse.json({ data: [] })));

    renderGroup();

    expect(await screen.findByText(td.groups.mdrt_stars.name)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/could not be loaded|didn't load/)).not.toBeInTheDocument());
  });

  it('says so and offers a retry when the group figures fail to load', async () => {
    loginAs('admin');
    server.use(http.get('/api/groups/stats', () => new HttpResponse(null, { status: 500 })));

    renderGroup();

    expect(await screen.findByRole('alert')).toHaveTextContent("Group figures didn't load");
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows an error instead of zeros when one group fails, and loads it on retry', async () => {
    loginAs('admin');
    server.use(http.get('/api/groups/:groupId/stats', () => new HttpResponse(null, { status: 500 }), { once: true }));
    renderGroup(`/group?g=${detail.group_id}`);
    expect(await screen.findByRole('alert')).toHaveTextContent("This group's figures didn't load");
    expect(screen.queryByText('0')).not.toBeInTheDocument();

    server.use(http.get('/api/groups/:groupId/stats', () => HttpResponse.json({ data: detail })));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: detail.group_name })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('waits for the figures before saying an agent was not found', async () => {
    loginAs('admin');
    let asked = false;
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    server.use(http.get('/api/groups/:groupId/stats', async () => { asked = true; await held; return HttpResponse.json({ data: detail }); }));

    renderGroup(`/group?g=${detail.group_id}&agent=agent-1`);
    await waitFor(() => expect(asked).toBe(true));

    expect(screen.queryByText('Agent not found')).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('heading', { name: 'Farah Aziz' })).toBeInTheDocument();
  });
});
