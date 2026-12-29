import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import emailjs from '@emailjs/browser';
import { MemoryRouter } from 'react-router-dom';
import { loginAs, logoutTestUser } from '../mocks/auth';
import { AuthProvider } from '../../context/AuthContext';
import Support from '../../pages/Support';

// Nothing here may send a real email.
vi.mock('@emailjs/browser', () => ({ default: { send: vi.fn().mockResolvedValue({}) } }));

function renderSupport() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <Support />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Support — renders for authenticated user', () => {
  it('renders the Support Centre heading for an agent', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      expect(screen.getByText('Support Centre')).toBeInTheDocument();
    });
  });

  it('renders the Support Centre heading when unauthenticated', async () => {
    logoutTestUser();
    renderSupport();
    await waitFor(() => {
      expect(screen.getByText('Support Centre')).toBeInTheDocument();
    });
  });

  it('shows Back to Login link when user is not logged in', async () => {
    logoutTestUser();
    renderSupport();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /back to login/i })).toBeInTheDocument();
    });
  });

  it('does NOT show Back to Login link when user is logged in', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    // Wait for auth to settle (AuthContext reads from localStorage asynchronously)
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /back to login/i })).toBeNull();
    }, { timeout: 5000 });
  });
});

describe('Support — form fields', () => {
  it('shows Full Name, Phone Number, and Email Address fields', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Your full name')).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('+60 12-345 6789')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('you@company.com')).toBeInTheDocument();
  });

  it('shows a message textarea', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(/describe your issue/i)
      ).toBeInTheDocument();
    });
  });

  it('shows the Type of Problem dropdown', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });
  });

  it('shows the Submit Enquiry button', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /submit enquiry/i })).toBeInTheDocument();
    });
  });
});

describe('Support — pre-fills from currentUser', () => {
  it("pre-fills the name field with the logged-in user's name", async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    // AuthContext restores currentUser from localStorage via useEffect; Support syncs via its own useEffect
    await waitFor(() => {
      const nameInput = screen.getByPlaceholderText('Your full name') as HTMLInputElement;
      expect(nameInput.value).toBe('Alex Agent');
    }, { timeout: 5000 });
  });

  it("pre-fills the email field with the logged-in user's email", async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await waitFor(() => {
      const emailInput = screen.getByPlaceholderText('you@company.com') as HTMLInputElement;
      expect(emailInput.value).toBe('agent.mdrt@demo-agency.com');
    }, { timeout: 5000 });
  });
});

describe('Support — sending an enquiry', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.mocked(emailjs.send).mockClear(); });

  it('asks for every field before it sends anything', async () => {
    loginAs('mdrt_stars_agent');
    renderSupport();
    await userEvent.click(await screen.findByRole('button', { name: /submit enquiry/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/fill in all fields/i);
    expect(emailjs.send).not.toHaveBeenCalled();
  });

  it('sends the enquiry to support and a copy to the user, then confirms it', async () => {
    for (const key of ['SERVICE_ID', 'PUBLIC_KEY', 'TEMPLATE_SUPPORT_ADMIN_ID', 'TEMPLATE_SUPPORT_REPLY_ID']) vi.stubEnv(`VITE_EMAILJS_${key}`, key);
    loginAs('mdrt_stars_agent');
    renderSupport();
    await userEvent.type(await screen.findByLabelText(/phone number/i), '0123456789');
    await userEvent.selectOptions(screen.getByLabelText(/type of problem/i), 'Other');
    await userEvent.type(screen.getByLabelText(/message/i), 'Help');
    await userEvent.click(screen.getByRole('button', { name: /submit enquiry/i }));

    expect(await screen.findByText('Enquiry submitted')).toBeInTheDocument();
    const params = expect.objectContaining({ email: 'agent.mdrt@demo-agency.com', phone: '0123456789', problem_type: 'Other', message: 'Help' });
    expect(emailjs.send).toHaveBeenCalledWith('SERVICE_ID', 'TEMPLATE_SUPPORT_ADMIN_ID', params, { publicKey: 'PUBLIC_KEY' });
    expect(emailjs.send).toHaveBeenCalledWith('SERVICE_ID', 'TEMPLATE_SUPPORT_REPLY_ID', params, { publicKey: 'PUBLIC_KEY' });
  });
});
