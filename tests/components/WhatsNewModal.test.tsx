import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../../App';
import { loginAs } from '../mocks/auth';

const open = () => render(<MemoryRouter initialEntries={['/tutorials']}><App /></MemoryRouter>);
const news = () => screen.findByRole('dialog', { name: /What's new in VistaQ/ });

describe("What's new", () => {
  beforeEach(() => {
    localStorage.clear();
    // jsdom has no matchMedia. The sidebar asks it whether this is a phone.
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows this release once to people who closed the one for 3.0', async () => {
    const agent = loginAs('mdrt_stars_agent');
    localStorage.setItem(`whatsNew_v3.0_${agent.id}`, '1');
    sessionStorage.setItem(`welcomeShown_${agent.id}`, '1'); // the daily briefing would open next
    const { unmount } = open();

    const dialog = within(await news());
    expect(dialog.getByText('Sign in with an emailed code')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByText('Sign in with an emailed code')).not.toBeInTheDocument());

    unmount();
    open();
    await screen.findByRole('heading', { level: 1, name: 'Tutorials' });
    expect(screen.queryByText('Sign in with an emailed code')).not.toBeInTheDocument();
  });

  it('tells people about public events only when they can choose', async () => {
    loginAs('mdrt_stars_agent');
    const { unmount } = open();
    await news();
    expect(screen.queryByText('Public or private events')).not.toBeInTheDocument();
    unmount();

    loginAs('mdrt_stars_trainer');
    open();
    expect(await screen.findByText('Public or private events')).toBeInTheDocument();
  });
});
