import { useCallback, useEffect, useState } from 'react';
import { AUTH_EXPIRED_EVENT } from '../services/apiClient';
import { bankService } from '../services/bankService';
import { AuthContext } from './useAuth';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [primaryAccount, setPrimaryAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [initializing, setInitializing] = useState(true);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState('');

  const clearAuthState = useCallback(() => {
    setUser(null);
    setAccounts([]);
    setPrimaryAccount(null);
    setTransactions([]);
    setOverviewError('');
  }, []);

  const loadOverview = useCallback(async (userId) => {
    if (!userId) return;
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const overview = await bankService.getAccountOverview(userId);
      if (overview.user) {
        setUser(overview.user);
      }
      setAccounts(overview.accounts || []);
      setPrimaryAccount(overview.primaryAccount || null);
      setTransactions(overview.transactions || []);
    } catch (err) {
      setOverviewError(err.message || 'Unable to load account overview.');
      throw err;
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    const handleAuthExpired = () => {
      clearAuthState();
      setSessionExpiredMessage('Your session has expired. Please sign in again.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    };
  }, [clearAuthState]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const session = await bankService.getSession();
        if (active && session?.user) {
          setUser(session.user);
          await loadOverview(session.user.id);
        }
      } catch (err) {
        if (active && err?.status === 401) {
          clearAuthState();
          setSessionExpiredMessage('Your session has expired. Please sign in again.');
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, [loadOverview, clearAuthState]);

  const login = async (credentials) => {
    setSessionExpiredMessage('');
    const res = await bankService.login(credentials);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const register = async (payload) => {
    setSessionExpiredMessage('');
    const res = await bankService.register(payload);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const demoSignIn = async (role) => {
    setSessionExpiredMessage('');
    const res = await bankService.mockDemoSignIn(role);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const logout = async () => {
    await bankService.logout();
    clearAuthState();
    setSessionExpiredMessage('');
  };

  const refreshOverview = useCallback(async () => {
    if (user) {
      await loadOverview(user.id);
    }
  }, [user, loadOverview]);

  return (
    <AuthContext.Provider
      value={{
        user,
        accounts,
        primaryAccount,
        transactions,
        initializing,
        overviewLoading,
        overviewError,
        sessionExpiredMessage,
        clearSessionMessage: () => setSessionExpiredMessage(''),
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === 'admin',
        login,
        register,
        demoSignIn,
        logout,
        refreshOverview,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
