import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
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

/** Answers that say nothing about the sign-in itself. */
const FAILURES: [string, () => Response][] = [
  ['no connection', () => HttpResponse.error()],
  ['a server error', () => HttpResponse.json({ message: 'boom' }, { status: 500 })],
  ['maintenance', () => HttpResponse.json({ message: 'System under maintenance' }, { status: 503 })],
  ['too many requests', () => HttpResponse.json({ message: 'Too Many Requests' }, { status: 429 })],
  ['a refusal that is not about the account', () => HttpResponse.json({ message: 'Forbidden' }, { status: 403 })],
  ['an answer that is not from the API', () => new HttpResponse('<html></html>', { status: 200 })],
];
const REJECTIONS: [string, () => Response][] = [
  ['the sign-in is no longer valid', () => HttpResponse.json({ message: 'Unauthorized' }, { status: 401 })],
  ['the account is deactivated', () => HttpResponse.json({ message: 'Account is inactive' }, { status: 403 })],
];

const signInCheck = (answer: () => Response, once = false) => server.use(http.get('/api/auth/me', answer, { once }));
const returnToTab = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });

function expectSignedOut(auth: ReturnType<typeof useAuth>) {
  expect(auth.isAuthenticated).toBe(false);
  expect(localStorage.getItem('authToken')).toBeNull();
  expect(localStorage.getItem('authUser')).toBeNull();
}

describe('AuthContext — checking the sign-in when the app opens', () => {
  it.each(FAILURES)('keeps the person signed in on %s', async (_, answer) => {
    const user = loginAs('admin');
    signInCheck(answer);
    const { getAuth } = renderAuth();

    // The page appears once the check is over.
    expect(await screen.findByTestId('auth-consumer')).toHaveTextContent(user.name);
    expect(getAuth().sessionModalState).toBeNull();
    expect(localStorage.getItem('authToken')).toBe('test-token');
    expect(JSON.parse(localStorage.getItem('authUser')!).id).toBe(user.id);
  });

  it.each(REJECTIONS)('signs the person out when %s', async (_, answer) => {
    loginAs('admin');
    signInCheck(answer);
    const { getAuth } = renderAuth();

    expect(await screen.findByTestId('auth-consumer')).toHaveTextContent('no-user');
    expectSignedOut(getAuth());
  });
});

describe('AuthContext — checking the sign-in on returning to the tab', () => {
  it.each(FAILURES)('keeps the person signed in on %s, and checks again next time', async (_, answer) => {
    const user = loginAs('admin');
    const { getAuth } = renderAuth();
    expect(await screen.findByTestId('auth-consumer')).toHaveTextContent(user.name);

    // The second check only happens when the first one left the sign-in alone.
    signInCheck(() => HttpResponse.json({ data: { ...user, name: 'Renamed Since' } }));
    signInCheck(answer, true);
    await returnToTab();
    await returnToTab();

    await waitFor(() => expect(screen.getByTestId('auth-consumer')).toHaveTextContent('Renamed Since'));
    expect(getAuth().sessionModalState).toBeNull();
    expect(localStorage.getItem('authToken')).toBe('test-token');
  });

  it.each(REJECTIONS)('ends the session when %s', async (_, answer) => {
    const user = loginAs('admin');
    const { getAuth } = renderAuth();
    expect(await screen.findByTestId('auth-consumer')).toHaveTextContent(user.name);

    signInCheck(answer);
    await returnToTab();

    await waitFor(() => expect(getAuth().sessionModalState).toBe('expired'));
    expectSignedOut(getAuth());
  });
});
