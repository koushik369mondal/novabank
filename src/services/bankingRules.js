import {
  validateEmail,
  validateFullName,
  validateMobile,
  validatePassword,
} from '../utils/validators.js';

export const MAX_TRANSACTION_PAISE = 250000 * 100;
export const MAX_INITIAL_DEPOSIT_PAISE = 500000 * 100;
export const DEFAULT_PAGE_SIZE = 10;

const DECIMAL_AMOUNT_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

/**
 * Converts a monetary value (number or numeric string) into exact integer paise
 * without floating-point multiplication or rounding drift.
 *
 * @param {number|string} value - Monetary amount in major currency units.
 * @param {{ allowZero?: boolean, allowNegative?: boolean }} [options]
 * @returns {number} Safe integer paise.
 */
export function toPaise(value, { allowZero = false, allowNegative = false } = {}) {
  if (value === null || value === undefined || value === '') {
    throw new Error('Monetary amount is required.');
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Monetary amount must be a finite number.');
  }

  const normalized = String(value).trim();
  const match = DECIMAL_AMOUNT_RE.exec(normalized);
  if (!match) {
    throw new Error('Enter a valid monetary amount.');
  }

  const [, sign, wholePart, fracPart = ''] = match;
  if (fracPart.length > 2) {
    throw new Error('Monetary amounts cannot have more than 2 decimal places.');
  }

  const wholeNum = Number(wholePart);
  const fracNum = Number(fracPart.padEnd(2, '0'));
  const absPaise = wholeNum * 100 + fracNum;

  if (!Number.isSafeInteger(absPaise)) {
    throw new Error('Monetary amount exceeds supported precision.');
  }

  const paise = sign ? -absPaise : absPaise;
  if (!allowNegative && paise < 0) {
    throw new Error('Monetary amount cannot be negative.');
  }
  if (!allowZero && paise === 0) {
    throw new Error('Monetary amount must be greater than zero.');
  }

  return paise;
}

/**
 * Converts integer paise back to an exact 2-decimal major currency number
 * via string formatting so binary float division never introduces precision artifacts.
 *
 * @param {number} paise - Integer paise value.
 * @returns {number}
 */
export function fromPaise(paise) {
  if (!Number.isSafeInteger(paise)) {
    throw new Error('Paise value must be a safe integer.');
  }
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return Number(`${sign}${whole}.${frac}`);
}

export function addPaise(leftPaise, rightPaise) {
  if (!Number.isSafeInteger(leftPaise) || !Number.isSafeInteger(rightPaise)) {
    throw new Error('Invalid integer paise operands.');
  }
  const sum = leftPaise + rightPaise;
  if (!Number.isSafeInteger(sum)) {
    throw new Error('Balance overflow.');
  }
  return sum;
}

export function subtractPaise(leftPaise, rightPaise) {
  if (!Number.isSafeInteger(leftPaise) || !Number.isSafeInteger(rightPaise)) {
    throw new Error('Invalid integer paise operands.');
  }
  const diff = leftPaise - rightPaise;
  if (!Number.isSafeInteger(diff)) {
    throw new Error('Balance underflow.');
  }
  return diff;
}

export function normalizeMobile(mobile) {
  return String(mobile || '').replace(/\D/g, '');
}

export function validateRegistrationInput({ fullName, mobile, password, role = 'user' }) {
  const nameErr = validateFullName(fullName);
  if (nameErr) throw new Error(nameErr);

  const mobileErr = validateMobile(mobile);
  if (mobileErr) throw new Error(mobileErr);

  const passErr = validatePassword(password, true);
  if (passErr) throw new Error(passErr);

  return {
    fullName: fullName.trim(),
    cleanMobile: normalizeMobile(mobile),
    role: role === 'admin' ? 'admin' : 'user',
  };
}

