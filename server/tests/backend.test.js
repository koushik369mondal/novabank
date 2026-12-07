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
import { createPresignedUrl, setPresignerForTests } from '../src/handlers/uploads.js';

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
    if (cond.includes('attribute_not_exists(accountId)') && existing && !cond.includes('attribute_exists(mobile)')) return false;
    if (cond.includes('attribute_not_exists(accountId)') && existing && existing.accountId) return false;
    if (cond.includes('attribute_exists(accountId)') && !existing) return false;
    if (cond.includes('attribute_not_exists(transactionId)') && existing) return false;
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
        // Validate all conditions before mutating (atomic semantics)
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

describe('NovaBank AWS Serverless Backend', () => {
  let mockDb;

  beforeEach(() => {
    mockDb = createInMemoryDynamoClient();
    setDocClientForTests(mockDb);
    setPresignerForTests(async (cmd) => `https://s3.mock/${cmd.input.Bucket}/${cmd.input.Key}`);
  });

  it('registers users securely, rejects duplicate mobile, ignores client role escalation, and authenticates login', async () => {
    const regRes = await register(
      eventWith({
        body: {
          name: 'Aarav Mehta',
          mobile: '9876543210',
          password: 'Password1',
          role: 'admin', // Attempt privilege escalation
        },
      })
    );
    assert.equal(regRes.statusCode, 201);
    const regBody = JSON.parse(regRes.body);
    assert.equal(regBody.user.role, 'user'); // Forced to 'user'
    assert.equal(regBody.user.passwordHash, undefined);
    assert.ok(regBody.token);

    // Duplicate mobile blocked with 409
    const dupRes = await register(
      eventWith({
        body: { name: 'Dup User', mobile: '9876543210', password: 'Password1' },
      })
    );
    assert.equal(dupRes.statusCode, 409);

    // Wrong password rejected
    const badLogin = await login(
      eventWith({ body: { mobile: '9876543210', password: 'WrongPassword1' } })
    );
    assert.equal(badLogin.statusCode, 401);

    // Valid login succeeds
    const okLogin = await login(
      eventWith({ body: { mobile: '9876543210', password: 'Password1' } })
    );
    assert.equal(okLogin.statusCode, 200);
    assert.equal(JSON.parse(okLogin.body).user.mobile, '9876543210');

    // Verify scrypt helper directly
    const hashed = await hashPassword('Secret123');
    assert.equal(await verifyPassword('Secret123', hashed), true);
    assert.equal(await verifyPassword('Wrong123', hashed), false);
  });

  it('creates one account per mobile atomically with opening deposit transaction and supports get/update/list', async () => {
    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Priya Nair', mobile: '9911223344', password: 'Password1' } })
        )
      ).body
    );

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
    assert.equal(account.status, 'Active');

    // Duplicate account for same mobile blocked atomically (409)
    const dupAcc = await createAccount(
      eventWith({
        token: reg.token,
        body: { accountType: 'Platinum Checking', initialDeposit: 100 },
      })
    );
    assert.equal(dupAcc.statusCode, 409);

    // GET /accounts/{id}
    const getRes = await getAccountById(eventWith({ token: reg.token, id: account.accountId }));
    assert.equal(getRes.statusCode, 200);

    // PUT /accounts/{id}
    const putRes = await updateAccount(
      eventWith({
        token: reg.token,
        id: account.accountId,
        body: { name: 'Priya Nair Updated', email: 'priya@novabank.demo', nickname: 'Everyday' },
      })
    );
    assert.equal(putRes.statusCode, 200);
    assert.equal(JSON.parse(putRes.body).account.nickname, 'Everyday');

    // GET /accounts (customer sees only own account)
    const listRes = await listAccounts(eventWith({ token: reg.token }));
    assert.equal(listRes.statusCode, 200);
    assert.equal(JSON.parse(listRes.body).accounts.length, 1);
  });

  it('executes atomic deposits/withdrawals in integer paise, blocks overdrafts, and blocks frozen accounts', async () => {
    assert.equal(toPaise(19.99), 1999);

    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Karan Dev', mobile: '9822334455', password: 'Password1' } })
        )
      ).body
    );
    const acc = JSON.parse(
      (
        await createAccount(
          eventWith({ token: reg.token, body: { initialDepositPaise: 10000 } }) // 100.00
        )
      ).body
    ).account;

    // Deposit 50.25 (5025 paise)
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

    // Withdraw > balance rejected (400 INSUFFICIENT_FUNDS)
    const overWd = await withdraw(
      eventWith({
        token: reg.token,
        body: { accountId: acc.accountId, amountPaise: 15026 },
      })
    );
    assert.equal(overWd.statusCode, 400);
    assert.equal(JSON.parse(overWd.body).code, 'INSUFFICIENT_FUNDS');

    // Withdraw exact balance (15025 paise) -> 0 paise remaining
    const exactWd = await withdraw(
      eventWith({
        token: reg.token,
        body: { accountId: acc.accountId, amountPaise: 15025, remarks: 'Closeout' },
      })
    );
    assert.equal(exactWd.statusCode, 201);
    assert.equal(JSON.parse(exactWd.body).account.balancePaise, 0);

    // Non-admin cannot freeze (403)
    const userFreeze = await freezeAccount(
      eventWith({ token: reg.token, id: acc.accountId, body: { reason: 'Self freeze' } })
    );
    assert.equal(userFreeze.statusCode, 403);

    // Admin freezes account -> deposit/withdraw blocked (403)
    const adminToken = signAuthToken({ mobile: '9000000001', name: 'Claire Admin', role: 'admin' });
    const freezeRes = await freezeAccount(
      eventWith({
        token: adminToken,
        id: acc.accountId,
        body: { reason: 'Compliance investigation' },
      })
    );
    assert.equal(freezeRes.statusCode, 200);
    assert.equal(JSON.parse(freezeRes.body).account.status, 'Frozen');

    const frozenDep = await deposit(
      eventWith({ token: reg.token, body: { accountId: acc.accountId, amountPaise: 500 } })
    );
    assert.equal(frozenDep.statusCode, 403);
    assert.equal(JSON.parse(frozenDep.body).code, 'ACCOUNT_FROZEN');

    // Admin unfreezes -> deposit works again
    const unfreezeRes = await unfreezeAccount(eventWith({ token: adminToken, id: acc.accountId }));
    assert.equal(unfreezeRes.statusCode, 200);
    assert.equal(JSON.parse(unfreezeRes.body).account.status, 'Active');

    const postUnfreezeDep = await deposit(
      eventWith({ token: reg.token, body: { accountId: acc.accountId, amountPaise: 500 } })
    );
    assert.equal(postUnfreezeDep.statusCode, 201);

    // GET /transactions returns passbook entries
    const txListRes = await listTransactions(
      eventWith({ token: reg.token, query: { accountId: acc.accountId, limit: '10' } })
    );
    assert.equal(txListRes.statusCode, 200);
    const txList = JSON.parse(txListRes.body);
    assert.equal(txList.transactions.length, 4); // opening + deposit + exact wd + post-unfreeze deposit
  });

  it('issues private S3 presigned URLs only for PDF/JPG up to 2 MB', async () => {
    const reg = JSON.parse(
      (
        await register(
          eventWith({ body: { name: 'Elena Vance', mobile: '9855667788', password: 'Password1' } })
        )
      ).body
    );

    // Reject PNG
    const pngRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: { fileName: 'id.png', contentType: 'image/png', fileSize: 102400 },
      })
    );
    assert.equal(pngRes.statusCode, 400);
    assert.equal(JSON.parse(pngRes.body).code, 'UNSUPPORTED_FILE_TYPE');

    // Reject > 2 MB
    const bigRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: {
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 2 * 1024 * 1024 + 1,
        },
      })
    );
    assert.equal(bigRes.statusCode, 400);
    assert.equal(JSON.parse(bigRes.body).code, 'FILE_TOO_LARGE');

    // Accept valid PDF <= 2 MB
    const pdfRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: {
          fileName: 'passport.pdf',
          contentType: 'application/pdf',
          fileSize: 1024 * 500,
        },
      })
    );
    assert.equal(pdfRes.statusCode, 200);
    const pdfBody = JSON.parse(pdfRes.body);
    assert.ok(pdfBody.s3Key.startsWith('kyc/9855667788/'));
    assert.ok(pdfBody.uploadUrl.includes(pdfBody.s3Key));

    // Accept valid JPG <= 2 MB
    const jpgRes = await createPresignedUrl(
      eventWith({
        token: reg.token,
        body: {
          fileName: 'license.jpg',
          contentType: 'image/jpeg',
          fileSize: 2 * 1024 * 1024,
        },
      })
    );
    assert.equal(jpgRes.statusCode, 200);
  });
});
