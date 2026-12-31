import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthUser } from '../../shared/types.ts';
import { api } from './api.ts';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthLoading: boolean;
  refreshAuth: () => Promise<AuthUser | null>;
  login: (username: string, password: string) => Promise<AuthUser>;
  register: (input: {
    username: string;
    displayName?: string;
    password: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const refreshAuth = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const res = await api.authMe();
      setUser(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (username: string, password: string): Promise<AuthUser> => {
    const res = await api.authLogin(username, password);
    setUser(res.user);
    return res.user!;
  }, []);

  const register = useCallback(
    async (input: { username: string; displayName?: string; password: string }): Promise<AuthUser> => {
      const res = await api.authRegister(input);
      setUser(res.user);
      return res.user!;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.authLogout();
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthLoading, refreshAuth, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