export function validateProfileUpdateInput({ fullName, mobile, email = '', address = '', nickname }) {
  const nameErr = validateFullName(fullName);
  if (nameErr) throw new Error(nameErr);

  const mobileErr = validateMobile(mobile);
  if (mobileErr) throw new Error(mobileErr);

  if (email && email.trim()) {
    const emailErr = validateEmail(email);
    if (emailErr) throw new Error(emailErr);
  }

  if (address && address.trim().length > 160) {
    throw new Error('Address must be 160 characters or fewer.');
  }

  if (nickname !== undefined && nickname.trim().length > 40) {
    throw new Error('Account nickname must be 40 characters or fewer.');
  }

  return {
    fullName: fullName.trim(),
    cleanMobile: normalizeMobile(mobile),
    email: (email || '').trim(),
    address: (address || '').trim(),
    nickname: nickname !== undefined ? nickname.trim() : undefined,
  };
}

export function assertUniqueMobile(users, cleanMobile, excludeUserId = null) {
  const duplicate = users.find(
    (u) => normalizeMobile(u.mobile) === cleanMobile && u.id !== excludeUserId
  );
  if (duplicate) {
    throw new Error(
      excludeUserId
        ? 'Another profile already uses that mobile number.'
        : 'An account with this mobile number is already registered.'
    );
  }
}

export function assertSingleAccountPerMobile(accounts, userId, cleanMobile) {
  const duplicate = accounts.find(
    (a) => a.userId === userId || (cleanMobile && normalizeMobile(a.mobile) === cleanMobile)
  );
  if (duplicate) {
    throw new Error(
      'One bank account per mobile number is allowed. Duplicate accounts are not permitted.'
    );
  }
}

export function validateInitialDepositPaise(initialDeposit) {
  const raw = initialDeposit === undefined || initialDeposit === null || initialDeposit === '' ? 0 : initialDeposit;
  const paise = toPaise(raw, { allowZero: true, allowNegative: false });
  if (paise > MAX_INITIAL_DEPOSIT_PAISE) {
    throw new Error('Initial opening deposit cannot exceed $500,000.00.');
  }
  return paise;
}

function assertAccountActive(account, actionLabel) {
  if (!account) {
    throw new Error('Bank account not found.');
  }
  if (account.status === 'Frozen') {
    throw new Error(
      `Account ${account.accountNumber} is currently frozen. ${
        account.freezeReason || `${actionLabel} disabled until unfrozen by an administrator.`
      }`
    );
  }
}

/**
 * Validates and computes a deposit entirely in integer paise.
 */
export function computeDeposit({ account, amount }) {
  assertAccountActive(account, 'Deposits are');

  const amountPaise = toPaise(amount, { allowZero: false, allowNegative: false });
  if (amountPaise > MAX_TRANSACTION_PAISE) {
    throw new Error('Maximum single deposit limit is $250,000.00.');
  }

  const currentBalancePaise = toPaise(account.balance ?? 0, {
    allowZero: true,
    allowNegative: false,
  });
  const nextBalancePaise = addPaise(currentBalancePaise, amountPaise);

  return {
    amountPaise,
    amount: fromPaise(amountPaise),
    nextBalancePaise,
    nextBalance: fromPaise(nextBalancePaise),
  };
}

/**
 * Validates and computes a withdrawal entirely in integer paise.
 */
export function computeWithdrawal({ account, amount }) {
  assertAccountActive(account, 'Withdrawals are');

  const amountPaise = toPaise(amount, { allowZero: false, allowNegative: false });
  if (amountPaise > MAX_TRANSACTION_PAISE) {
    throw new Error('Maximum single withdrawal limit is $250,000.00.');
  }

  const currentBalancePaise = toPaise(account.balance ?? 0, {
    allowZero: true,
    allowNegative: false,
  });
  if (amountPaise > currentBalancePaise) {
    throw new Error('Insufficient Funds: withdrawal amount exceeds available balance.');
  }

  const nextBalancePaise = subtractPaise(currentBalancePaise, amountPaise);

  return {
    amountPaise,
    amount: fromPaise(amountPaise),
    nextBalancePaise,
    nextBalance: fromPaise(nextBalancePaise),
  };
}

