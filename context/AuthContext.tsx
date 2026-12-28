"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User } from '@/types';
import { getToken, setToken, removeToken, fetchUserProfile, loginUser, registerUser } from '@/lib/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  registrationNotice: string;
  login: (email: string, pass: string, challenge: string) => Promise<{ success: boolean; message: string }>;
  register: (name: string, email: string, pass: string, phone: string, challenge: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  registrationNotice: '',
  login: async () => ({ success: false, message: '' }),
  register: async () => ({ success: false, message: '' }),
  logout: () => {},
  refreshUser: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [tokenState, setTokenState] = useState<string | null>(null);
  const [registrationNotice, setRegistrationNotice] = useState('');
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = async () => {
    try {
      const activeToken = getToken();
      setTokenState(activeToken);
      if (!activeToken) {
        setUser(null);
        return;
      }
      const profile = await fetchUserProfile();
      if (profile) {
        setUser(profile);
      } else {
        removeToken();
        setUser(null);
        setTokenState(null);
      }
    } catch {
      setUser(null);
      setTokenState(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, pass: string, challenge: string) => {
    setLoading(true);
    setRegistrationNotice('');
    try {
      const res = await loginUser(email, pass, challenge);
      if (!res.success || !res.data) return { success: false, message: res.message };
      setToken(res.data.token);
      setTokenState(res.data.token);
      setUser(res.data.user);
      return { success: true, message: res.message };
    } finally { setLoading(false); }
  };

  const register = async (name: string, email: string, pass: string, phone: string, challenge: string) => {
    setLoading(true);
    try {
      const res = await registerUser(name, email, pass, phone, challenge);
      setRegistrationNotice(res.success ? res.message : '');
      return { success: res.success, message: res.message };
    } finally { setLoading(false); }
  };

  const logout = () => {
    const token = getToken();
    if (token) {
      const api = process.env.NEXT_PUBLIC_API_URL || '/api/v1';
      void fetch(api + '/auth/logout', { method: 'POST', keepalive: true,
        headers: { Authorization: 'Bearer ' + token } }).catch(() => {
        console.warn('Sesi lokal berakhir, pencabutan sesi server belum terkonfirmasi.');
      });
    }
    removeToken();
    setUser(null);
    setTokenState(null);
  };

  return (
    <AuthContext.Provider value={{ user, token: tokenState, loading, registrationNotice, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
