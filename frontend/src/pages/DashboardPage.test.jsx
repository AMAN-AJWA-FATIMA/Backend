import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DashboardPage from './DashboardPage';
import { api } from '../lib/api';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../lib/api', () => ({
  api: vi.fn(),
}));

vi.mock('../features/auth/useAuth', () => ({
  useAuth: () => ({
    user: {
      id: 21,
      email: 'student@example.com',
      role: 'student',
      full_name: 'Test Student',
    },
  }),
}));

describe('Student dashboard family invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  it('generates and displays the parent invite code and expiry', async () => {
    api.mockResolvedValueOnce({
      code: 'ABC234',
      expires_at: '2026-12-28T13:00:00Z',
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Generate parent invite code',
      }),
    );

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith('/family/invites', {
        method: 'POST',
      });
    });

    expect(await screen.findByText('ABC234')).toBeInTheDocument();
    expect(screen.getByText(/Expires:/)).toBeInTheDocument();
    expect(screen.getByText(/valid for 48 hours/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Generate a new code' }),
    ).toBeInTheDocument();
  });

  it('copies the generated invite code', async () => {
    api.mockResolvedValueOnce({
      code: 'XYZ789',
      expires_at: '2026-12-28T13:00:00Z',
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Generate parent invite code',
      }),
    );

    await screen.findByText('XYZ789');

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('XYZ789');
    });

    expect(
      await screen.findByRole('button', { name: 'Copied' }),
    ).toBeInTheDocument();
  });

  it('displays an error when invite generation fails', async () => {
    api.mockRejectedValueOnce(new Error('Unable to generate invite.'));

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Generate parent invite code',
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to generate invite.',
    );
  });

  it('rejects an invalid invite response', async () => {
    api.mockResolvedValueOnce({
      code: '',
      expires_at: null,
    });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Generate parent invite code',
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The server returned an invalid invite response.',
    );
  });
});
