import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.VITE_USE_MOCK_API = 'false';
process.env.VITE_API_URL = 'https://api.novabank.test';
process.env.JWT_SECRET = 'novabank-super-secret-test-key-2026';
process.env.USERS_TABLE = 'test-users';
process.env.ACCOUNTS_TABLE = 'test-accounts';
process.env.TRANSACTIONS_TABLE = 'test-transactions';
process.env.KYC_BUCKET = 'novabank-kyc-test';

// Install browser-like globals before importing apiClient/bankService
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};

const dispatchedEvents = [];
globalThis.window = {
  dispatchEvent: (evt) => {
    dispatchedEvents.push(evt);
  },
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type) {
    this.type = type;
  }
};

const {
  AUTH_EXPIRED_EVENT,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  apiClient,
  isTokenExpired,
} = await import('../src/services/apiClient.js');
const { bankService, isMockMode } = await import('../src/services/bankService.js');

// Wire real AWS Lambda handlers from ../../server/src
const { setDocClientForTests } = await import('../../server/src/lib/db.js');
const { signAuthToken } = await import('../../server/src/lib/auth.js');
const { register, login } = await import('../../server/src/handlers/auth.js');
const { createAccount, getAccountById, listAccounts, updateAccount } = await import(
  '../../server/src/handlers/accounts.js'
);
const { deposit, withdraw, listTransactions } = await import(
  '../../server/src/handlers/transactions.js'
);
const { freezeAccount, unfreezeAccount } = await import('../../server/src/handlers/admin.js');
const { createPresignedUrl, getDocumentDownloadUrl, setS3AdapterForTests } = await import(
  '../../server/src/handlers/uploads.js'
);

