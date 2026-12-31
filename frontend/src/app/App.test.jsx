import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthContext';
import { ThemeProvider } from '../features/theme/ThemeContext';
import LoginPage from '../pages/LoginPage';

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <ThemeProvider>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('React application login page', () => {
  beforeEach(() => {
    localStorage.setItem('learnspace-theme', 'light');

    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ detail: 'Not authenticated' }),
    });
  });

  it('renders the sign-in page when no session is available', async () => {
    renderLoginPage();

    expect(
      await screen.findByRole('heading', {
        name: /your next chapter starts here/i,
      }),
    ).toBeInTheDocument();
  });

  it('toggles between light and dark themes', async () => {
    renderLoginPage();

    await screen.findByRole('heading', {
      name: /your next chapter starts here/i,
    });

    expect(document.documentElement.dataset.theme).toBe('light');

    fireEvent.click(
      screen.getByRole('button', { name: /switch to dark mode/i }),
    );

    expect(document.documentElement.dataset.theme).toBe('dark');

    expect(
      screen.getByRole('button', { name: /switch to light mode/i }),
    ).toBeInTheDocument();
  });

  it('keeps the password masked by default and supports visibility toggling', async () => {
    renderLoginPage();

    await screen.findByRole('heading', {
      name: /your next chapter starts here/i,
    });

    const passwordInput = screen.getByLabelText('Password', { selector: 'input' });

    expect(passwordInput).toHaveAttribute('type', 'password');

    fireEvent.click(
      screen.getByRole('button', { name: /show password/i }),
    );

    expect(passwordInput).toHaveAttribute('type', 'text');

    fireEvent.click(
      screen.getByRole('button', { name: /hide password/i }),
    );

    expect(passwordInput).toHaveAttribute('type', 'password');
  });
});
