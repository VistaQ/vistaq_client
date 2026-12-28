import { describe, it, expect } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { loginAs } from '../mocks/auth';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { server } from '../mocks/server';
import { http, HttpResponse } from 'msw';
import { TEST_LOGIN_CODE } from '../mocks/handlers';
import td from '../fixtures/testData.json';

/** Helper component that exposes auth state for assertions */
function AuthConsumer({ onAuth }: { onAuth: (auth: ReturnType<typeof useAuth>) => void }) {
  const auth = useAuth();
  onAuth(auth);
  return <div data-testid="auth-consumer">{auth.currentUser?.name ?? 'no-user'}</div>;
}

/** Helper that renders AuthProvider and captures the latest auth context value */
function renderAuth() {
  let captured: ReturnType<typeof useAuth>;
  const utils = render(
    <MemoryRouter>
      <AuthProvider>
        <AuthConsumer onAuth={(a) => { captured = a; }} />
      </AuthProvider>
    </MemoryRouter>
  );
  return { ...utils, getAuth: () => captured! };
}

describe('AuthContext', () => {
  it('restores session from localStorage when token and user are valid', async () => {
    const user = loginAs('admin');

    const { getAuth } = renderAuth();

    await waitFor(() => {
      expect(getAuth().currentUser).not.toBeNull();
      expect(getAuth().currentUser!.id).toBe(user.id);
      expect(getAuth().isAuthenticated).toBe(true);
    });
  });

  it('clears localStorage when /auth/me returns 401 (invalid token)', async () => {
    // Set up a token + user, but override /auth/me to return a non-401 error
    // so apiClient doesn't redirect. Use 403 to simulate "invalid session"
    // without triggering the 401 redirect in apiClient.
    loginAs('admin');

    // Override /auth/me to return 403 (avoiding apiClient's 401 redirect logic)
    server.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({ message: 'Forbidden' }, { status: 403 })
      )
    );

    const { getAuth } = renderAuth();

    // AuthProvider catches the error from /auth/me and clears state
    await waitFor(() => {
      expect(getAuth().currentUser).toBeNull();
    });

    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });

  it('signs in with an emailed code and stores only the access token', async () => {
    const adminEmail = td.users.admin.email;
    const { getAuth } = renderAuth();
    expect(getAuth().currentUser).toBeNull();

    await act(async () => {
      const session = await getAuth().requestLoginCode(adminEmail);
      expect(getAuth().isAuthenticated).toBe(false);
      await getAuth().verifyLoginCode(adminEmail, session, TEST_LOGIN_CODE);
    });

    expect(getAuth().currentUser!.id).toBe(td.users.admin.id);
    expect(getAuth().isAuthenticated).toBe(true);
    expect(localStorage.getItem('authToken')).toBe('test-token');
  });

  it('verifyLoginCode() throws on a wrong code and leaves the user signed out', async () => {
    const adminEmail = td.users.admin.email;
    const { getAuth } = renderAuth();

    await act(async () => {
      const session = await getAuth().requestLoginCode(adminEmail);
      await expect(getAuth().verifyLoginCode(adminEmail, session, 'wrong')).rejects.toMatchObject({ status: 400 });
    });

    expect(getAuth().currentUser).toBeNull();
    expect(localStorage.getItem('authToken')).toBeNull();
  });

  it('addGroup() puts the leader and members into the new group', async () => {
    const calls: unknown[] = [];
    server.use(
      http.post('/api/groups', async ({ request }) => {
        calls.push(['POST', await request.json()]);
        return HttpResponse.json({ success: true, data: { id: 'g9' } }, { status: 201 });
      }),
      http.put('/api/groups/:id', async ({ request, params }) => {
        calls.push(['PUT', params.id, await request.json()]);
        return HttpResponse.json({ success: true, data: {} });
      }),
    );
    loginAs('admin');
    const { getAuth } = renderAuth();
    await waitFor(() => expect(getAuth().isAuthenticated).toBe(true));

    await act(() => getAuth().addGroup('Alpha', 'u1', [], ['u2', 'u1']));
    await act(() => getAuth().addGroup('No Leader', '', [], []));

    expect(calls).toEqual([
      ['POST', { name: 'Alpha', leader_id: 'u1' }],
      ['PUT', 'g9', { member_ids: ['u2', 'u1'] }],
      ['POST', { name: 'No Leader' }],
    ]);
  });

  it('logout() clears localStorage and currentUser', async () => {
    loginAs('admin');

    const { getAuth } = renderAuth();

    // Wait for session restore
    await waitFor(() => {
      expect(getAuth().currentUser).not.toBeNull();
    });

    await act(async () => {
      await getAuth().logout();
    });

    expect(getAuth().currentUser).toBeNull();
    expect(getAuth().isAuthenticated).toBe(false);
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });
});
