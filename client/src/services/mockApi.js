import {
  addPaise,
  assertAdminUser,
  assertSingleAccountPerMobile,
  assertUniqueMobile,
  computeDeposit,
  computeReversalBalance,
  computeWithdrawal,
  fromPaise,
  generateUniqueId,
  normalizeMobile,
  subtractPaise,
  toPaise,
  validateInitialDepositPaise,
  validateProfileUpdateInput,
  validateRegistrationInput,
} from './bankingRules.js';

const DB_KEY = 'novabank_mock_db_v1';
const SESSION_KEY = 'novabank_mock_session';

const delay = (ms = 280) => new Promise((resolve) => setTimeout(resolve, ms));

function generateAccountNumber(existingAccounts = []) {
  const existing = new Set(existingAccounts.map((a) => a.accountNumber));
  let candidate = '';
  do {
    const digits = Array.from({ length: 10 }, () => Math.floor(Math.random() * 10)).join('');
    candidate = `NB${digits}`;
  } while (existing.has(candidate));
  return candidate;
}

async function digestSecret(secret) {
  const text = `novabank-mock-salt:${secret}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(text);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(text);
}

function createSeedTransactions() {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  const entries = [
    { daysAgo: 0, type: 'Deposit', amount: 3450.0, mode: 'ACH Direct Deposit', remarks: 'Bi-weekly Payroll Settlement', status: 'Completed' },
    { daysAgo: 1, type: 'Withdrawal', amount: 148.4, mode: 'Debit Card', remarks: 'Whole Foods Market #104', status: 'Completed' },
    { daysAgo: 2, type: 'Withdrawal', amount: 64.99, mode: 'Auto-Pay', remarks: 'Fiber Gigabit Internet Bill', status: 'Completed' },
    { daysAgo: 3, type: 'Deposit', amount: 520.0, mode: 'Instant Transfer', remarks: 'Client Design Retainer', status: 'Completed' },
    { daysAgo: 4, type: 'Withdrawal', amount: 1250.0, mode: 'Wire Transfer', remarks: 'Residential Lease Monthly Rent', status: 'Completed' },
    { daysAgo: 6, type: 'Withdrawal', amount: 89.2, mode: 'Debit Card', remarks: 'Metro Transit & Commuter Pass', status: 'Completed' },
    { daysAgo: 7, type: 'Deposit', amount: 275.5, mode: 'Cashback Credit', remarks: 'NovaBank Rewards Statement Credit', status: 'Completed' },
    { daysAgo: 9, type: 'Withdrawal', amount: 42.15, mode: 'Debit Card', remarks: 'Blue Bottle Coffee & Bakery', status: 'Completed' },
    { daysAgo: 10, type: 'Withdrawal', amount: 310.0, mode: 'ACH Debit', remarks: 'City Electric & Water Utility', status: 'Completed' },
    { daysAgo: 12, type: 'Deposit', amount: 1800.0, mode: 'Wire Transfer', remarks: 'Quarterly Dividend Payout', status: 'Completed' },
    { daysAgo: 14, type: 'Deposit', amount: 3450.0, mode: 'ACH Direct Deposit', remarks: 'Bi-weekly Payroll Settlement', status: 'Completed' },
    { daysAgo: 15, type: 'Withdrawal', amount: 215.75, mode: 'Debit Card', remarks: 'Cloud Infrastructure Hosting', status: 'Completed' },
    { daysAgo: 16, type: 'Withdrawal', amount: 95.0, mode: 'ATM Withdrawal', remarks: 'NovaBank Downtown ATM #12', status: 'Completed' },
    { daysAgo: 18, type: 'Deposit', amount: 410.0, mode: 'Mobile Check Deposit', remarks: 'Reimbursement Deposit', status: 'Completed' },
    { daysAgo: 19, type: 'Withdrawal', amount: 168.0, mode: 'Debit Card', remarks: 'Apex Fitness Annual Membership', status: 'Completed' },
    { daysAgo: 21, type: 'Withdrawal', amount: 540.0, mode: 'External Transfer', remarks: 'Brokerage Index Contribution', status: 'Completed' },
    { daysAgo: 23, type: 'Deposit', amount: 920.0, mode: 'Instant Transfer', remarks: 'Consulting Milestone #2', status: 'Completed' },
    { daysAgo: 25, type: 'Withdrawal', amount: 74.3, mode: 'Debit Card', remarks: 'Pharmacy & Wellness Supplies', status: 'Completed' },
    { daysAgo: 26, type: 'Withdrawal', amount: 199.0, mode: 'Auto-Pay', remarks: 'Health Insurance Premium', status: 'Completed' },
    { daysAgo: 28, type: 'Deposit', amount: 3450.0, mode: 'ACH Direct Deposit', remarks: 'Bi-weekly Payroll Settlement', status: 'Completed' },
    { daysAgo: 30, type: 'Withdrawal', amount: 112.6, mode: 'Debit Card', remarks: 'Trader Joe’s Groceries', status: 'Completed' },
    { daysAgo: 32, type: 'Withdrawal', amount: 385.0, mode: 'Wire Transfer', remarks: 'Flight Reservation #NV882', status: 'Flagged' },
    { daysAgo: 34, type: 'Deposit', amount: 650.0, mode: 'Instant Transfer', remarks: 'Tax Refund Adjustment', status: 'Completed' },
    { daysAgo: 36, type: 'Withdrawal', amount: 58.9, mode: 'Debit Card', remarks: 'Streaming & Cloud Bundle', status: 'Completed' },
    { daysAgo: 38, type: 'Deposit', amount: 1200.0, mode: 'Wire Transfer', remarks: 'Savings Sweep Transfer In', status: 'Completed' },
    { daysAgo: 40, type: 'Withdrawal', amount: 420.0, mode: 'ACH Debit', remarks: 'Auto Insurance Installment', status: 'Completed' },
    { daysAgo: 42, type: 'Deposit', amount: 3450.0, mode: 'ACH Direct Deposit', remarks: 'Bi-weekly Payroll Settlement', status: 'Completed' },
    { daysAgo: 45, type: 'Deposit', amount: 15000.0, mode: 'Opening Deposit', remarks: 'Initial Account Funding', status: 'Completed' },
  ];

  // Calculate chronological running balances strictly in integer paise
  const chronological = [...entries].reverse();
  let runningPaise = 0;
  const withBalances = chronological.map((entry, idx) => {
    const entryPaise = toPaise(entry.amount);
    runningPaise =
      entry.type === 'Deposit'
        ? addPaise(runningPaise, entryPaise)
        : subtractPaise(runningPaise, entryPaise);

    const ts = new Date(now - entry.daysAgo * day - idx * 3600000).toISOString();
    return {
      id: `TXN-${(104820 + idx).toString()}`,
      accountId: 'acc_demo_01',
      accountNumber: 'NB8402917364',
      holderName: 'Aarav Mehta',
      type: entry.type,
      amount: fromPaise(entryPaise),
      balanceAfter: fromPaise(runningPaise),
      mode: entry.mode,
      remarks: entry.remarks,
      status: entry.status,
      createdAt: ts,
    };
  });

  const secondaryTxns = [
    {
      id: 'TXN-209114',
      accountId: 'acc_demo_02',
      accountNumber: 'NB8402918821',
      holderName: 'Elena Vance',
      type: 'Deposit',
      amount: 8500.0,
      balanceAfter: 18420.75,
      mode: 'Wire Transfer',
      remarks: 'Treasury Escrow Settlement',
      status: 'Completed',
      createdAt: new Date(now - 2 * day).toISOString(),
    },
    {
      id: 'TXN-209115',
      accountId: 'acc_demo_03',
      accountNumber: 'NB8402919402',
      holderName: 'Marcus Sterling',
      type: 'Withdrawal',
      amount: 2400.0,
      balanceAfter: 4190.0,
      mode: 'Wire Transfer',
      remarks: 'International Vendor Remittance',
      status: 'Flagged',
      createdAt: new Date(now - 1 * day).toISOString(),
    },
  ];

  const primaryBalance = fromPaise(runningPaise);
  return {
    primaryBalance,
    transactions: [...withBalances.reverse(), ...secondaryTxns],
  };
}

function createInitialDb() {
  const { primaryBalance, transactions } = createSeedTransactions();

  return {
    users: [
      {
        id: 'usr_demo_customer',
        fullName: 'Aarav Mehta',
        mobile: '9876543210',
        email: 'aarav.mehta@novabank.demo',
        address: '420 Market Street, Suite 800, San Francisco, CA',
        role: 'user',
        secretHash: null, // Sandbox quick-login user
        createdAt: '2025-11-12T09:30:00.000Z',
      },
      {
        id: 'usr_demo_admin',
        fullName: 'Claire Thornton',
        mobile: '9000000001',
        email: 'claire.thornton@novabank.demo',
        address: 'NovaBank Operations Center, New York, NY',
        role: 'admin',
        secretHash: null, // Sandbox quick-login admin
        createdAt: '2025-10-01T08:00:00.000Z',
      },
      {
        id: 'usr_demo_02',
        fullName: 'Elena Vance',
        mobile: '9123456780',
        email: 'elena.vance@novabank.demo',
        address: '712 Oakwood Ave, Austin, TX',
        role: 'user',
        secretHash: null,
        createdAt: '2026-01-15T11:00:00.000Z',
      },
      {
        id: 'usr_demo_03',
        fullName: 'Marcus Sterling',
        mobile: '9234567890',
        email: 'marcus.sterling@novabank.demo',
        address: '88 Pinehurst Blvd, Seattle, WA',
        role: 'user',
        secretHash: null,
        createdAt: '2026-02-04T14:20:00.000Z',
      },
    ],
    accounts: [
      {
        id: 'acc_demo_01',
        userId: 'usr_demo_customer',
        accountNumber: 'NB8402917364',
        holderName: 'Aarav Mehta',
        mobile: '9876543210',
        accountType: 'Premier Savings',
        nickname: 'Primary Everyday Account',
        branchName: 'San Francisco Digital Hub',
        ifscOrRouting: 'NVBK0004120',
        balance: primaryBalance,
        status: 'Active',
        freezeReason: '',
        kyc: {
          status: 'Verified',
          docType: 'Passport',
          docNumber: 'P••••8842',
          fileName: 'passport_verified.pdf',
          uploadedAt: '2026-01-10T10:15:00.000Z',
        },
        createdAt: '2025-11-12T09:35:00.000Z',
      },
      {
        id: 'acc_demo_02',
        userId: 'usr_demo_02',
        accountNumber: 'NB8402918821',
        holderName: 'Elena Vance',
        mobile: '9123456780',
        accountType: 'Platinum Checking',
        nickname: 'Operating Checking',
        branchName: 'Austin Regional Hub',
        ifscOrRouting: 'NVBK0002210',
        balance: 18420.75,
        status: 'Active',
        freezeReason: '',
        kyc: {
          status: 'Verified',
          docType: 'Driver License',
          docNumber: 'DL••••3910',
          fileName: 'dl_front.png',
          uploadedAt: '2026-01-16T12:00:00.000Z',
        },
        createdAt: '2026-01-15T11:10:00.000Z',
      },
      {
        id: 'acc_demo_03',
        userId: 'usr_demo_03',
        accountNumber: 'NB8402919402',
        holderName: 'Marcus Sterling',
        mobile: '9234567890',
        accountType: 'Premier Savings',
        nickname: 'Reserve Savings',
        branchName: 'Seattle Tech Branch',
        ifscOrRouting: 'NVBK0005590',
        balance: 4190.0,
        status: 'Frozen',
        freezeReason: 'Pending compliance verification on high-value remittance.',
        kyc: {
          status: 'Pending Review',
          docType: 'National ID',
          docNumber: 'NID••••7721',
          fileName: 'national_id.jpg',
          uploadedAt: '2026-02-05T09:00:00.000Z',
        },
        createdAt: '2026-02-04T14:25:00.000Z',
      },
    ],
    transactions,
  };
}

function loadDb() {
  const raw = localStorage.getItem(DB_KEY);
  if (!raw) {
    const initial = createInitialDb();
    localStorage.setItem(DB_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw);
  } catch {
    const reset = createInitialDb();
    localStorage.setItem(DB_KEY, JSON.stringify(reset));
    return reset;
  }
}

function saveDb(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function sanitizeUser(user) {
  if (!user) return null;
  const { secretHash: _removed, ...safeUser } = user;
  return safeUser;
}

function requireAdminSession(db) {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) {
    throw new Error('Authentication required: sign in as an administrator.');
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid session. Please sign in again.');
  }
  const sessionUser = db.users.find((u) => u.id === parsed?.userId);
  assertAdminUser(sessionUser);
  return sessionUser;
}

export const mockApi = {
  async register({ fullName, mobile, password, role = 'user' }) {
    await delay(350);
    const db = loadDb();
    const validated = validateRegistrationInput({ fullName, mobile, password, role });
    assertUniqueMobile(db.users, validated.cleanMobile);

    const secretHash = await digestSecret(password);
    const existingUserIds = new Set(db.users.map((u) => u.id));
    const newUser = {
      id: generateUniqueId('USR', existingUserIds),
      fullName: validated.fullName,
      mobile: validated.cleanMobile,
      email: '',
      address: '',
      role: validated.role,
      secretHash,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    saveDb(db);

    const token = `mock_tok_${newUser.id}_${Date.now()}`;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: newUser.id, token }));

    return {
      token,
      user: sanitizeUser(newUser),
    };
  },

  async login({ mobile, password, role = 'user' }) {
    await delay(320);
    const db = loadDb();
    const cleanMobile = normalizeMobile(mobile);
    if (!/^\d{10}$/.test(cleanMobile)) {
      throw new Error('Enter a valid 10-digit mobile number.');
    }
    if (!password) {
      throw new Error('Password is required.');
    }

    const user = db.users.find((u) => u.mobile === cleanMobile);

    if (!user) {
      throw new Error('No registered profile found for this mobile number. Please register first or use Sandbox Sign-In.');
    }
    if (user.role !== role) {
      throw new Error(`This mobile number is registered as "${user.role.toUpperCase()}". Switch your login role tab and try again.`);
    }
    if (!user.secretHash) {
      throw new Error('Sandbox demo accounts do not use static passwords. Click the Sandbox Quick Sign-In button below.');
    }

    const incomingHash = await digestSecret(password);
    if (incomingHash !== user.secretHash) {
      throw new Error('Invalid mobile number or password.');
    }

    const token = `mock_tok_${user.id}_${Date.now()}`;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, token }));

    return {
      token,
      user: sanitizeUser(user),
    };
  },

  async mockDemoSignIn(role = 'user') {
    await delay(250);
    const db = loadDb();
    const targetId = role === 'admin' ? 'usr_demo_admin' : 'usr_demo_customer';
    const user = db.users.find((u) => u.id === targetId);
    if (!user) {
      throw new Error('Sandbox profile unavailable.');
    }
    const token = `mock_tok_${user.id}_${Date.now()}`;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, token }));

    return {
      token,
      user: sanitizeUser(user),
    };
  },

  async getSession() {
    await delay(120);
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const db = loadDb();
      const user = db.users.find((u) => u.id === parsed.userId);
      if (!user) return null;
      return { token: parsed.token, user: sanitizeUser(user) };
    } catch {
      return null;
    }
  },

  async logout() {
    await delay(100);
    localStorage.removeItem(SESSION_KEY);
    return { success: true };
  },

  async getAccountOverview(userId) {
    await delay(220);
    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('User session not found.');

    const accounts = db.accounts.filter((a) => a.userId === userId);
    const accountIds = new Set(accounts.map((a) => a.id));
    const transactions = db.transactions
      .filter((t) => accountIds.has(t.accountId))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      user: sanitizeUser(user),
      accounts,
      primaryAccount: accounts[0] || null,
      transactions,
    };
  },

  async createAccount(userId, { accountType, initialDeposit = 0, branchName, nickname } = {}) {
    await delay(350);
    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('User not found.');

    assertSingleAccountPerMobile(db.accounts, userId, user.mobile);
    const depositPaise = validateInitialDepositPaise(initialDeposit);
    const openingBalance = fromPaise(depositPaise);

    const existingAccountIds = new Set(db.accounts.map((a) => a.id));
    const newAccount = {
      id: generateUniqueId('ACC', existingAccountIds),
      userId,
      accountNumber: generateAccountNumber(db.accounts),
      holderName: user.fullName,
      mobile: user.mobile,
      accountType: accountType || 'Premier Savings',
      nickname: (nickname || `${accountType || 'Savings'} Account`).trim(),
      branchName: (branchName || 'Digital Core Branch').trim(),
      ifscOrRouting: 'NVBK0004120',
      balance: openingBalance,
      status: 'Active',
      freezeReason: '',
      kyc: {
        status: 'Not Submitted',
        docType: '',
        docNumber: '',
        fileName: '',
        uploadedAt: '',
      },
      createdAt: new Date().toISOString(),
    };

    db.accounts.push(newAccount);

    if (depositPaise > 0) {
      const existingTxIds = new Set(db.transactions.map((t) => t.id));
      db.transactions.unshift({
        id: generateUniqueId('TXN', existingTxIds),
        accountId: newAccount.id,
        accountNumber: newAccount.accountNumber,
        holderName: newAccount.holderName,
        type: 'Deposit',
        amount: openingBalance,
        balanceAfter: openingBalance,
        mode: 'Opening Deposit',
        remarks: `Initial funding for ${newAccount.accountType}`,
        status: 'Completed',
        createdAt: new Date().toISOString(),
      });
    }

    saveDb(db);
    return newAccount;
  },

  async updateAccountDetails(userId, accountId, payload) {
    await delay(300);
    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('User not found.');

    const validated = validateProfileUpdateInput(payload);
    assertUniqueMobile(db.users, validated.cleanMobile, userId);

    user.fullName = validated.fullName;
    user.mobile = validated.cleanMobile;
    user.email = validated.email;
    user.address = validated.address;

    db.accounts.forEach((acc) => {
      if (acc.userId === userId) {
        acc.holderName = user.fullName;
        acc.mobile = user.mobile;
        if (acc.id === accountId && validated.nickname !== undefined) {
          acc.nickname = validated.nickname || acc.nickname;
        }
      }
    });

    saveDb(db);
    return sanitizeUser(user);
  },

  async uploadIdProof(userId, accountId, { docType, docNumber, fileName }) {
    await delay(350);
    const db = loadDb();
    const account = db.accounts.find((a) => a.id === accountId && a.userId === userId);
    if (!account) throw new Error('Please create a bank account before uploading ID proof.');

    const cleanNum = (docNumber || '').trim();
    if (cleanNum.length < 5 || cleanNum.length > 30) {
      throw new Error('Enter a valid document ID number (5 to 30 characters).');
    }
    if (!docType || !fileName) {
      throw new Error('Document type and file attachment are required.');
    }

    const masked =
      cleanNum.length > 4
        ? `${cleanNum.slice(0, 2)}••••${cleanNum.slice(-4)}`
        : `••••${cleanNum}`;

    account.kyc = {
      status: 'Pending Review',
      docType,
      docNumber: masked,
      fileName,
      uploadedAt: new Date().toISOString(),
    };

    saveDb(db);
    return account;
  },

  async deposit(userId, { accountId, amount, mode = 'Instant Transfer', remarks = '' }) {
    await delay(320);
    const db = loadDb();
    const account = db.accounts.find((a) => a.id === accountId && a.userId === userId);
    const result = computeDeposit({ account, amount });

    account.balance = result.nextBalance;

    const existingTxIds = new Set(db.transactions.map((t) => t.id));
    const tx = {
      id: generateUniqueId('TXN', existingTxIds),
      accountId: account.id,
      accountNumber: account.accountNumber,
      holderName: account.holderName,
      type: 'Deposit',
      amount: result.amount,
      balanceAfter: result.nextBalance,
      mode,
      remarks: (remarks || '').trim() || `Deposit via ${mode}`,
      status: 'Completed',
      createdAt: new Date().toISOString(),
    };

    db.transactions.unshift(tx);
    saveDb(db);
    return { account, transaction: tx };
  },

  async withdraw(userId, { accountId, amount, mode = 'Bank Withdrawal', remarks = '' }) {
    await delay(320);
    const db = loadDb();
    const account = db.accounts.find((a) => a.id === accountId && a.userId === userId);
    const result = computeWithdrawal({ account, amount });

    account.balance = result.nextBalance;

    const existingTxIds = new Set(db.transactions.map((t) => t.id));
    const tx = {
      id: generateUniqueId('TXN', existingTxIds),
      accountId: account.id,
      accountNumber: account.accountNumber,
      holderName: account.holderName,
      type: 'Withdrawal',
      amount: result.amount,
      balanceAfter: result.nextBalance,
      mode,
      remarks: (remarks || '').trim() || `Withdrawal via ${mode}`,
      status: 'Completed',
      createdAt: new Date().toISOString(),
    };

    db.transactions.unshift(tx);
    saveDb(db);
    return { account, transaction: tx };
  },

  // --- ADMIN ENDPOINTS ---
  async adminGetAllAccounts() {
    await delay(250);
    const db = loadDb();
    requireAdminSession(db);
    return [...db.accounts].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async adminToggleFreeze(accountId, freeze, reason = '') {
    await delay(280);
    const db = loadDb();
    requireAdminSession(db);
    const account = db.accounts.find((a) => a.id === accountId);
    if (!account) throw new Error('Target bank account not found.');

    account.status = freeze ? 'Frozen' : 'Active';
    account.freezeReason = freeze
      ? (reason || '').trim() || 'Frozen by NovaBank Administrator for compliance review.'
      : '';

    saveDb(db);
    return account;
  },

  async adminVerifyKyc(accountId, status) {
    await delay(240);
    const db = loadDb();
    requireAdminSession(db);
    const account = db.accounts.find((a) => a.id === accountId);
    if (!account) throw new Error('Target bank account not found.');
    if (!['Verified', 'Rejected', 'Pending Review'].includes(status)) {
      throw new Error('Invalid KYC verification status.');
    }
    account.kyc.status = status;
    saveDb(db);
    return account;
  },

  async adminGetAllTransactions() {
    await delay(250);
    const db = loadDb();
    requireAdminSession(db);
    return [...db.transactions].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async adminUpdateTransactionStatus(txId, status, adminNote = '') {
    await delay(280);
    const db = loadDb();
    requireAdminSession(db);
    const tx = db.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction record not found.');
    if (!['Completed', 'Flagged', 'Reversed'].includes(status)) {
      throw new Error('Invalid transaction status.');
    }

    const previousStatus = tx.status;
    if (previousStatus === 'Reversed') {
      throw new Error('Reversed transactions cannot be modified.');
    }

    tx.status = status;
    if ((adminNote || '').trim()) {
      tx.adminNote = adminNote.trim();
    }

    if (status === 'Reversed') {
      const account = db.accounts.find((a) => a.id === tx.accountId);
      if (account) {
        account.balance = computeReversalBalance({ account, transaction: tx });
      }
    }

    saveDb(db);
    return tx;
  },
};
