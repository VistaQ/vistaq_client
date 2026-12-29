import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import Notifications from '../../pages/Notifications';
import { NotificationProvider } from '../../context/NotificationContext';

// Two of the sample notifications: neither leads to another page.
const FROM_BELL = { id: 'n11', title: 'Scheduled Maintenance Completed' };
const OTHER = 'New Feature: In-App Notifications';

function renderPage(state?: object) {
  loginAs('admin');
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/notifications', state }]}>
      <NotificationProvider>
        <Routes>
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/coaching" element={<p>Coaching page</p>} />
        </Routes>
      </NotificationProvider>
    </MemoryRouter>
  );
}

describe('Notifications', () => {
  it('marks a notification as read and goes to the page it is about', async () => {
    const unread = { name: /^unread:\s*coaching session starting soon/i };
    const { unmount } = renderPage();
    await userEvent.click(await screen.findByRole('button', unread));
    expect(await screen.findByText('Coaching page')).toBeInTheDocument();
    unmount();

    renderPage();
    expect(await screen.findByRole('button', { name: /^coaching session starting soon/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', unread)).toBeNull();
  });

  it('opens a notification without a page of its own in a dialog', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(OTHER) }));

    expect(await screen.findByRole('dialog', { name: OTHER })).toBeInTheDocument();
  });

  it('keeps a notification opened from the bell closed once it has been closed', async () => {
    renderPage({ openId: FROM_BELL.id });
    expect(await screen.findByRole('dialog', { name: FROM_BELL.title })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: /mark all as read/i }));

    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows only unread ones under Unread, and says when there are none', async () => {
    renderPage();
    await screen.findByText(OTHER);
    await userEvent.click(screen.getByRole('radio', { name: 'Unread' }));
    expect(screen.queryByText(OTHER)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /mark all as read/i }));

    expect(await screen.findByText('No unread notifications')).toBeInTheDocument();
  });
});
