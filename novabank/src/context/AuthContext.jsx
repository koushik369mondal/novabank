import { useCallback, useEffect, useState } from 'react';
import { bankService } from '../services/bankService';
import { AuthContext } from './useAuth';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [primaryAccount, setPrimaryAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [initializing, setInitializing] = useState(true);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const loadOverview = useCallback(async (userId) => {
    if (!userId) return;
    setOverviewLoading(true);
    try {
      const overview = await bankService.getAccountOverview(userId);
      setUser(overview.user);
      setAccounts(overview.accounts || []);
      setPrimaryAccount(overview.primaryAccount || null);
      setTransactions(overview.transactions || []);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const session = await bankService.getSession();
        if (active && session?.user) {
          setUser(session.user);
          await loadOverview(session.user.id);
        }
      } catch {
        // Ignore broken session on startup
      } finally {
        if (active) setInitializing(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const login = async (credentials) => {
    const res = await bankService.login(credentials);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const register = async (payload) => {
    const res = await bankService.register(payload);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const demoSignIn = async (role) => {
    const res = await bankService.mockDemoSignIn(role);
    setUser(res.user);
    await loadOverview(res.user.id);
    return res.user;
  };

  const logout = async () => {
    await bankService.logout();
    setUser(null);
    setAccounts([]);
    setPrimaryAccount(null);
    setTransactions([]);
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
