import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from './AuthContext';
import { useAuth } from './useAuth';
import { api, restoreSession, setAccessToken } from '../../lib/api';

vi.mock('../../lib/api', () => ({
  api: vi.fn(),
  restoreSession: vi.fn(),
  setAccessToken: vi.fn(),
}));

function AuthHarness() {
  const { user, login, logout, refreshSession } = useAuth();
  const [error, setError] = useState('');

  async function handleLogin() {
    try {
      await login('student@example.com', 'StrongPassword123!');
      setError('');
    } catch (caught) {
      setError(caught.message);
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } catch (caught) {
      setError(caught.message);
    }
  }

  async function handleRefreshSession() {
    try {
      await refreshSession();
      setError('');
    } catch (caught) {
      setError(caught.message);
    }
  }

  return (
    <>
      <output data-testid="current-user">{user?.email || 'signed-out'}</output>
      <button onClick={handleLogin}>Log in</button>
      <button onClick={handleLogout}>Log out</button>
      <button onClick={handleRefreshSession}>Refresh session</button>
      <output role="alert">{error}</output>
    </>
  );
}

describe('React authentication context', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.mockReset();
    restoreSession.mockResolvedValue(null);
  });

  it('logs in and loads the authenticated user profile', async () => {
    const user = { id: 1, email: 'student@example.com', role: 'student' };
    api
      .mockResolvedValueOnce({ access_token: 'access-token' })
      .mockResolvedValueOnce(user);

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-user')).toHaveTextContent('student@example.com');
    });
    expect(api).toHaveBeenNthCalledWith(
      1,
      '/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'student@example.com',
          password: 'StrongPassword123!',
        }),
      }),
      false,
    );
    expect(setAccessToken).toHaveBeenCalledWith('access-token');
    expect(api).toHaveBeenNthCalledWith(2, '/auth/me');
  });

  it('shows a login error when the credentials are rejected', async () => {
    api.mockRejectedValueOnce(new Error('Incorrect email or password.'));

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.');
    });
    expect(setAccessToken).not.toHaveBeenCalled();
  });

  it('clears the access token if loading the profile fails after login', async () => {
    api
      .mockResolvedValueOnce({ access_token: 'access-token' })
      .mockRejectedValueOnce(new Error('Profile request failed'));

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Profile request failed');
    });
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
    expect(screen.getByTestId('current-user')).toHaveTextContent('signed-out');
  });

  it('clears the local session even if the logout request fails', async () => {
    restoreSession.mockResolvedValue({
      id: 1,
      email: 'student@example.com',
      role: 'student',
    });
    api.mockRejectedValueOnce(new Error('Logout request failed'));

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('current-user')).toHaveTextContent(
        'student@example.com',
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(screen.getByTestId('current-user')).toHaveTextContent('signed-out');
    });
    expect(setAccessToken).toHaveBeenLastCalledWith(null);
  });

  it('refreshes the session and updates the current authenticated user', async () => {
    const refreshedUser = {
      id: 2,
      email: 'parent@example.com',
      role: 'parent',
    };

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(restoreSession).toHaveBeenCalledTimes(1);
    });

    restoreSession.mockResolvedValueOnce(refreshedUser);

    fireEvent.click(
      screen.getByRole('button', { name: 'Refresh session' }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('current-user')).toHaveTextContent(
        'parent@example.com',
      );
    });

    expect(restoreSession).toHaveBeenCalledTimes(2);
  });

});
