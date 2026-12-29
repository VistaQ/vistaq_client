import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { APP_VERSION } from '../constants/tokens';
import { loginAs } from './mocks/auth';

type UserKey = Parameters<typeof loginAs>[0];

function openApp(userKey: UserKey, path: string) {
  const user = loginAs(userKey);
  // Neither the news nor the daily briefing should cover the page.
  localStorage.setItem(`whatsNew_v${APP_VERSION}_${user.id}`, '1');
  sessionStorage.setItem(`welcomeShown_${user.id}`, '1');
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

describe('App', () => {
  beforeEach(() => {
    sessionStorage.clear();
    // The menu sits open beside the page only on a wide screen, and jsdom has no matchMedia.
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it.each<[string, UserKey]>([
    ['trainer', 'mdrt_stars_trainer'],
    ['master trainer', 'masterTrainer1'],
  ])('lets a %s open Prospects from the menu', async (_role, userKey) => {
    openApp(userKey, '/tutorials');

    const menu = await screen.findByRole('navigation', { name: 'Main' });
    await userEvent.click(within(menu).getByRole('link', { name: 'Prospects' }));

    expect(await screen.findByRole('heading', { level: 1, name: /prospects/i })).toBeInTheDocument();
  });

  it.each<[string, UserKey]>([
    ['agent', 'mdrt_stars_agent'],
    ['group leader', 'mdrt_stars_leader'],
    ['trainer', 'mdrt_stars_trainer'],
    ['master trainer', 'masterTrainer1'],
  ])('sends the %s who opens /import to the dashboard', async (_role, userKey) => {
    openApp(userKey, '/import');

    const menu = await screen.findByRole('navigation', { name: 'Main' });

    expect(await within(menu).findByRole('link', { name: 'Dashboard', current: 'page' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Import Data' })).not.toBeInTheDocument();
  });

  it('sends an old /notifications link to the dashboard', async () => {
    openApp('mdrt_stars_agent', '/notifications');

    const menu = await screen.findByRole('navigation', { name: 'Main' });

    expect(await within(menu).findByRole('link', { name: 'Dashboard', current: 'page' })).toBeInTheDocument();
  });

  it('opens /import for an admin', async () => {
    openApp('admin', '/import');

    expect(await screen.findByRole('heading', { name: 'Import Data' })).toBeInTheDocument();
  });
});
