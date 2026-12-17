import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { fetchWithRetry } from './utils/fetchWithRetry';

const AuthContext = createContext(null);

// Deployed backend URLs
const AUTH_API_URL = "https://job-tracker-r0ko.onrender.com";
const JOBS_API_URL = "https://job-tracker-api-0uwo.onrender.com";
const AI_API_URL = "https://job-tracker-ai-exzg.onrender.com";

// Default API URL for compatibility
const API_BASE = JOBS_API_URL;

const INITIAL_SERVICES = {
  auth: 'waking',
  api: 'waking',
  ai: 'waking',
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(
    localStorage.getItem('token') || null
  );
  const [wakeState, setWakeState] = useState({
    status: 'waking', // 'waking' | 'ready' | 'error'
    services: INITIAL_SERVICES,
    error: '',
  });
  const [wakeDismissed, setWakeDismissed] = useState(false);

  useEffect(() => {
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
    }
  }, [token]);

  const wakeServices = useCallback(async () => {
    setWakeDismissed(false);
    setWakeState({
      status: 'waking',
      services: { auth: 'waking', api: 'waking', ai: 'waking' },
      error: '',
    });

    const targets = [
      { key: 'auth', url: `${AUTH_API_URL}/health` },
      { key: 'api', url: `${JOBS_API_URL}/health` },
      { key: 'ai', url: `${AI_API_URL}/health` },
    ];

    const results = await Promise.allSettled(
      targets.map(async ({ key, url }) => {
        try {
          const res = await fetchWithRetry(
            url,
            { method: 'GET' },
            { timeoutMs: 90000, retries: 2, backoffMs: 2000 }
          );
          if (!res.ok) {
            throw new Error(`Health check returned ${res.status}`);
          }
          setWakeState((prev) => ({
            ...prev,
            services: { ...prev.services, [key]: 'ready' },
          }));
          return key;
        } catch (err) {
          setWakeState((prev) => ({
            ...prev,
            services: { ...prev.services, [key]: 'error' },
          }));
          throw err;
        }
      })
    );

    const allReady = results.every((r) => r.status === 'fulfilled');
    setWakeState((prev) => ({
      ...prev,
      status: allReady ? 'ready' : 'error',
      error: allReady
        ? ''
        : 'One or more servers took too long to wake up. Please retry.',
    }));
  }, []);

  useEffect(() => {
    wakeServices();
  }, [wakeServices]);

  const login = (newToken) => setToken(newToken);
  const logout = () => setToken(null);
  const dismissWakeScreen = () => setWakeDismissed(true);

  // Route requests to the correct deployed backend with cold-start timeout & retry
  const authFetch = async (endpoint, options = {}) => {
    let baseURL;
    if (endpoint.startsWith('/ai/')) {
      baseURL = AI_API_URL;
    } else {
      baseURL = JOBS_API_URL;
    }

    const isFormData =
      typeof FormData !== 'undefined' &&
      options.body instanceof FormData;

    const headers = {
      ...(isFormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(token
        ? { 'Authorization': `Bearer ${token}` }
        : {}),
      ...options.headers,
    };

    const response = await fetchWithRetry(
      `${baseURL}${endpoint}`,
      {
        ...options,
        headers,
      },
      { timeoutMs: 90000, retries: 2, backoffMs: 2000 }
    );

    if (response.status === 401) {
      logout();
      throw new Error("Session expired. Please log in again");
    }

    return response;
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        login,
        logout,
        authFetch,
        wakeState,
        wakeServices,
        wakeDismissed,
        dismissWakeScreen,
        API_BASE,
        AUTH_API_URL,
        JOBS_API_URL,
        AI_API_URL,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
