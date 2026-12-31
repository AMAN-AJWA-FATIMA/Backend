import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SecurityPage from './SecurityPage';

const mocks = vi.hoisted(() => ({
  refreshSession: vi.fn(),
  logout: vi.fn(),
  api: vi.fn(),
}));

vi.mock('../features/auth/useAuth', () => ({
  useAuth: () => ({
    user: { id: 10, email: 'parent@example.com', role: 'parent' },
    refreshSession: mocks.refreshSession,
    logout: mocks.logout,
  }),
}));

vi.mock('../lib/api', () => ({
  api: mocks.api,
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function renderSecurityPage() {
  return render(
    <MemoryRouter initialEntries={['/security']}>
      <Routes>
        <Route path="/security" element={<SecurityPage />} />
        <Route path="/login" element={<p>Login destination</p>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe('Security and API checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refreshSession.mockResolvedValue({
      id: 10,
      email: 'parent@example.com',
      role: 'parent',
    });
    mocks.logout.mockResolvedValue(undefined);
    mocks.api.mockResolvedValue({ message: 'Endpoint available' });
  });

  it('refreshes the authenticated session without displaying tokens', async () => {
    renderSecurityPage();

    fireEvent.click(
      screen.getByRole('button', { name: /refresh session/i }),
    );

    expect(
      await screen.findByText(/Session refresh/),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
    });

    expect(
      screen.getByText(/Token values are not displayed/),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('access_token');
    expect(document.body.textContent).not.toContain('refresh_token');
  });

  it('displays the HTTP 403 result for a forbidden admin endpoint', async () => {
    mocks.api.mockRejectedValueOnce(
      Object.assign(new Error('Insufficient permissions'), { status: 403 }),
    );

    renderSecurityPage();

    fireEvent.click(
      screen.getByRole('button', { name: 'Try admin endpoint' }),
    );

    expect(await screen.findByText(/403/)).toBeInTheDocument();
    expect(screen.getByText(/Insufficient permissions/)).toBeInTheDocument();
    expect(mocks.api).toHaveBeenCalledWith('/admin/dashboard');
  });

  it('logs out and redirects to the login page', async () => {
    renderSecurityPage();

    fireEvent.click(
      screen.getByRole('button', { name: /logout \/ revoke session/i }),
    );

    await waitFor(() => {
      expect(mocks.logout).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('current-path')).toHaveTextContent('/login');
    });

    expect(screen.getByText('Login destination')).toBeInTheDocument();
  });
});
