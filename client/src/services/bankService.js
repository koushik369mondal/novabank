import {
  API_BASE_URL,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  apiClient,
  clearStoredAuth,
  isTokenExpired,
} from './apiClient.js';
import {
  filterAndSortTransactions,
  fromPaise,
  paginateRecords,
  toPaise,
} from './bankingRules.js';
import { mockApi } from './mockApi.js';

const viteEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : null;
const useMockFlag = viteEnv ? viteEnv.VITE_USE_MOCK_API : process.env.VITE_USE_MOCK_API;

/**
 * Toggle between local Mock API (for standalone frontend testing) and
 * AWS API Gateway + Lambda backend via VITE_USE_MOCK_API / VITE_API_URL.
 */
export const isMockMode = useMockFlag !== 'false' || !API_BASE_URL;

function normalizeUser(raw) {
  if (!raw) return null;
  return {
    ...raw,
    id: raw.id || raw.mobile,
    fullName: raw.fullName || raw.name || '',
  };
}

function normalizeAccount(raw) {
  if (!raw) return null;
  const balance = Number.isSafeInteger(raw.balancePaise)
    ? fromPaise(raw.balancePaise)
    : Number(raw.balance ?? 0);
  return {
    ...raw,
    id: raw.id || raw.accountId,
    balance,
  };
}

function normalizeTransaction(raw) {
  if (!raw) return null;
  const amount = Number.isSafeInteger(raw.amountPaise)
    ? fromPaise(raw.amountPaise)
    : Number(raw.amount ?? 0);
  const balanceAfter = Number.isSafeInteger(raw.balanceAfterPaise)
    ? fromPaise(raw.balanceAfterPaise)
    : raw.balanceAfter !== undefined
    ? Number(raw.balanceAfter)
    : undefined;
  return {
    ...raw,
    id: raw.id || raw.transactionId,
    amount,
    balanceAfter,
  };
}

function readCachedUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? normalizeUser(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function saveAuthSession(token, user) {
  const normalized = normalizeUser(user);
  if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  if (normalized) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export const bankService = {
  async register(payload) {
    if (isMockMode) return mockApi.register(payload);
    const data = await apiClient.post('/auth/register', {
      name: payload.fullName,
      mobile: payload.mobile,
      password: payload.password,
    });
    const user = saveAuthSession(data?.token, data?.user);
    return { token: data?.token, user };
  },

  async login(payload) {
    if (isMockMode) return mockApi.login(payload);
    const data = await apiClient.post('/auth/login', {
      mobile: payload.mobile,
      password: payload.password,
      role: payload.role,
    });
    const user = saveAuthSession(data?.token, data?.user);
    return { token: data?.token, user };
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
    const cachedUser = readCachedUser();
    if (!token || isTokenExpired(token) || !cachedUser) {
      clearStoredAuth();
      return null;
    }
    try {
      // Verify token with protected GET /accounts endpoint
      await apiClient.get('/accounts');
      return { token, user: cachedUser };
    } catch {
      clearStoredAuth();
      return null;
    }
  },

  async logout() {
    if (isMockMode) return mockApi.logout();
    clearStoredAuth();
    return { success: true };
  },

  async getAccountOverview(userId) {
    if (isMockMode) return mockApi.getAccountOverview(userId);

    const accountsRes = await apiClient.get('/accounts');
    const accounts = (accountsRes?.accounts || []).map(normalizeAccount);
    const primaryAccount = accounts[0] || null;

    let transactions = [];
    if (primaryAccount) {
      const txRes = await apiClient.get('/transactions', {
        params: { accountId: primaryAccount.id, limit: 100, page: 1 },
      });
      transactions = (txRes?.transactions || []).map(normalizeTransaction);
    }

    const cached = readCachedUser();
    const user = cached
      ? {
          ...cached,
          fullName: primaryAccount?.holderName || cached.fullName,
        }
      : primaryAccount
      ? {
          id: primaryAccount.mobile,
          mobile: primaryAccount.mobile,
          fullName: primaryAccount.holderName,
          role: 'user',
        }
      : null;

    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    }

    return {
      user,
      accounts,
      primaryAccount,
      transactions,
    };
  },

  async getTransactions({
    accountId,
    allTransactions = [],
    searchQuery = '',
    typeFilter = 'ALL',
    statusFilter = 'ALL',
    dateRange = 'ALL',
    sortOrder = 'NEWEST',
    referenceNow = Date.now(),
    page = 1,
    limit = 10,
  } = {}) {
    if (isMockMode) {
      const filtered = filterAndSortTransactions(allTransactions, {
        accountId,
        searchQuery,
        typeFilter,
        statusFilter,
        dateRange,
        sortOrder,
        referenceNow,
      });
      const paged = paginateRecords(filtered, page, limit);
      return {
        transactions: paged.items,
        allFilteredTransactions: filtered,
        pagination: {
          page: paged.currentPage,
          limit: paged.pageSize,
          totalItems: paged.totalItems,
          totalPages: paged.totalPages,
        },
      };
    }

    const sortMap = {
      NEWEST: 'newest',
      OLDEST: 'oldest',
      AMOUNT_DESC: 'amount_desc',
      AMOUNT_ASC: 'amount_asc',
    };

    const res = await apiClient.get('/transactions', {
      params: {
        ...(accountId ? { accountId } : {}),
        ...(typeFilter !== 'ALL' ? { type: typeFilter } : {}),
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        sortOrder: sortMap[sortOrder] || 'newest',
        page,
        limit,
      },
    });

    const transactions = (res?.transactions || []).map(normalizeTransaction);
    return {
      transactions,
      allFilteredTransactions: transactions,
      pagination: res?.pagination || {
        page,
        limit,
        totalItems: transactions.length,
        totalPages: 1,
      },
    };
  },

  async getAccountById(accountId) {
    if (isMockMode) {
      const accounts = await mockApi.adminGetAllAccounts();
      return accounts.find((a) => a.id === accountId) || null;
    }
    const res = await apiClient.get(`/accounts/${accountId}`);
    return normalizeAccount(res?.account);
  },

  async createAccount(userId, payload) {
    if (isMockMode) return mockApi.createAccount(userId, payload);
    const res = await apiClient.post('/accounts', {
      accountType: payload.accountType,
      branchName: payload.branchName,
      nickname: payload.nickname,
      initialDepositPaise: toPaise(payload.initialDeposit ?? 0, { allowZero: true }),
    });
    return normalizeAccount(res?.account);
  },

  async updateAccountDetails(userId, accountId, payload) {
    if (isMockMode) return mockApi.updateAccountDetails(userId, accountId, payload);
    if (!accountId) {
      throw new Error('Create a bank account first before updating account details.');
    }
    const body = {
      name: payload.fullName,
      email: payload.email,
      address: payload.address,
      ...(payload.nickname ? { nickname: payload.nickname } : {}),
    };
    const res = await apiClient.put(`/accounts/${accountId}`, body);
    const updatedAcc = normalizeAccount(res?.account);
    const cached = readCachedUser() || {};
    const nextUser = normalizeUser({
      ...cached,
      name: updatedAcc?.holderName || payload.fullName,
      fullName: updatedAcc?.holderName || payload.fullName,
      email: payload.email,
      address: payload.address,
    });
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    return nextUser;
  },

  async uploadIdProof(userId, accountId, payload) {
    if (isMockMode) return mockApi.uploadIdProof(userId, accountId, payload);
    if (!accountId) {
      throw new Error('Create a bank account first before uploading ID proof.');
    }
    const file = payload.file;
    if (!file) {
      throw new Error('Please attach a valid PDF or JPEG/JPG document.');
    }

    const contentType =
      file.type === 'image/jpg' ? 'image/jpeg' : file.type || payload.contentType;

    // Step 1: Request S3 Presigned POST policy from API Gateway + Lambda
    const presign = await apiClient.post('/upload/presigned-url', {
      accountId,
      fileName: file.name,
      contentType,
      fileSize: file.size,
      docType: payload.docType,
    });

    // Step 2: Upload file directly to private S3 bucket via Presigned POST
    const formData = new FormData();
    Object.entries(presign.fields || {}).forEach(([k, v]) => {
      formData.append(k, v);
    });
    formData.append('file', file);

    const s3Response = await fetch(presign.uploadUrl, {
      method: 'POST',
      body: formData,
    });
    if (!s3Response.ok) {
      throw new Error(`S3 document upload failed (HTTP ${s3Response.status}).`);
    }

    // Step 3: Verify S3 metadata server-side (HeadObject) and attach s3Key to account
    const updated = await apiClient.put(`/accounts/${accountId}`, {
      kyc: {
        docType: payload.docType,
        docNumber: payload.docNumber,
        s3Key: presign.s3Key,
        fileName: file.name,
      },
    });
    return normalizeAccount(updated?.account);
  },

  async getKycDocumentUrl(accountId) {
    if (isMockMode) {
      throw new Error('Presigned S3 document download is only available with the AWS backend.');
    }
    return apiClient.get(`/accounts/${accountId}/kyc/download`);
  },

  async deposit(userId, payload) {
    if (isMockMode) return mockApi.deposit(userId, payload);
    const idempotencyKey =
      payload.idempotencyKey ||
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`);
    const res = await apiClient.post(
      '/transactions/deposit',
      {
        accountId: payload.accountId,
        amountPaise: toPaise(payload.amount),
        mode: payload.mode,
        remarks: payload.remarks,
      },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return {
      account: normalizeAccount(res?.account),
      transaction: normalizeTransaction(res?.transaction),
    };
  },

  async withdraw(userId, payload) {
    if (isMockMode) return mockApi.withdraw(userId, payload);
    const idempotencyKey =
      payload.idempotencyKey ||
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`);
    const res = await apiClient.post(
      '/transactions/withdraw',
      {
        accountId: payload.accountId,
        amountPaise: toPaise(payload.amount),
        mode: payload.mode,
        remarks: payload.remarks,
      },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return {
      account: normalizeAccount(res?.account),
      transaction: normalizeTransaction(res?.transaction),
    };
  },

  async adminGetAllAccounts(params = {}) {
    if (isMockMode) return mockApi.adminGetAllAccounts();
    const res = await apiClient.get('/accounts', { params });
    return (res?.accounts || []).map(normalizeAccount);
  },

  async adminToggleFreeze(accountId, freeze, reason = '') {
    if (isMockMode) return mockApi.adminToggleFreeze(accountId, freeze, reason);
    if (freeze) {
      const safeReason =
        reason.trim().length >= 5
          ? reason.trim()
          : 'Frozen by NovaBank Administrator for compliance review.';
      const res = await apiClient.post(`/accounts/${accountId}/freeze`, { reason: safeReason });
      return normalizeAccount(res?.account);
    }
    const res = await apiClient.post(`/accounts/${accountId}/unfreeze`);
    return normalizeAccount(res?.account);
  },

  async adminVerifyKyc(accountId, status) {
    if (isMockMode) return mockApi.adminVerifyKyc(accountId, status);
    throw new Error(
      'KYC status approval/rejection endpoint is not exposed on the AWS Lambda backend yet.'
    );
  },

  async adminGetAllTransactions(params = {}) {
    if (isMockMode) return mockApi.adminGetAllTransactions();
    const res = await apiClient.get('/transactions', {
      params: { limit: 100, page: 1, ...params },
    });
    return (res?.transactions || []).map(normalizeTransaction);
  },

  async adminUpdateTransactionStatus(txId, status, adminNote) {
    if (isMockMode) return mockApi.adminUpdateTransactionStatus(txId, status, adminNote);
    throw new Error(
      'Admin transaction status override endpoint is not exposed on the AWS Lambda backend yet.'
    );
  },
};