/**
 * Computes adjusted account balance in integer paise when reversing a transaction.
 */
export function computeReversalBalance({ account, transaction }) {
  const balancePaise = toPaise(account.balance ?? 0, { allowZero: true, allowNegative: false });
  const txPaise = toPaise(transaction.amount, { allowZero: false, allowNegative: false });

  if (transaction.type === 'Deposit') {
    const adjustedPaise = Math.max(0, subtractPaise(balancePaise, txPaise));
    return fromPaise(adjustedPaise);
  }
  const adjustedPaise = addPaise(balancePaise, txPaise);
  return fromPaise(adjustedPaise);
}

export function assertAdminUser(user) {
  if (!user || user.role !== 'admin') {
    throw new Error('Forbidden: only administrators can perform this operation.');
  }
}

let idSequence = 0;

/**
 * Generates a collision-free transaction or entity ID using cryptographic randomness
 * (when available), monotonic sequence, and collision verification against existing IDs.
 */
export function generateUniqueId(prefix, existingIds = new Set()) {
  let candidate = '';
  do {
    idSequence = (idSequence + 1) % 100000;
    const seq = String(idSequence).padStart(3, '0');
    const entropy =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
    candidate = `${prefix}-${entropy}${seq}`;
  } while (existingIds.has(candidate));

  existingIds.add(candidate);
  return candidate;
}

/**
 * Filters and sorts account transactions by search query, type, status, date range, and sort order.
 */
export function filterAndSortTransactions(
  transactions = [],
  {
    accountId = null,
    searchQuery = '',
    typeFilter = 'ALL',
    statusFilter = 'ALL',
    dateRange = 'ALL',
    sortOrder = 'NEWEST',
    referenceNow = Date.now(),
  } = {}
) {
  const q = String(searchQuery || '').trim().toLowerCase();
  const dayMs = 24 * 60 * 60 * 1000;
  const cutoffMs =
    dateRange === '7D'
      ? referenceNow - 7 * dayMs
      : dateRange === '30D'
      ? referenceNow - 30 * dayMs
      : dateRange === '90D'
      ? referenceNow - 90 * dayMs
      : null;

  const filtered = transactions.filter((tx) => {
    if (accountId && tx.accountId !== accountId) return false;
    if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
    if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;

    if (cutoffMs !== null) {
      const txTime = new Date(tx.createdAt).getTime();
      if (Number.isFinite(txTime) && txTime < cutoffMs) return false;
    }

    if (q) {
      const matchesId = (tx.id || '').toLowerCase().includes(q);
      const matchesRemarks = (tx.remarks || '').toLowerCase().includes(q);
      const matchesMode = (tx.mode || '').toLowerCase().includes(q);
      const matchesAmount = String(tx.amount).includes(q);
      if (!matchesId && !matchesRemarks && !matchesMode && !matchesAmount) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortOrder === 'OLDEST') {
      return new Date(a.createdAt) - new Date(b.createdAt);
    }
    if (sortOrder === 'AMOUNT_DESC') {
      return toPaise(b.amount, { allowZero: true }) - toPaise(a.amount, { allowZero: true });
    }
    if (sortOrder === 'AMOUNT_ASC') {
      return toPaise(a.amount, { allowZero: true }) - toPaise(b.amount, { allowZero: true });
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

/**
 * Returns a safely clamped page slice of records.
 */
export function paginateRecords(records = [], currentPage = 1, pageSize = DEFAULT_PAGE_SIZE) {
  const safeSize = Math.max(1, Math.floor(Number(pageSize) || DEFAULT_PAGE_SIZE));
  const totalItems = records.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(Number(currentPage) || 1)), totalPages);
  const start = (safePage - 1) * safeSize;

  return {
    items: records.slice(start, start + safeSize),
    currentPage: safePage,
    totalPages,
    totalItems,
    pageSize: safeSize,
  };
}
