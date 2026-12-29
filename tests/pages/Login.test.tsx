import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { server } from '../mocks/server';
import { TEST_LOGIN_CODE } from '../mocks/handlers';
import { AuthProvider } from '../../context/AuthContext';
import Login from '../../pages/Login';
import td from '../fixtures/testData.json';import { APP_VERSION } from '../../constants/tokens';


const AGENT_EMAIL = td.users.mdrt_stars_agent.email;

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<p>Dashboard page</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

async function requestCode(email = AGENT_EMAIL) {
  await userEvent.type(await screen.findByLabelText(/email address/i), email);
  await userEvent.click(screen.getByRole('button', { name: /email me a code/i }));
}

async function enterCode(code: string) {
  await userEvent.type(await screen.findByLabelText(/sign-in code/i), code);
  await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }));
}

const loginAnswers = (status: number, message = 'x') =>
  server.use(http.post('/api/auth/login', () => HttpResponse.json({ message }, { status })));
const verifyAnswers = (status: number, message = 'x') =>
  server.use(http.post('/api/auth/login/verify', () => HttpResponse.json({ message }, { status })));

describe('Login — email step', () => {
  it('asks for an email and no password', async () => {
    renderLogin();
    expect(await screen.findByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /forgot/i })).not.toBeInTheDocument();
  });

  it('shows the version and the register and support links', async () => {
    renderLogin();
    expect(await screen.findByText(`Version ${APP_VERSION}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /register as a new agent/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toBeInTheDocument();
  });

  it('shows a connection error when the network fails', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.error()));
    renderLogin();
    await requestCode();
    expect(await screen.findByText('Connection error')).toBeInTheDocument();
  });

  it('says there were too many attempts on 429', async () => {
    loginAnswers(429);
    renderLogin();
    await requestCode();
    expect(await screen.findByText(/too many sign-in attempts/i)).toBeInTheDocument();
  });

  it('clears the error when the user edits the email', async () => {
    loginAnswers(400);
    renderLogin();
    await requestCode();
    await screen.findByText('Sign-in failed');
    await userEvent.type(screen.getByLabelText(/email address/i), 'x');
    expect(screen.queryByText('Sign-in failed')).not.toBeInTheDocument();
  });
});

describe('Login — code step', () => {
  it('signs in with the emailed code, ignoring spaces pasted around it', async () => {
    renderLogin();
    await requestCode();
    await enterCode(` ${TEST_LOGIN_CODE} `);
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('treats an unknown email like any other, without saying the account does not exist', async () => {
    renderLogin();
    await requestCode('nobody@example.com');
    expect(await screen.findByLabelText(/sign-in code/i)).toBeInTheDocument();
    expect(screen.queryByText(/no account/i)).not.toBeInTheDocument();
  });

  it('keeps the user on the code step after a wrong code', async () => {
    renderLogin();
    await requestCode();
    await enterCode('nope');
    expect(await screen.findByText(/wrong or has expired/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/sign-in code/i)).toBeInTheDocument();
  });

  it('pauses signing in and resending after five wrong codes', async () => {
    renderLogin();
    await requestCode();
    for (let i = 0; i < 4; i++) {
      await enterCode('no');
      await screen.findByText(/wrong or has expired/i);
    }
    expect(screen.getByRole('button', { name: /send a new code/i })).toBeEnabled();

    await enterCode('no');
    expect(await screen.findByText(/too many wrong codes/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send a new code/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeDisabled();
  });

  it('tells a deactivated user their account is inactive', async () => {
    verifyAnswers(403, 'Account is inactive');
    renderLogin();
    await requestCode();
    await enterCode(TEST_LOGIN_CODE);
    expect(await screen.findByText(/has been deactivated/i)).toBeInTheDocument();
  });

  it('sends a new code and verifies with the new session', async () => {
    let sends = 0;
    let verifiedWith: unknown;
    server.use(
      http.post('/api/auth/login', () => HttpResponse.json({ success: true, data: { session: `session-${++sends}` } })),
      http.post('/api/auth/login/verify', async ({ request }) => {
        verifiedWith = await request.json();
        return HttpResponse.json({ message: 'x' }, { status: 400 });
      }),
    );
    renderLogin();
    await requestCode();
    await userEvent.click(await screen.findByRole('button', { name: /send a new code/i }));
    await screen.findByText(/a new code is on its way/i);
    await enterCode('123');
    await waitFor(() => expect(verifiedWith).toEqual({ email: AGENT_EMAIL, session: 'session-2', code: '123' }));
  });

  it('goes back to the email step with the address still filled in', async () => {
    renderLogin();
    await requestCode();
    await userEvent.click(await screen.findByRole('button', { name: /use a different email/i }));
    expect(await screen.findByLabelText(/email address/i)).toHaveValue(AGENT_EMAIL);
  });
});
