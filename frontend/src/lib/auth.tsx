import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { apiRequest, getStoredAuth, setStoredAuth, type StoredAuth } from './api';

interface AuthContextValue {
  auth: StoredAuth | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth | null>(() => getStoredAuth());

  useEffect(() => {
    const handleExpired = () => {
      setStoredAuth(null);
      setAuth(null);
    };
    window.addEventListener('restaurantos:auth-expired', handleExpired);
    return () => window.removeEventListener('restaurantos:auth-expired', handleExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{
      accessToken: string;
      refreshToken: string;
      owner: StoredAuth['owner'];
      restaurant: StoredAuth['restaurant'];
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    });

    const stored: StoredAuth = {
      accessToken: res.data.accessToken,
      refreshToken: res.data.refreshToken,
      owner: res.data.owner,
      restaurant: res.data.restaurant,
    };
    setStoredAuth(stored);
    setAuth(stored);
  }, []);

  const logout = useCallback(async () => {
    const current = getStoredAuth();
    if (current?.refreshToken) {
      await apiRequest('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      }).catch(() => undefined);
    }
    setStoredAuth(null);
    setAuth(null);
  }, []);

  return (
    <AuthContext.Provider value={{ auth, isAuthenticated: Boolean(auth?.accessToken), login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}
