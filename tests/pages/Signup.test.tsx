import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { server } from '../mocks/server';
import Signup from '../../pages/Signup';
import Login from '../../pages/Login';
import { AuthProvider } from '../../context/AuthContext';

function renderSignup() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <Signup />
      </AuthProvider>
    </MemoryRouter>
  );
}

async function agreeToTerms() {
  const checkbox = screen.getByRole('checkbox');
  await userEvent.click(checkbox);
}

describe('Signup — form renders', () => {
  it('renders the registration form', async () => {
    renderSignup();
    await waitFor(() => {
      expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /register account/i })).toBeInTheDocument();
  });

  it('submit button is disabled until PDPA checkbox is checked', async () => {
    renderSignup();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /register account/i })).toBeInTheDocument();
    });
    const submitBtn = screen.getByRole('button', { name: /register account/i });
    expect(submitBtn).toBeDisabled();

    await agreeToTerms();
    expect(submitBtn).not.toBeDisabled();
  });
});

describe('Signup — field validation', () => {
  it('shows all required field errors when submitting empty form', async () => {
    renderSignup();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /register account/i })).toBeInTheDocument();
    });
    await agreeToTerms();
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));

    await waitFor(() => {
      expect(screen.getByText(/full name must be at least 2 characters/i)).toBeInTheDocument();
      expect(screen.getByText(/agent code is required/i)).toBeInTheDocument();
      expect(screen.getByText(/please enter a valid email/i)).toBeInTheDocument();
      expect(screen.getByText(/please select a group/i)).toBeInTheDocument();
      expect(screen.getByText(/location is required/i)).toBeInTheDocument();
    });
  });

  it('name with 1 character triggers name error', async () => {
    renderSignup();
    await waitFor(() => expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument());
    await agreeToTerms();
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'A');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
    await waitFor(() => {
      expect(screen.getByText(/full name must be at least 2 characters/i)).toBeInTheDocument();
    });
  });

  it('blank email triggers email validation error', async () => {
    // Leave email blank — empty string fails EMAIL_REGEX without triggering
    // browser HTML5 form validation (which blocks submit for invalid-format strings)
    renderSignup();
    await waitFor(() => expect(screen.getByRole('button', { name: /register account/i })).toBeInTheDocument());
    await agreeToTerms();
    // Only fill name & agent code so other errors are present but email error still appears
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'Jo');
    await userEvent.type(screen.getByPlaceholderText('e.g. AGT-12345'), 'AG001');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
    await waitFor(() => {
      expect(screen.getByText(/please enter a valid email/i)).toBeInTheDocument();
    });
  });

  it('valid form with no group selected triggers group error', async () => {
    renderSignup();
    await waitFor(() => expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument());
    await agreeToTerms();
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'John Smith');
    await userEvent.type(screen.getByPlaceholderText('e.g. AGT-12345'), 'AG001');
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'john@test.com');
    await userEvent.type(screen.getByPlaceholderText(/kuala lumpur/i), 'KL');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
    await waitFor(() => {
      expect(screen.getByText(/please select a group/i)).toBeInTheDocument();
    });
  });
});

describe('Signup — API error mapping', () => {
  it('409 (duplicate email) shows error on email field', async () => {
    server.use(
      http.post('/api/auth/register', () =>
        HttpResponse.json({ message: 'Email already in use' }, { status: 409 })
      )
    );
    // Override groups to allow group selection
    server.use(
      http.get('/api/public/groups', () =>
        HttpResponse.json({ data: [{ id: 'g1', name: 'Test Group' }] })
      )
    );
    renderSignup();
    await waitFor(() => expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument());
    await agreeToTerms();
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'John Smith');
    await userEvent.type(screen.getByPlaceholderText('e.g. AGT-12345'), 'AG001');
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'john@test.com');
    await userEvent.type(screen.getByPlaceholderText(/kuala lumpur/i), 'KL');
    // Select group from dropdown once it loads
    await waitFor(() => expect(screen.getByRole('option', { name: 'Test Group' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByRole('combobox'), 'g1');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
    await waitFor(() => {
      // Signup.tsx maps 409 → "An account with this email already exists."
      expect(screen.getByText('An account with this email already exists.')).toBeInTheDocument();
    }, { timeout: 5000 });
  });

  it('429 (rate limit) shows general error', async () => {
    server.use(
      http.post('/api/auth/register', () =>
        HttpResponse.json({ message: 'Too many requests. Try again later.' }, { status: 429 })
      ),
      http.get('/api/public/groups', () =>
        HttpResponse.json({ data: [{ id: 'g1', name: 'Test Group' }] })
      )
    );
    renderSignup();
    await waitFor(() => expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument());
    await agreeToTerms();
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'John Smith');
    await userEvent.type(screen.getByPlaceholderText('e.g. AGT-12345'), 'AG001');
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'john@test.com');
    await userEvent.type(screen.getByPlaceholderText(/kuala lumpur/i), 'KL');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Test Group' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByRole('combobox'), 'g1');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
    await waitFor(() => {
      // Signup.tsx maps 429 → "Too many registration attempts. Please wait a moment and try again."
      expect(screen.getByText(/too many registration attempts/i)).toBeInTheDocument();
    }, { timeout: 5000 });
  });
});

describe('Signup — continues into sign-in', () => {
  async function registerNewAgent() {
    server.use(
      http.get('/api/public/groups', () => HttpResponse.json({ data: [{ id: 'g1', name: 'Test Group' }] }))
    );
    render(
      <MemoryRouter initialEntries={['/signup']}>
        <AuthProvider>
          <Routes>
            <Route path="/signup" element={<Signup />} />
            <Route path="/login" element={<Login />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    await agreeToTerms();
    await userEvent.type(screen.getByPlaceholderText('John Doe'), 'John Smith');
    await userEvent.type(screen.getByPlaceholderText('e.g. AGT-12345'), 'AG001');
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'john@test.com');
    await userEvent.type(screen.getByPlaceholderText(/kuala lumpur/i), 'KL');
    await screen.findByRole('option', { name: 'Test Group' });
    await userEvent.selectOptions(screen.getByRole('combobox'), 'g1');
    await userEvent.click(screen.getByRole('button', { name: /register account/i }));
  }

  it('registers without a password, then asks for the emailed code', async () => {
    let sent: Record<string, unknown> = {};
    server.use(
      http.post('/api/auth/register', async ({ request }) => {
        sent = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ success: true, data: { user: { id: 'u1' } } }, { status: 201 });
      })
    );
    await registerNewAgent();

    expect(await screen.findByLabelText(/sign-in code/i)).toBeInTheDocument();
    expect(screen.getByText('Your account is ready.')).toBeInTheDocument();
    expect(screen.getByText('john@test.com')).toBeInTheDocument();
    expect(sent).toEqual({ fullName: 'John Smith', email: 'john@test.com', agentCode: 'AG001', groupId: 'g1', location: 'KL' });
  });

  it('opens the email step, filled in, when the account was made but the code was not sent', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.json({ message: 'Too many requests' }, { status: 429 })));
    await registerNewAgent();

    expect(await screen.findByText('Your account is ready.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue('john@test.com');
  });
});
