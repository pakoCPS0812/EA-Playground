import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthResponse, AuthUser } from '../../shared/types.ts';
import { api } from './api.ts';
import { clearUserCache, getCached, setCached } from './cache.ts';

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
  const initialCached = getCached<AuthResponse>('auth:me');
  const [user, setUser] = useState<AuthUser | null>(() => initialCached?.user ?? null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => initialCached === null);

  const refreshAuth = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const res = await api.authMe();
      setUser((prev) => {
        if (!res.user && prev) {
          clearUserCache(true);
        } else if (res.user && prev && prev.id !== res.user.id) {
          clearUserCache(false);
        }
        return res.user;
      });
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
    clearUserCache(false);
    setCached('auth:me', res);
    setUser(res.user);
    return res.user!;
  }, []);

  const register = useCallback(
    async (input: { username: string; displayName?: string; password: string }): Promise<AuthUser> => {
      const res = await api.authRegister(input);
      clearUserCache(false);
      setCached('auth:me', res);
      setUser(res.user);
      return res.user!;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.authLogout();
    } finally {
      clearUserCache(true);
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
