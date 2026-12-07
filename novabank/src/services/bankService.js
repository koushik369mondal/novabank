import { apiClient, TOKEN_STORAGE_KEY } from './apiClient';
import { mockApi } from './mockApi';

/**
 * Toggle between local Mock API (for standalone frontend testing) and
 * AWS API Gateway + Lambda backend via VITE_USE_MOCK_API / VITE_API_BASE_URL.
 */
export const isMockMode =
  import.meta.env.VITE_USE_MOCK_API !== 'false' || !import.meta.env.VITE_API_BASE_URL;

export const bankService = {
  async register(payload) {
    if (isMockMode) return mockApi.register(payload);
    const data = await apiClient.post('/auth/register', payload);
    if (data?.token) localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    return data;
  },

  async login(payload) {
    if (isMockMode) return mockApi.login(payload);
    const data = await apiClient.post('/auth/login', payload);
    if (data?.token) localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    return data;
  },

  async mockDemoSignIn(role) {
    if (!isMockMode) {
      throw new Error('Sandbox sign-in is only available in mock mode.');
    }
    return mockApi.mockDemoSignIn(role);
  },

  async getSession() {
    if (isMockMode) return mockApi.getSession();
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return null;
    try {
      const user = await apiClient.get('/auth/me');
      return { token, user };
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
  },

  async logout() {
    if (isMockMode) return mockApi.logout();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return { success: true };
  },

  async getAccountOverview(userId) {
    if (isMockMode) return mockApi.getAccountOverview(userId);
    return apiClient.get('/accounts/me');
  },

  async createAccount(userId, payload) {
    if (isMockMode) return mockApi.createAccount(userId, payload);
    return apiClient.post('/accounts', payload);
  },

  async updateAccountDetails(userId, accountId, payload) {
    if (isMockMode) return mockApi.updateAccountDetails(userId, accountId, payload);
    return apiClient.patch(`/accounts/${accountId}`, payload);
  },

  async uploadIdProof(userId, accountId, payload) {
    if (isMockMode) return mockApi.uploadIdProof(userId, accountId, payload);
    return apiClient.post(`/accounts/${accountId}/kyc`, payload);
  },

  async deposit(userId, payload) {
    if (isMockMode) return mockApi.deposit(userId, payload);
    return apiClient.post('/transactions/deposit', payload);
  },

  async withdraw(userId, payload) {
    if (isMockMode) return mockApi.withdraw(userId, payload);
    return apiClient.post('/transactions/withdraw', payload);
  },

  async adminGetAllAccounts() {
    if (isMockMode) return mockApi.adminGetAllAccounts();
    return apiClient.get('/admin/accounts');
  },

  async adminToggleFreeze(accountId, freeze, reason) {
    if (isMockMode) return mockApi.adminToggleFreeze(accountId, freeze, reason);
    return apiClient.patch(`/admin/accounts/${accountId}/status`, {
      status: freeze ? 'Frozen' : 'Active',
      reason,
    });
  },

  async adminVerifyKyc(accountId, status) {
    if (isMockMode) return mockApi.adminVerifyKyc(accountId, status);
    return apiClient.patch(`/admin/accounts/${accountId}/kyc`, { status });
  },

  async adminGetAllTransactions() {
    if (isMockMode) return mockApi.adminGetAllTransactions();
    return apiClient.get('/admin/transactions');
  },

  async adminUpdateTransactionStatus(txId, status, adminNote) {
    if (isMockMode) return mockApi.adminUpdateTransactionStatus(txId, status, adminNote);
    return apiClient.patch(`/admin/transactions/${txId}`, { status, adminNote });
  },
};
