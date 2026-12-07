import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'novabank-super-secret-test-key-2026';
process.env.USERS_TABLE = 'test-users';
process.env.ACCOUNTS_TABLE = 'test-accounts';
process.env.TRANSACTIONS_TABLE = 'test-transactions';
process.env.KYC_BUCKET = 'test-kyc-bucket';

import { hashPassword, signAuthToken, verifyPassword } from '../src/lib/auth.js';
import { setDocClientForTests } from '../src/lib/db.js';
import { toPaise } from '../src/lib/validation.js';
import { login, register } from '../src/handlers/auth.js';
import {
  createAccount,
  getAccountById,
  listAccounts,
  updateAccount,
} from '../src/handlers/accounts.js';
import { deposit, listTransactions, withdraw } from '../src/handlers/transactions.js';
import { freezeAccount, unfreezeAccount } from '../src/handlers/admin.js';
import { createPresignedUrl, setS3AdapterForTests } from '../src/handlers/uploads.js';

function createInMemoryDynamoClient() {
  const tables = {
    'test-users': new Map(),
    'test-accounts': new Map(),
    'test-transactions': new Map(),
  };

  const keyFor = (table, itemOrKey) => {
    if (table === 'test-users') return itemOrKey.mobile;
    if (table === 'test-accounts') return itemOrKey.accountId;
    if (table === 'test-transactions') return itemOrKey.transactionId;
    throw new Error(`Unknown table ${table}`);
  };

  function checkCondition(table, existing, input) {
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
    if (cond.includes('balancePaise >= :amt') && existing?.balancePaise < vals[':amt']) return false;
    return true;
  }

  function applyUpdate(existing, input) {
    const next = structuredClone(existing);
    const expr = input.UpdateExpression.replace(/^SET\s+/i, '');
    const vals = input.ExpressionAttributeValues || {};
    const names = input.ExpressionAttributeNames || {};

    for (const part of expr.split(',').map((s) => s.trim())) {
      const [rawLeft, rawRight] = part.split('=').map((s) => s.trim());
      const field = names[rawLeft] || rawLeft;
      if (rawRight.includes('+')) {
        const [lhs, rhs] = rawRight.split('+').map((s) => s.trim());
        next[field] = Number(next[lhs]) + Number(vals[rhs]);
      } else if (rawRight.includes('-')) {
        const [lhs, rhs] = rawRight.split('-').map((s) => s.trim());
        next[field] = Number(next[lhs]) - Number(vals[rhs]);
      } else {
        next[field] = vals[rawRight];
      }
    }
    return next;
  }

  return {
    tables,
    async send(command) {
      const name = command.constructor.name;
      const input = command.input;

      if (name === 'GetCommand') {
        const k = keyFor(input.TableName, input.Key);
        const item = tables[input.TableName].get(k);
        return { Item: item ? structuredClone(item) : undefined };
      }

      if (name === 'PutCommand') {
        const k = keyFor(input.TableName, input.Item);
        const existing = tables[input.TableName].get(k);
        if (!checkCondition(input.TableName, existing, input)) {
          const err = new Error('Condition failed');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        tables[input.TableName].set(k, structuredClone(input.Item));
        return {};
      }

      if (name === 'UpdateCommand') {
        const k = keyFor(input.TableName, input.Key);
        const existing = tables[input.TableName].get(k);
        if (!checkCondition(input.TableName, existing, input)) {
          const err = new Error('Condition failed');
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
        let matched = all;
        if (input.IndexName === 'mobile-index') {
          matched = all.filter((i) => i.mobile === vals[':mobile']);
        } else if (input.IndexName === 'accountId-createdAt-index') {
          matched = all
            .filter((i) => i.accountId === vals[':accountId'])
            .sort((a, b) =>
              input.ScanIndexForward === false
                ? b.createdAt.localeCompare(a.createdAt)
                : a.createdAt.localeCompare(b.createdAt)
            );
        }
        return { Items: structuredClone(matched) };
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
            const existing = tables[p.TableName].get(k);
            if (!checkCondition(p.TableName, existing, p)) {
              const err = new Error('Transaction canceled');
              err.name = 'TransactionCanceledException';
              err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
              throw err;
            }
            pending.push(() => tables[p.TableName].set(k, structuredClone(p.Item)));
          } else if (item.Update) {
            const u = item.Update;
            const k = keyFor(u.TableName, u.Key);
            const existing = tables[u.TableName].get(k);
            if (!checkCondition(u.TableName, existing, u)) {
              const err = new Error('Transaction canceled');
              err.name = 'TransactionCanceledException';
              err.CancellationReasons = [{ Code: 'ConditionalCheckFailed' }];
              throw err;
            }
            const updated = applyUpdate(existing, u);
            pending.push(() => tables[u.TableName].set(k, updated));
          }
        }
        pending.forEach((fn) => fn());
        return {};
      }

      throw new Error(`Unsupported command: ${name}`);
    },
  };
}

