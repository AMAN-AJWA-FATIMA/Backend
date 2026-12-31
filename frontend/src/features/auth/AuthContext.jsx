import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, restoreSession, setAccessToken } from '../../lib/api';

import { AuthContext } from './auth-context';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const current = await restoreSession();
    setUser(current);
    return current;
  }, []);

  useEffect(() => {
    let active = true;

    restoreSession()
      .then((current) => {
        if (active) setUser(current);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const current = await restoreSession();
    setUser(current);

    if (!current) {
      throw new Error('Session could not be refreshed. Please sign in again.');
    }

    return current;
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await api(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false,
    );

    setAccessToken(data?.access_token);

    try {
      const current = await api('/auth/me');
      setUser(current);
      return current;
    } catch (error) {
      setAccessToken(null);
      setUser(null);
      throw error;
    }
  }, []);

  const register = useCallback(async (payload) => {
    return api(
      '/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false,
    );
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      refreshUser,
      refreshSession,
    }),
    [user, loading, login, register, logout, refreshUser, refreshSession],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