function createMockDynamo() {
  const tables = {
    'test-users': new Map(),
    'test-accounts': new Map(),
    'test-transactions': new Map(),
  };

  const keyFor = (table, obj) => {
    if (table === 'test-users') return obj.mobile;
    if (table === 'test-accounts') return obj.accountId;
    if (table === 'test-transactions') return obj.transactionId;
    throw new Error(`Unknown table ${table}`);
  };

  function checkCond(existing, input) {
    const cond = input.ConditionExpression || '';
    const vals = input.ExpressionAttributeValues || {};
    if (cond.includes('attribute_not_exists(mobile)') && existing) return false;
    if (cond.includes('attribute_exists(mobile)') && !existing) return false;
    if (cond.includes('attribute_not_exists(accountId)') && existing && !cond.includes('attribute_exists(mobile)')) return false;
    if (cond.includes('attribute_not_exists(accountId)') && existing && existing.accountId) return false;
    if (cond.includes('attribute_exists(accountId)') && !existing) return false;
    if (cond.includes('attribute_not_exists(transactionId)') && existing) return false;
    if (cond.includes('mobile = :ownerMobile') && existing?.mobile !== vals[':ownerMobile']) return false;
    if (cond.includes('#status = :active') && existing?.status !== vals[':active']) return false;
    if (cond.includes('balancePaise = :expectedBalance') && existing?.balancePaise !== vals[':expectedBalance']) return false;
    if (cond.includes('balancePaise >= :amt') && existing?.balancePaise < vals[':amt']) return false;
    return true;
  }

  function applyUpdate(existing, input) {
    const next = structuredClone(existing);
    const expr = input.UpdateExpression.replace(/^SET\s+/i, '');
    const vals = input.ExpressionAttributeValues || {};
    const names = input.ExpressionAttributeNames || {};
    for (const part of expr.split(',').map((s) => s.trim())) {
      const [rawL, rawR] = part.split('=').map((s) => s.trim());
      const field = names[rawL] || rawL;
      if (rawR.includes('+')) {
        const [lhs, rhs] = rawR.split('+').map((s) => s.trim());
        next[field] = Number(next[lhs]) + Number(vals[rhs]);
      } else if (rawR.includes('-')) {
        const [lhs, rhs] = rawR.split('-').map((s) => s.trim());
        next[field] = Number(next[lhs]) - Number(vals[rhs]);
      } else {
        next[field] = vals[rawR];
      }
    }
    return next;
  }

  return {
    async send(cmd) {
      const name = cmd.constructor.name;
      const input = cmd.input;
      if (name === 'GetCommand') {
        const item = tables[input.TableName].get(keyFor(input.TableName, input.Key));
        return { Item: item ? structuredClone(item) : undefined };
      }
      if (name === 'PutCommand') {
        const k = keyFor(input.TableName, input.Item);
        const existing = tables[input.TableName].get(k);
        if (!checkCond(existing, input)) {
          const err = new Error('Cond failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        tables[input.TableName].set(k, structuredClone(input.Item));
        return {};
      }
      if (name === 'UpdateCommand') {
        const k = keyFor(input.TableName, input.Key);
        const existing = tables[input.TableName].get(k);
        if (!checkCond(existing, input)) {
          const err = new Error('Cond failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        const updated = applyUpdate(existing, input);
        tables[input.TableName].set(k, updated);
        return { Attributes: structuredClone(updated) };
      }
      if (name === 'QueryCommand') {
        const all = Array.from(tables[input.TableName].values());
        const vals = input.ExpressionAttributeValues || {};
        if (input.IndexName === 'mobile-index') {
          return { Items: structuredClone(all.filter((i) => i.mobile === vals[':mobile'])) };
        }
        return {
          Items: structuredClone(
            all
              .filter((i) => i.accountId === vals[':accountId'])
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          ),
        };
      }
      if (name === 'ScanCommand') {
        return { Items: structuredClone(Array.from(tables[input.TableName].values())) };
      }
      if (name === 'TransactWriteCommand') {
        const pending = [];
        for (const item of input.TransactItems) {
          if (item.Put) {
            const p = item.Put;
            const k = keyFor(p.TableName, p.Item);
            if (!checkCond(tables[p.TableName].get(k), p)) {
              const err = new Error('Tx canceled');
              err.name = 'TransactionCanceledException';
              err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
              throw err;
            }
            pending.push(() => tables[p.TableName].set(k, structuredClone(p.Item)));
          } else if (item.Update) {
            const u = item.Update;
            const k = keyFor(u.TableName, u.Key);
            const existing = tables[u.TableName].get(k);
            if (!checkCond(existing, u)) {
              const err = new Error('Tx canceled');
              err.name = 'TransactionCanceledException';
              err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
              throw err;
            }
            const updated = applyUpdate(existing, u);
            pending.push(() => tables[u.TableName].set(k, updated));
          }
        }
        pending.forEach((f) => f());
        return {};
      }
      throw new Error(`Unsupported ${name}`);
    },
  };
}

function makeRouterAdapter() {
  return async (config) => {
    const urlPath = (config.url || '').replace(/^https?:\/\/[^/]+/, '');
    const method = (config.method || 'get').toUpperCase();
    const query = config.params
      ? Object.fromEntries(Object.entries(config.params).map(([k, v]) => [k, String(v)]))
      : undefined;

    const event = {
      headers: config.headers || {},
      body: typeof config.data === 'string' ? config.data : config.data ? JSON.stringify(config.data) : undefined,
      queryStringParameters: query,
    };

    let res;
    if (method === 'POST' && urlPath === '/auth/register') res = await register(event);
    else if (method === 'POST' && urlPath === '/auth/login') res = await login(event);
    else if (method === 'POST' && urlPath === '/accounts') res = await createAccount(event);
    else if (method === 'GET' && urlPath === '/accounts') res = await listAccounts(event);
    else if (method === 'POST' && urlPath === '/transactions/deposit') res = await deposit(event);
    else if (method === 'POST' && urlPath === '/transactions/withdraw') res = await withdraw(event);
    else if (method === 'GET' && urlPath === '/transactions') res = await listTransactions(event);
    else if (method === 'POST' && urlPath === '/upload/presigned-url') res = await createPresignedUrl(event);
    else {
      const mAcc = /^\/accounts\/([^/]+)$/.exec(urlPath);
      const mFreeze = /^\/accounts\/([^/]+)\/freeze$/.exec(urlPath);
      const mUnfreeze = /^\/accounts\/([^/]+)\/unfreeze$/.exec(urlPath);
      const mKycDl = /^\/accounts\/([^/]+)\/kyc\/download$/.exec(urlPath);

      if (mFreeze && method === 'POST') {
        res = await freezeAccount({ ...event, pathParameters: { id: mFreeze[1] } });
      } else if (mUnfreeze && method === 'POST') {
        res = await unfreezeAccount({ ...event, pathParameters: { id: mUnfreeze[1] } });
      } else if (mKycDl && method === 'GET') {
        res = await getDocumentDownloadUrl({ ...event, pathParameters: { id: mKycDl[1] } });
      } else if (mAcc && method === 'GET') {
        res = await getAccountById({ ...event, pathParameters: { id: mAcc[1] } });
      } else if (mAcc && method === 'PUT') {
        res = await updateAccount({ ...event, pathParameters: { id: mAcc[1] } });
      } else {
        res = { statusCode: 404, body: JSON.stringify({ error: `No route ${method} ${urlPath}` }) };
      }
    }

    const parsedData = JSON.parse(res.body);
    if (res.statusCode >= 400) {
      const err = new Error(parsedData.error || 'Request failed');
      err.config = config;
      err.response = { status: res.statusCode, data: parsedData };
      throw err;
    }

    return {
      status: res.statusCode,
      data: parsedData,
      headers: res.headers || {},
      config,
    };
  };
}

describe('Client -> AWS Lambda Backend Integration', () => {
  let s3Objects;

  beforeEach(() => {
    storage.clear();
    dispatchedEvents.length = 0;
    setDocClientForTests(createMockDynamo());
    apiClient.defaults.adapter = makeRouterAdapter();
    s3Objects = new Map();

    setS3AdapterForTests({
      createPresignedPost: async ({ Bucket, Key, Fields }) => ({
        url: `https://${Bucket}.s3.amazonaws.com/`,
        fields: { ...Fields, key: Key },
      }),
      headObject: async ({ Key }) => {
        if (!s3Objects.has(Key)) {
          const e = new Error('NotFound');
          e.name = 'NotFound';
          e.$metadata = { httpStatusCode: 404 };
          throw e;
        }
        return s3Objects.get(Key);
      },
      getDownloadSignedUrl: async ({ Bucket, Key }) => `https://${Bucket}.s3.amazonaws.com/${Key}?sig=1`,
    });

    globalThis.fetch = async (url, init) => {
      assert.ok(url.includes('.s3.amazonaws.com/'));
      const key = init.body.get('key');
      const contentType = init.body.get('Content-Type');
      const file = init.body.get('file');
      s3Objects.set(key, { ContentType: contentType || file.type, ContentLength: file.size });
      return { ok: true, status: 204 };
    };
  });

  it('connects auth, account lifecycle, transactions, search/pagination, S3 upload, and admin freeze/unfreeze', async () => {
    assert.equal(isMockMode, false);

    // 1. Register & Login
    const reg = await bankService.register({
      fullName: 'Aarav Mehta',
      mobile: '9876543210',
      password: 'Password1',
      role: 'user',
    });
    assert.equal(reg.user.fullName, 'Aarav Mehta');
    assert.ok(localStorage.getItem(TOKEN_STORAGE_KEY));

    await bankService.logout();
    assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), null);

    const logged = await bankService.login({
      mobile: '9876543210',
      password: 'Password1',
      role: 'user',
    });
    assert.equal(logged.user.mobile, '9876543210');

    // Session restore works
    const sess = await bankService.getSession();
    assert.equal(sess.user.mobile, '9876543210');

    // 2. Create account & read overview
    const acc = await bankService.createAccount(logged.user.id, {
      accountType: 'Premier Savings',
      branchName: 'San Francisco Digital Hub',
      nickname: 'Primary',
      initialDeposit: 100.1,
    });
    assert.equal(acc.balance, 100.1);

    // 3. Edit account details
    const updatedUser = await bankService.updateAccountDetails(logged.user.id, acc.id, {
      fullName: 'Aarav M.',
      email: 'aarav@novabank.demo',
      address: '420 Market St',
      nickname: 'Everyday',
    });
    assert.equal(updatedUser.fullName, 'Aarav M.');

    // 4. Deposit & Withdraw (exact paise)
    const dep = await bankService.deposit(logged.user.id, {
      accountId: acc.id,
      amount: 0.2,
      mode: 'Instant Transfer',
      remarks: 'Precision Deposit',
    });
    assert.equal(dep.account.balance, 100.3);

    const wd = await bankService.withdraw(logged.user.id, {
      accountId: acc.id,
      amount: 50.3,
      mode: 'Bank Withdrawal',
      remarks: 'Rent Split',
    });
    assert.equal(wd.account.balance, 50);

    // 5. Account overview & Server search/pagination
    const overview = await bankService.getAccountOverview(logged.user.id);
    assert.equal(overview.primaryAccount.balance, 50);
    assert.equal(overview.transactions.length, 3);

    const searched = await bankService.getTransactions({
      accountId: acc.id,
      searchQuery: 'Rent Split',
      page: 1,
      limit: 10,
    });
    assert.equal(searched.transactions.length, 1);
    assert.equal(searched.transactions[0].amount, 50.3);

    // 6. S3 Presigned POST upload + HeadObject verification + Presigned download
    const fakePdf = new File([new Uint8Array(250000)], 'passport.pdf', {
      type: 'application/pdf',
    });
    const kycAcc = await bankService.uploadIdProof(logged.user.id, acc.id, {
      docType: 'Passport',
      docNumber: 'P1234567',
      file: fakePdf,
    });
    assert.equal(kycAcc.kyc.status, 'Pending Review');
    assert.ok(kycAcc.kyc.s3Key.startsWith(`kyc/9876543210/${acc.id}/`));

    const dl = await bankService.getKycDocumentUrl(acc.id);
    assert.ok(dl.downloadUrl.includes(kycAcc.kyc.s3Key));

    // 7. Admin freeze/unfreeze + oversight
    const adminToken = signAuthToken({ mobile: '9000000001', name: 'Claire Admin', role: 'admin' });
    localStorage.setItem(TOKEN_STORAGE_KEY, adminToken);

    const allAccs = await bankService.adminGetAllAccounts();
    assert.equal(allAccs.length, 1);

    const frozen = await bankService.adminToggleFreeze(acc.id, true, 'Compliance check');
    assert.equal(frozen.status, 'Frozen');

    const unfrozen = await bankService.adminToggleFreeze(acc.id, false);
    assert.equal(unfrozen.status, 'Active');

    const allTx = await bankService.adminGetAllTransactions();
    assert.equal(allTx.length, 3);
  });

  it('clears expired JWT tokens and emits AUTH_EXPIRED_EVENT on client expiry or 401', async () => {
    const expiredPayload = Buffer.from(
      JSON.stringify({ sub: '9876543210', exp: Math.floor(Date.now() / 1000) - 60 })
    ).toString('base64url');
    const expiredToken = `eyJhbGciOiJIUzI1NiJ9.${expiredPayload}.invalidsig`;

    assert.equal(isTokenExpired(expiredToken), true);
    localStorage.setItem(TOKEN_STORAGE_KEY, expiredToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ mobile: '9876543210', role: 'user' }));

    await assert.rejects(() => apiClient.get('/accounts'), /session has expired/i);
    assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), null);
    assert.equal(localStorage.getItem(USER_STORAGE_KEY), null);
    assert.equal(dispatchedEvents.some((e) => e.type === AUTH_EXPIRED_EVENT), true);
  });
});
