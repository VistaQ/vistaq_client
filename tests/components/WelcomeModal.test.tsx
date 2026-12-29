import { beforeEach, describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { server } from '../mocks/server';
import WelcomeModal from '../../components/WelcomeModal';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import { APP_VERSION } from '../../constants/tokens';
import td from '../fixtures/testData.json';

const agent = td.users.mdrt_stars_agent;

const prospect = (id: string, current_stage: string, sales_outcome: string | null = null) => ({
  id, agent_id: agent.id, prospect_name: id, current_stage, sales_outcome,
  prospect_entered_at: new Date().toISOString(), appointment_date: null,
});

async function openBriefing() {
  render(
    <MemoryRouter>
      <AuthProvider>
        <DataProvider>
          <WelcomeModal />
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
  return within(await screen.findByRole('dialog'));
}

describe('Daily briefing', () => {
  beforeEach(() => {
    sessionStorage.clear();
    loginAs('mdrt_stars_agent');
    localStorage.setItem(`whatsNew_v${APP_VERSION}_${agent.id}`, '1');
  });

  it('shows dashes, not zeros or "no prospects yet", when the prospects fail to load', async () => {
    server.use(http.get('/api/prospects', () => HttpResponse.json({ message: 'x' }, { status: 500 })));
    const dialog = await openBriefing();
    expect(await dialog.findByText("Your prospects didn't load")).toBeInTheDocument();
    expect(dialog.getAllByText('not available')).toHaveLength(4);
    expect(dialog.queryByText('0')).not.toBeInTheDocument();
    expect(dialog.queryByText('Build your prospect pipeline')).not.toBeInTheDocument();
  });

  it('counts only undecided sales as open', async () => {
    server.use(http.get('/api/prospects', () => HttpResponse.json({ success: true, data: [
      prospect('a', 'sales', 'successful'), prospect('b', 'sales', 'unsuccessful'), prospect('c', 'sales', 'kiv'), prospect('d', 'sales'),
    ] })));
    const dialog = await openBriefing();
    expect(await dialog.findByText('Close 2 open sales meetings')).toBeInTheDocument();
  });

  it('stays away until What\'s New has been closed', async () => {
    localStorage.clear();
    loginAs('mdrt_stars_agent');
    render(<MemoryRouter><AuthProvider><DataProvider><WelcomeModal /><p>Page</p></DataProvider></AuthProvider></MemoryRouter>);
    await screen.findByText('Page');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
