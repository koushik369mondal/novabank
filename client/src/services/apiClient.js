import axios from 'axios';

const TOKEN_STORAGE_KEY = 'novabank_auth_token';
const USER_STORAGE_KEY = 'novabank_auth_user';
const AUTH_EXPIRED_EVENT = 'novabank:auth-expired';

const viteEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : null;
export const API_BASE_URL =
  (viteEnv ? viteEnv.VITE_API_URL || viteEnv.VITE_API_BASE_URL : process.env.VITE_API_URL || process.env.VITE_API_BASE_URL) || '';

/**
 * Decodes JWT payload (without signature verification) to detect client-side expiry.
 */
export function isTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    if (!payload?.exp) return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

function notifyAuthExpired() {
  clearStoredAuth();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
  }
}

/**
 * Pre-configured Axios client for AWS API Gateway HTTP API + AWS Lambda.
 * Set VITE_API_URL and VITE_USE_MOCK_API=false in client/.env when deploying.
 */
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const url = String(config.url || '');
    const isAuthEndpoint = url.startsWith('/auth/login') || url.startsWith('/auth/register');

    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      if (!isAuthEndpoint && isTokenExpired(token)) {
        notifyAuthExpired();
        const expiredErr = new Error('Your session has expired. Please sign in again.');
        expiredErr.status = 401;
        expiredErr.code = 'TOKEN_EXPIRED';
        return Promise.reject(expiredErr);
      }
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const status = error?.response?.status || error?.status || 500;
    const reqUrl = String(error?.config?.url || '');
    const isAuthEndpoint =
      reqUrl.startsWith('/auth/login') || reqUrl.startsWith('/auth/register');

    if (status === 401 && !isAuthEndpoint) {
      notifyAuthExpired();
    }

    const serverMessage =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      'An unexpected network error occurred.';

    const normalizedError = new Error(serverMessage);
    normalizedError.status = status;
    normalizedError.code = error?.response?.data?.code || error?.code || 'API_ERROR';
    return Promise.reject(normalizedError);
  }
);

export { AUTH_EXPIRED_EVENT, TOKEN_STORAGE_KEY, USER_STORAGE_KEY };
