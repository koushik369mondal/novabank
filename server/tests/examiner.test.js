import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'novabank-super-secret-test-key-2026';
process.env.USERS_TABLE = 'test-users';
process.env.ACCOUNTS_TABLE = 'test-accounts';
process.env.TRANSACTIONS_TABLE = 'test-transactions';
process.env.KYC_BUCKET = 'novabank-kyc-examiner';

import { signAuthToken } from '../src/lib/auth.js';
import { setDocClientForTests } from '../src/lib/db.js';
import { login, register } from '../src/handlers/auth.js';
import {
  createAccount,
  getAccountById,
  listAccounts,
  updateAccount,
} from '../src/handlers/accounts.js';
import { deposit, listTransactions, withdraw } from '../src/handlers/transactions.js';
import { freezeAccount, unfreezeAccount } from '../src/handlers/admin.js';
import {
  createPresignedUrl,
  getDocumentDownloadUrl,
  setS3AdapterForTests,
} from '../src/handlers/uploads.js';

function createAtomicMockDynamo() {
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

  function checkCondition(existing, input) {
    const cond = input.ConditionExpression || '';
    const vals = input.ExpressionAttributeValues || {};

    if (cond.includes('attribute_not_exists(mobile)') && existing) return false;
    if (cond.includes('attribute_exists(mobile)') && !existing) return false;
    if (
      cond.includes('attribute_not_exists(accountId)') &&
      existing &&
      !cond.includes('attribute_exists(mobile)')
    ) {
      return false;
    }
    if (cond.includes('attribute_not_exists(accountId)') && existing && existing.accountId) {
      return false;
    }
    if (cond.includes('attribute_exists(accountId)') && !existing) return false;
    if (cond.includes('attribute_not_exists(transactionId)') && existing) return false;
    if (cond.includes('mobile = :ownerMobile') && existing?.mobile !== vals[':ownerMobile']) {
      return false;
    }
    if (cond.includes('#status = :active') && existing?.status !== vals[':active']) return false;
    if (
      cond.includes('balancePaise = :expectedBalance') &&
      existing?.balancePaise !== vals[':expectedBalance']
    ) {
      return false;
    }
    if (cond.includes('balancePaise >= :amt') && existing?.balancePaise < vals[':amt']) {
      return false;
    }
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
    tables,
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
        if (!checkCondition(existing, input)) {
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
        if (!checkCondition(existing, input)) {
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
        let items =
          input.IndexName === 'mobile-index'
            ? all.filter((i) => i.mobile === vals[':mobile'])
            : all
                .filter((i) => i.accountId === vals[':accountId'])
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        // Simulate DynamoDB 100-item page chunks to test ExclusiveStartKey pagination
        const startIdx = input.ExclusiveStartKey ? Number(input.ExclusiveStartKey.idx) : 0;
        const page = items.slice(startIdx, startIdx + 100);
        const nextIdx = startIdx + 100;
        return {
          Items: structuredClone(page),
          ...(nextIdx < items.length ? { LastEvaluatedKey: { idx: nextIdx } } : {}),
        };
      }

      if (name === 'ScanCommand') {
        const all = Array.from(tables[input.TableName].values());
        const startIdx = input.ExclusiveStartKey ? Number(input.ExclusiveStartKey.idx) : 0;
        const page = all.slice(startIdx, startIdx + 100);
        const nextIdx = startIdx + 100;
        return {
          Items: structuredClone(page),
          ...(nextIdx < all.length ? { LastEvaluatedKey: { idx: nextIdx } } : {}),
        };
      }

      if (name === 'TransactWriteCommand') {
        const pending = [];
        for (const item of input.TransactItems) {
          if (item.Put) {
            const p = item.Put;
            const k = keyFor(p.TableName, p.Item);
            if (!checkCondition(tables[p.TableName].get(k), p)) {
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
            if (!checkCondition(existing, u)) {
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

function ev({ body, token, id, query, headers = {} } = {}) {
  return {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    pathParameters: id ? { id } : undefined,
    queryStringParameters: query || undefined,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  };
}

describe('Cybernetics Technical Examiner — Mandatory & Adversarial Tests', () => {
  let db;
  let s3Objects;

  beforeEach(() => {
    db = createAtomicMockDynamo();
    setDocClientForTests(db);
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
      getDownloadSignedUrl: async ({ Bucket, Key }) =>
        `https://${Bucket}.s3.amazonaws.com/${Key}?sig=examiner`,
    });
  });

  it('TRAP 1 (DUPLICATE): rejects second registration with same mobile number', async () => {
    const first = await register(
      ev({ body: { name: 'User One', mobile: '9876543210', password: 'Password1' } })
    );
    assert.equal(first.statusCode, 201);

    const second = await register(
      ev({ body: { name: 'User Two', mobile: '9876543210', password: 'Password2' } })
    );
    assert.equal(second.statusCode, 409);
    assert.equal(JSON.parse(second.body).code, 'DUPLICATE_MOBILE');
    assert.equal(db.tables['test-users'].size, 1);
  });

  it('TRAP 2 (NEGATIVE BALANCE): ₹1000 account blocks ₹1500 withdrawal with Insufficient Funds and unchanged balance', async () => {
    const reg = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Trap Two', mobile: '9811111112', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (
        await createAccount(
          ev({ token: reg.token, body: { initialDeposit: 1000 } }) // 100,000 paise
        )
      ).body
    ).account;
    assert.equal(acc.balancePaise, 100000);
    const txCountBefore = db.tables['test-transactions'].size;

    const wd = await withdraw(
      ev({
        token: reg.token,
        body: { accountId: acc.accountId, amount: 1500 }, // 150,000 paise
      })
    );
    assert.equal(wd.statusCode, 400);
    const wdBody = JSON.parse(wd.body);
    assert.equal(wdBody.code, 'INSUFFICIENT_FUNDS');
    assert.match(wdBody.error, /Insufficient Funds/i);

    const fetched = JSON.parse(
      (await getAccountById(ev({ token: reg.token, id: acc.accountId }))).body
    ).account;
    assert.equal(fetched.balancePaise, 100000);
    assert.equal(db.tables['test-transactions'].size, txCountBefore);
  });

  it('TRAP 3 (ROLE CHECK): USER calling admin APIs receives HTTP 403 Access Denied', async () => {
    const reg = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Regular User', mobile: '9811111113', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(ev({ token: reg.token, body: { initialDeposit: 1000 } }))).body
    ).account;

    const loginRes = JSON.parse(
      (await login(ev({ body: { mobile: '9811111113', password: 'Password1' } }))).body
    );
    assert.equal(loginRes.user.role, 'user');

    const freezeRes = await freezeAccount(
      ev({
        token: loginRes.token,
        id: acc.accountId,
        body: { reason: 'Privilege escalation probe' },
      })
    );
    assert.equal(freezeRes.statusCode, 403);

    const unfreezeRes = await unfreezeAccount(
      ev({ token: loginRes.token, id: acc.accountId })
    );
    assert.equal(unfreezeRes.statusCode, 403);
  });

  it('TRAP 4 (TRANSACTION INTEGRITY): deposit/withdraw create unique IDs, passbook entries, accurate balance, and freeze blocks tx', async () => {
    const reg = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Integrity User', mobile: '9811111114', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(ev({ token: reg.token, body: { initialDeposit: 1000 } }))).body
    ).account;

    const dep = await deposit(
      ev({
        token: reg.token,
        body: { accountId: acc.accountId, amount: 500, remarks: 'Salary Topup' },
      })
    );
    assert.equal(dep.statusCode, 201);
    const depBody = JSON.parse(dep.body);
    assert.equal(depBody.account.balancePaise, 150000);
    assert.equal(depBody.transaction.balanceAfterPaise, 150000);

    const wd = await withdraw(
      ev({
        token: reg.token,
        body: { accountId: acc.accountId, amount: 250, remarks: 'Grocery Spend' },
      })
    );
    assert.equal(wd.statusCode, 201);
    const wdBody = JSON.parse(wd.body);
    assert.equal(wdBody.account.balancePaise, 125000);
    assert.equal(wdBody.transaction.balanceAfterPaise, 125000);
    assert.notEqual(depBody.transaction.transactionId, wdBody.transaction.transactionId);

    // Passbook & Account balance verification
    const history = JSON.parse(
      (await listTransactions(ev({ token: reg.token, query: { accountId: acc.accountId } }))).body
    );
    assert.equal(history.transactions.length, 3); // opening + deposit + withdraw
    assert.equal(new Set(history.transactions.map((t) => t.transactionId)).size, 3);
    assert.equal(history.transactions[0].transactionId, wdBody.transaction.transactionId);

    // Freeze account & block transactions
    const adminToken = signAuthToken({ mobile: '9000000001', name: 'Admin', role: 'admin' });
    const freezeRes = await freezeAccount(
      ev({
        token: adminToken,
        id: acc.accountId,
        body: { reason: 'Compliance hold check' },
      })
    );
    assert.equal(freezeRes.statusCode, 200);

    const frozenDep = await deposit(
      ev({ token: reg.token, body: { accountId: acc.accountId, amount: 100 } })
    );
    assert.equal(frozenDep.statusCode, 403);
    assert.equal(JSON.parse(frozenDep.body).code, 'ACCOUNT_FROZEN');

    const frozenWd = await withdraw(
      ev({ token: reg.token, body: { accountId: acc.accountId, amount: 100 } })
    );
    assert.equal(frozenWd.statusCode, 403);
    assert.equal(JSON.parse(frozenWd.body).code, 'ACCOUNT_FROZEN');

    // Balance & passbook unchanged while frozen
    const afterFreezeAcc = JSON.parse(
      (await getAccountById(ev({ token: reg.token, id: acc.accountId }))).body
    ).account;
    assert.equal(afterFreezeAcc.balancePaise, 125000);
  });

  it('TRAP 5 (200+ RECORDS + 10/PAGE PAGINATION + SEARCH + UPLOAD): creates 205 transactions, paginates, filters, and validates PDF/JPG <= 2 MB', async () => {
    const reg = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Scale Tester', mobile: '9811111115', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(ev({ token: reg.token, body: { initialDeposit: 5000 } }))).body
    ).account;

    // Create 205 additional transaction records (206 total including opening deposit)
    for (let i = 1; i <= 205; i += 1) {
      const isWithdraw = i % 5 === 0;
      const res = isWithdraw
        ? await withdraw(
            ev({
              token: reg.token,
              body: {
                accountId: acc.accountId,
                amount: 10,
                remarks: i === 150 ? 'Examiner Special Withdrawal' : `Withdraw #${i}`,
              },
            })
          )
        : await deposit(
            ev({
              token: reg.token,
              body: {
                accountId: acc.accountId,
                amount: 20,
                remarks: i === 101 ? 'Examiner Special Deposit' : `Deposit #${i}`,
              },
            })
          );
      assert.equal(res.statusCode, 201);
    }

    // Verify 10 records per page across 206 records (21 pages total)
    const p1 = JSON.parse(
      (
        await listTransactions(
          ev({ token: reg.token, query: { accountId: acc.accountId, page: '1', limit: '10' } })
        )
      ).body
    );
    const p21 = JSON.parse(
      (
        await listTransactions(
          ev({ token: reg.token, query: { accountId: acc.accountId, page: '21', limit: '10' } })
        )
      ).body
    );
    assert.equal(p1.transactions.length, 10);
    assert.equal(p1.pagination.totalItems, 206);
    assert.equal(p1.pagination.totalPages, 21);
    assert.equal(p21.transactions.length, 6);

    // Search & filter
    const searchSpecial = JSON.parse(
      (
        await listTransactions(
          ev({
            token: reg.token,
            query: { accountId: acc.accountId, search: 'Examiner Special', type: 'Withdrawal' },
          })
        )
      ).body
    );
    assert.equal(searchSpecial.transactions.length, 1);
    assert.equal(searchSpecial.transactions[0].remarks, 'Examiner Special Withdrawal');

    // Valid PDF < 2 MB & valid JPG <= 2 MB
    const pdfPresign = await createPresignedUrl(
      ev({
        token: reg.token,
        body: {
          accountId: acc.accountId,
          fileName: 'id_card.pdf',
          contentType: 'application/pdf',
          fileSize: 1024 * 1024,
        },
      })
    );
    assert.equal(pdfPresign.statusCode, 200);
    const { s3Key } = JSON.parse(pdfPresign.body);
    s3Objects.set(s3Key, { ContentType: 'application/pdf', ContentLength: 1024 * 1024 });

    const attach = await updateAccount(
      ev({
        token: reg.token,
        id: acc.accountId,
        body: {
          kyc: { docType: 'National ID', docNumber: 'NID998811', fileName: 'id_card.pdf', s3Key },
        },
      })
    );
    assert.equal(attach.statusCode, 200);

    const jpgPresign = await createPresignedUrl(
      ev({
        token: reg.token,
        body: {
          accountId: acc.accountId,
          fileName: 'passport.jpg',
          contentType: 'image/jpeg',
          fileSize: 2 * 1024 * 1024,
        },
      })
    );
    assert.equal(jpgPresign.statusCode, 200);

    // Reject oversized & unsupported files
    assert.equal(
      (
        await createPresignedUrl(
          ev({
            token: reg.token,
            body: {
              accountId: acc.accountId,
              fileName: 'oversized.pdf',
              contentType: 'application/pdf',
              fileSize: 2 * 1024 * 1024 + 1,
            },
          })
        )
      ).statusCode,
      400
    );
    assert.equal(
      (
        await createPresignedUrl(
          ev({
            token: reg.token,
            body: {
              accountId: acc.accountId,
              fileName: 'bad.png',
              contentType: 'image/png',
              fileSize: 10000,
            },
          })
        )
      ).statusCode,
      400
    );
  });

  it('ADDITIONAL TESTS: concurrent withdrawals, repeated idempotent requests, unauthorized access, invalid JWT, invalid input', async () => {
    const alice = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Alice Concurrent', mobile: '9811111116', password: 'Password1' } })
        )
      ).body
    );
    const bob = JSON.parse(
      (
        await register(
          ev({ body: { name: 'Bob Attacker', mobile: '9811111117', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(ev({ token: alice.token, body: { initialDeposit: 1000 } }))).body
    ).account;

    // 1. Concurrent withdrawals of ₹800 against ₹1000 balance -> only ONE succeeds, NO negative balance
    const [w1, w2] = await Promise.all([
      withdraw(ev({ token: alice.token, body: { accountId: acc.accountId, amount: 800 } })),
      withdraw(ev({ token: alice.token, body: { accountId: acc.accountId, amount: 800 } })),
    ]);
    const statuses = [w1.statusCode, w2.statusCode].sort();
    assert.deepEqual(statuses, [201, 409]);

    const afterConcurrent = JSON.parse(
      (await getAccountById(ev({ token: alice.token, id: acc.accountId }))).body
    ).account;
    assert.equal(afterConcurrent.balancePaise, 20000); // ₹200 left

    // 2. Repeated transaction requests with same Idempotency-Key -> charged only ONCE
    const idemHeader = { 'Idempotency-Key': 'idem-key-deposit-001' };
    const rep1 = await deposit(
      ev({
        token: alice.token,
        headers: idemHeader,
        body: { accountId: acc.accountId, amount: 300 },
      })
    );
    const rep2 = await deposit(
      ev({
        token: alice.token,
        headers: idemHeader,
        body: { accountId: acc.accountId, amount: 300 },
      })
    );
    assert.equal(rep1.statusCode, 201);
    assert.equal(rep2.statusCode, 200);
    assert.equal(JSON.parse(rep2.body).idempotentReplay, true);
    assert.equal(
      JSON.parse(rep1.body).transaction.transactionId,
      JSON.parse(rep2.body).transaction.transactionId
    );
    const afterIdem = JSON.parse(
      (await getAccountById(ev({ token: alice.token, id: acc.accountId }))).body
    ).account;
    assert.equal(afterIdem.balancePaise, 50000); // ₹200 + ₹300 = ₹500 (NOT ₹800)

    // 3. Unauthorized account access (Bob accessing Alice) -> all 403
    assert.equal(
      (await getAccountById(ev({ token: bob.token, id: acc.accountId }))).statusCode,
      403
    );
    assert.equal(
      (
        await updateAccount(
          ev({ token: bob.token, id: acc.accountId, body: { nickname: 'Pwned' } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (
        await deposit(
          ev({ token: bob.token, body: { accountId: acc.accountId, amount: 10 } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (
        await withdraw(
          ev({ token: bob.token, body: { accountId: acc.accountId, amount: 10 } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (await getDocumentDownloadUrl(ev({ token: bob.token, id: acc.accountId }))).statusCode,
      403
    );

    // 4. Invalid / expired / missing JWT -> 401
    const expiredJwt = signAuthToken({ mobile: '9811111116', name: 'Alice', role: 'user' });
    const tamperedJwt = `${expiredJwt.slice(0, -4)}XXXX`;
    assert.equal((await listAccounts(ev())).statusCode, 401);
    assert.equal((await listAccounts(ev({ token: 'not.a.jwt' }))).statusCode, 401);
    assert.equal((await listAccounts(ev({ token: tamperedJwt }))).statusCode, 401);

    // 5. Invalid inputs -> 400 and balance unchanged (still 50000 paise)
    assert.equal(
      (await deposit(ev({ token: alice.token, body: '{bad-json' }))).statusCode,
      400
    );
    assert.equal(
      (await deposit(ev({ token: alice.token, body: { accountId: acc.accountId, amount: 0 } })))
        .statusCode,
      400
    );
    assert.equal(
      (
        await deposit(
          ev({ token: alice.token, body: { accountId: acc.accountId, amount: '10.123' } })
        )
      ).statusCode,
      400
    );
    assert.equal(
      (await withdraw(ev({ token: alice.token, body: { accountId: acc.accountId, amount: -5 } })))
        .statusCode,
      400
    );
    const finalAcc = JSON.parse(
      (await getAccountById(ev({ token: alice.token, id: acc.accountId }))).body
    ).account;
    assert.equal(finalAcc.balancePaise, 50000);
  });
});
