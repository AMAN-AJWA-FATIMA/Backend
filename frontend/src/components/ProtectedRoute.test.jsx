import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { useAuth } from '../features/auth/useAuth';

vi.mock('../features/auth/useAuth', () => ({
  useAuth: vi.fn(),
}));

function renderRoutes(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<p>login screen</p>} />
        <Route path="/dashboard" element={<p>dashboard screen</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/private" element={<p>private screen</p>} />
        </Route>
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="/admin" element={<p>admin screen</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('React protected routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects an unauthenticated visitor to the login page', () => {
    useAuth.mockReturnValue({ user: null, loading: false });

    renderRoutes('/private');

    expect(screen.getByText('login screen')).toBeInTheDocument();
  });

  it('redirects a student away from an admin-only route', () => {
    useAuth.mockReturnValue({
      user: { id: 1, role: 'student' },
      loading: false,
    });

    renderRoutes('/admin');

    expect(screen.getByText('dashboard screen')).toBeInTheDocument();
    expect(screen.queryByText('admin screen')).not.toBeInTheDocument();
  });

  it('allows an admin to open an admin-only route', () => {
    useAuth.mockReturnValue({
      user: { id: 2, role: 'admin' },
      loading: false,
    });

    renderRoutes('/admin');

    expect(screen.getByText('admin screen')).toBeInTheDocument();
  });
});