function eventWith({ body = null, token = null, id = null, query = null } = {}) {
  return {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    pathParameters: id ? { id } : undefined,
    queryStringParameters: query || undefined,
    body: body ? JSON.stringify(body) : undefined,
  };
}

describe('NovaBank AWS Serverless Backend — Complete 12-Scenario QA', () => {
  let mockDb;

  beforeEach(() => {
    mockDb = createInMemoryDynamoClient();
    setDocClientForTests(mockDb);
    setS3AdapterForTests({
      createPresignedPost: async ({ Bucket, Key, Fields }) => ({
        url: `https://${Bucket}.s3.amazonaws.com/`,
        fields: { ...Fields, key: Key },
      }),
      headObject: async () => ({ ContentType: 'application/pdf', ContentLength: 512000 }),
      getDownloadSignedUrl: async ({ Bucket, Key }) => `https://${Bucket}.s3.amazonaws.com/${Key}?sig=ok`,
    });
  });

  it('1 & 2. User registration, login, and duplicate mobile prevention via conditional write', async () => {
    const regRes = await register(
      eventWith({
        body: {
          name: 'Aarav Mehta',
          mobile: '9876543210',
          password: 'Password1',
          role: 'admin', // Ignored on public registration
        },
      })
    );
    assert.equal(regRes.statusCode, 201);
    const regBody = JSON.parse(regRes.body);
    assert.equal(regBody.user.role, 'user');
    assert.equal(regBody.user.passwordHash, undefined);
    assert.ok(regBody.token);

    // Duplicate mobile blocked with 409 Conflict
    const dupRes = await register(
      eventWith({
        body: { name: 'Dup User', mobile: '9876543210', password: 'Password1' },
      })
    );
    assert.equal(dupRes.statusCode, 409);
    assert.equal(JSON.parse(dupRes.body).code, 'DUPLICATE_MOBILE');

    // Unknown mobile and wrong password both return 401
    const unknownLogin = await login(
      eventWith({ body: { mobile: '9999999999', password: 'Password1' } })
    );
    assert.equal(unknownLogin.statusCode, 401);

    const badLogin = await login(
      eventWith({ body: { mobile: '9876543210', password: 'WrongPassword1' } })
    );
    assert.equal(badLogin.statusCode, 401);

    // Valid login returns 200 + JWT
    const okLogin = await login(
      eventWith({ body: { mobile: '9876543210', password: 'Password1' } })
    );
    assert.equal(okLogin.statusCode, 200);
    assert.equal(JSON.parse(okLogin.body).user.mobile, '9876543210');

    const hashed = await hashPassword('Secret123');
    assert.equal(await verifyPassword('Secret123', hashed), true);
    assert.equal(await verifyPassword('Wrong123', hashed), false);
  });

  it('3 & 4. Account creation (atomic + duplicate block), retrieval, and editing with immutable field guards', async () => {
    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Priya Nair', mobile: '9911223344', password: 'Password1' } })
        )
      ).body
    );

    // Negative initial deposit rejected (400)
    const negAcc = await createAccount(
      eventWith({ token: reg.token, body: { initialDeposit: -10 } })
    );
    assert.equal(negAcc.statusCode, 400);

    // Valid creation (201)
    const createRes = await createAccount(
      eventWith({
        token: reg.token,
        body: {
          accountType: 'Premier Savings',
          nickname: 'Primary Account',
          branchName: 'San Francisco Digital Hub',
          initialDeposit: 500.25,
        },
      })
    );
    assert.equal(createRes.statusCode, 201);
    const { account } = JSON.parse(createRes.body);
    assert.equal(account.balancePaise, 50025);

    // Duplicate account for same mobile blocked atomically (409)
    const dupAcc = await createAccount(
      eventWith({ token: reg.token, body: { accountType: 'Platinum Checking', initialDeposit: 100 } })
    );
    assert.equal(dupAcc.statusCode, 409);

    // Retrieve account by ID (200) & unknown ID (404)
    const getRes = await getAccountById(eventWith({ token: reg.token, id: account.accountId }));
    assert.equal(getRes.statusCode, 200);
    const missingGet = await getAccountById(eventWith({ token: reg.token, id: 'ACC-DOESNOTEXIST' }));
    assert.equal(missingGet.statusCode, 404);

    // Reject immutable fields on edit (400)
    const tamperedEdit = await updateAccount(
      eventWith({
        token: reg.token,
        id: account.accountId,
        body: { balancePaise: 99999999 },
      })
    );
    assert.equal(tamperedEdit.statusCode, 400);
    assert.equal(JSON.parse(tamperedEdit.body).code, 'IMMUTABLE_FIELD');

    // Valid edit updates Accounts and Users atomically
    const putRes = await updateAccount(
      eventWith({
        token: reg.token,
        id: account.accountId,
        body: {
          name: 'Priya Nair Updated',
          email: 'priya@novabank.demo',
          address: '420 Market St',
          nickname: 'Everyday Savings',
        },
      })
    );
    assert.equal(putRes.statusCode, 200);
    assert.equal(JSON.parse(putRes.body).account.nickname, 'Everyday Savings');
    assert.equal(mockDb.tables['test-users'].get('9911223344').email, 'priya@novabank.demo');

    const listRes = await listAccounts(eventWith({ token: reg.token }));
    assert.equal(listRes.statusCode, 200);
    assert.equal(JSON.parse(listRes.body).accounts.length, 1);
  });

  it('5, 6, 7 & 8. Integer-paise deposit, withdrawal, exact balance, unique IDs, and atomic passbook rollback', async () => {
    assert.equal(toPaise(19.99), 1999);

    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Karan Dev', mobile: '9822334455', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(eventWith({ token: reg.token, body: { initialDepositPaise: 10000 } }))).body
    ).account;

    // 5. Deposit 50.25 -> 15025 paise
    const depRes = await deposit(
      eventWith({
        token: reg.token,
        body: { accountId: acc.accountId, amount: '50.25', remarks: 'Bonus' },
      })
    );
    assert.equal(depRes.statusCode, 201);
    const depBody = JSON.parse(depRes.body);
    assert.equal(depBody.account.balancePaise, 15025);
    assert.equal(depBody.transaction.balanceAfterPaise, 15025);

    // Zero/negative deposits rejected (400) without touching balance
    for (const badBody of [
      { accountId: acc.accountId, amountPaise: 0 },
      { accountId: acc.accountId, amount: -50 },
      { accountId: acc.accountId, amount: '10.999' },
    ]) {
      const badDep = await deposit(eventWith({ token: reg.token, body: badBody }));
      assert.equal(badDep.statusCode, 400);
    }
    assert.equal(mockDb.tables['test-accounts'].get(acc.accountId).balancePaise, 15025);

    // 6. Over-balance withdrawal rejected (400 INSUFFICIENT_FUNDS)
    const overWd = await withdraw(
      eventWith({ token: reg.token, body: { accountId: acc.accountId, amountPaise: 15026 } })
    );
    assert.equal(overWd.statusCode, 400);
    assert.equal(JSON.parse(overWd.body).code, 'INSUFFICIENT_FUNDS');
    assert.equal(mockDb.tables['test-accounts'].get(acc.accountId).balancePaise, 15025);

    // Exact balance withdrawal succeeds to 0 paise
    const exactWd = await withdraw(
      eventWith({
        token: reg.token,
        body: { accountId: acc.accountId, amountPaise: 15025, remarks: 'Closeout' },
      })
    );
    assert.equal(exactWd.statusCode, 201);
    assert.equal(JSON.parse(exactWd.body).account.balancePaise, 0);

    // 7. Rapid deposits generate strictly unique transaction IDs & atomic passbook records
    const ids = new Set();
    for (let i = 0; i < 10; i += 1) {
      const res = await deposit(
        eventWith({ token: reg.token, body: { accountId: acc.accountId, amountPaise: 1000 } })
      );
      assert.equal(res.statusCode, 201);
      ids.add(JSON.parse(res.body).transaction.transactionId);
    }
    assert.equal(ids.size, 10);

    // 8. Simulate TransactWrite failure on passbook Put -> verify account balance does NOT change
    const realSend = mockDb.send.bind(mockDb);
    const balanceBeforeFault = mockDb.tables['test-accounts'].get(acc.accountId).balancePaise;
    const txCountBeforeFault = mockDb.tables['test-transactions'].size;
    mockDb.send = async (cmd) => {
      if (cmd.constructor.name === 'TransactWriteCommand') {
        const err = new Error('Simulated DynamoDB transaction cancel');
        err.name = 'TransactionCanceledException';
        err.CancellationReasons = [{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }];
        throw err;
      }
      return realSend(cmd);
    };
    const faultRes = await deposit(
      eventWith({ token: reg.token, body: { accountId: acc.accountId, amountPaise: 5000 } })
    );
    assert.equal(faultRes.statusCode, 409);
    mockDb.send = realSend;
    assert.equal(mockDb.tables['test-accounts'].get(acc.accountId).balancePaise, balanceBeforeFault);
    assert.equal(mockDb.tables['test-transactions'].size, txCountBeforeFault);
  });

  it('9, 10, 11 & 12. Admin listing, freeze/unfreeze, search & pagination, and user/admin access restrictions', async () => {
    const regA = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Customer One', mobile: '9811111111', password: 'Password1' } })
        )
      ).body
    );
    const regB = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Customer Two', mobile: '9822222222', password: 'Password1' } })
        )
      ).body
    );

    const accA = JSON.parse(
      (await createAccount(eventWith({ token: regA.token, body: { initialDepositPaise: 50000 } }))).body
    ).account;
    const accB = JSON.parse(
      (await createAccount(eventWith({ token: regB.token, body: { initialDepositPaise: 25000 } }))).body
    ).account;

    // Generate 14 more transactions on accA (total 15 on accA + 1 on accB = 16)
    for (let i = 1; i <= 14; i += 1) {
      const r = await deposit(
        eventWith({
          token: regA.token,
          body: {
            accountId: accA.accountId,
            amountPaise: 100 * i,
            remarks: i === 7 ? 'Payroll Settlement' : `Deposit #${i}`,
          },
        })
      );
      assert.equal(r.statusCode, 201);
    }

    // 12. Unauthenticated & tampered JWT rejected (401)
    assert.equal((await listAccounts(eventWith())).statusCode, 401);
    assert.equal((await listAccounts(eventWith({ token: 'bad.jwt.token' }))).statusCode, 401);

    // 12. Cross-customer access blocked (403)
    assert.equal(
      (await getAccountById(eventWith({ token: regB.token, id: accA.accountId }))).statusCode,
      403
    );
    assert.equal(
      (
        await updateAccount(
          eventWith({ token: regB.token, id: accA.accountId, body: { nickname: 'Hijack' } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (
        await deposit(
          eventWith({ token: regB.token, body: { accountId: accA.accountId, amountPaise: 100 } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (
        await listTransactions(
          eventWith({ token: regB.token, query: { accountId: accA.accountId } })
        )
      ).statusCode,
      403
    );

    // 12. Non-admin cannot freeze or unfreeze (403)
    assert.equal(
      (
        await freezeAccount(
          eventWith({ token: regA.token, id: accA.accountId, body: { reason: 'Self freeze' } })
        )
      ).statusCode,
      403
    );

    // 12. Admin cannot deposit or withdraw on customer account (403)
    const adminToken = signAuthToken({ mobile: '9000000001', name: 'Claire Admin', role: 'admin' });
    assert.equal(
      (
        await deposit(
          eventWith({ token: adminToken, body: { accountId: accA.accountId, amountPaise: 100 } })
        )
      ).statusCode,
      403
    );
    assert.equal(
      (
        await withdraw(
          eventWith({ token: adminToken, body: { accountId: accA.accountId, amountPaise: 100 } })
        )
      ).statusCode,
      403
    );

    // 10. Admin freeze & unfreeze + frozen account transaction blocking
    const freezeRes = await freezeAccount(
      eventWith({
        token: adminToken,
        id: accA.accountId,
        body: { reason: 'AML review required' },
      })
    );
    assert.equal(freezeRes.statusCode, 200);
    assert.equal(JSON.parse(freezeRes.body).account.status, 'Frozen');

    const frozenDep = await deposit(
      eventWith({ token: regA.token, body: { accountId: accA.accountId, amountPaise: 500 } })
    );
    assert.equal(frozenDep.statusCode, 403);
    assert.equal(JSON.parse(frozenDep.body).code, 'ACCOUNT_FROZEN');

    const frozenWd = await withdraw(
      eventWith({ token: regA.token, body: { accountId: accA.accountId, amountPaise: 500 } })
    );
    assert.equal(frozenWd.statusCode, 403);
    assert.equal(JSON.parse(frozenWd.body).code, 'ACCOUNT_FROZEN');

    const unfreezeRes = await unfreezeAccount(eventWith({ token: adminToken, id: accA.accountId }));
    assert.equal(unfreezeRes.statusCode, 200);
    assert.equal(JSON.parse(unfreezeRes.body).account.status, 'Active');

    // 11. Customer search & 10-per-page pagination on accA (15 total records)
    const page1 = JSON.parse(
      (
        await listTransactions(
          eventWith({ token: regA.token, query: { accountId: accA.accountId, page: '1', limit: '10' } })
        )
      ).body
    );
    const page2 = JSON.parse(
      (
        await listTransactions(
          eventWith({ token: regA.token, query: { accountId: accA.accountId, page: '2', limit: '10' } })
        )
      ).body
    );
    assert.equal(page1.transactions.length, 10);
    assert.equal(page2.transactions.length, 5);
    assert.equal(page1.pagination.totalItems, 15);
    assert.equal(page1.pagination.totalPages, 2);

    const searchRes = JSON.parse(
      (
        await listTransactions(
          eventWith({ token: regA.token, query: { search: 'Payroll' } })
        )
      ).body
    );
    assert.equal(searchRes.transactions.length, 1);
    assert.equal(searchRes.transactions[0].amountPaise, 700);

    // 9. Admin global transaction listing across both accA and accB (16 records total)
    const adminTxRes = JSON.parse(
      (await listTransactions(eventWith({ token: adminToken, query: { limit: '20' } }))).body
    );
    assert.equal(adminTxRes.transactions.length, 16);
    assert.ok(adminTxRes.transactions.some((t) => t.accountId === accB.accountId));

    // Admin global accounts listing
    const adminAccs = JSON.parse((await listAccounts(eventWith({ token: adminToken }))).body);
    assert.equal(adminAccs.accounts.length, 2);
  });

  it('enforces private S3 presigned POST rules (PDF/JPG only, <= 2 MB)', async () => {
    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Elena Vance', mobile: '9855667788', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (await createAccount(eventWith({ token: reg.token, body: { initialDeposit: 100 } }))).body
    ).account;

    const pngRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: { accountId: acc.accountId, fileName: 'id.png', contentType: 'image/png', fileSize: 102400 },
      })
    );
    assert.equal(pngRes.statusCode, 400);

    const bigRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: {
          accountId: acc.accountId,
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 2 * 1024 * 1024 + 1,
        },
      })
    );
    assert.equal(bigRes.statusCode, 400);

    const pdfRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: {
          accountId: acc.accountId,
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 1024 * 500,
        },
      })
    );
    assert.equal(pdfRes.statusCode, 200);
    const pdfBody = JSON.parse(pdfRes.body);
    assert.equal(pdfBody.method, 'POST');
    assert.ok(pdfBody.s3Key.startsWith(`kyc/9855667788/${acc.accountId}/`));
  });
});
