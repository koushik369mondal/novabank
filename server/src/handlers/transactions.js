import crypto from 'node:crypto';
import {
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { authenticate } from '../lib/auth.js';
import { generateId, getDocClient, getTableNames, nextIsoTimestamp } from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import { validateTransactionBody } from '../lib/validation.js';

function assertCanTransact(account, claims) {
  if (!account) {
    throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Bank account not found.');
  }
  if (account.mobile !== claims.mobile) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'Only the account owner can initiate deposits or withdrawals.'
    );
  }
  if (account.status === 'Frozen') {
    throw new HttpError(
      403,
      'ACCOUNT_FROZEN',
      `Account ${account.accountNumber} is frozen. ${
        account.freezeReason || 'Transactions are disabled until unfrozen by an administrator.'
      }`
    );
  }
}

function extractIdempotencyKey(event, body) {
  const headers = event?.headers || {};
  const raw =
    headers['idempotency-key'] ||
    headers['Idempotency-Key'] ||
    body.idempotencyKey ||
    '';
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.length > 128) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Idempotency-Key must be 128 chars or fewer.');
  }
  return trimmed;
}

function deriveIdempotentTxId(mobile, idempotencyKey) {
  const digest = crypto
    .createHash('sha256')
    .update(`${mobile}:${idempotencyKey}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  return `TXN-${digest}`;
}

async function checkIdempotentReplay({
  db,
  transactionsTable,
  accountsTable,
  transactionId,
  accountId,
  type,
  amountPaise,
}) {
  const existingRes = await db.send(
    new GetCommand({
      TableName: transactionsTable,
      Key: { transactionId },
    })
  );
  const existing = existingRes?.Item;
  if (!existing) return null;

  if (
    existing.accountId !== accountId ||
    existing.type !== type ||
    existing.amountPaise !== amountPaise
  ) {
    throw new HttpError(
      409,
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key was already used for a different transaction.'
    );
  }

  const accRes = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );
  return {
    account: accRes?.Item,
    transaction: existing,
    idempotentReplay: true,
  };
}

export const deposit = withHandler(async (event) => {
  const claims = authenticate(event);
  const body = parseJsonBody(event);
  const { accountId, amountPaise, mode, remarks } = validateTransactionBody(
    body,
    'Instant Transfer'
  );
  const idempotencyKey = extractIdempotencyKey(event, body);

  const db = getDocClient();
  const { accountsTable, transactionsTable } = getTableNames();

  const transactionId = idempotencyKey
    ? deriveIdempotentTxId(claims.mobile, idempotencyKey)
    : generateId('TXN');

  if (idempotencyKey) {
    const replay = await checkIdempotentReplay({
      db,
      transactionsTable,
      accountsTable,
      transactionId,
      accountId,
      type: 'Deposit',
      amountPaise,
    });
    if (replay) {
      return json(200, replay);
    }
  }

  const accRes = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );
  const account = accRes?.Item;
  assertCanTransact(account, claims);

  const currentBalancePaise = Number(account.balancePaise);
  if (!Number.isSafeInteger(currentBalancePaise) || currentBalancePaise < 0) {
    throw new HttpError(500, 'INVALID_ACCOUNT_STATE', 'Account balance integrity check failed.');
  }

  const nextBalancePaise = currentBalancePaise + amountPaise;
  if (!Number.isSafeInteger(nextBalancePaise)) {
    throw new HttpError(400, 'BALANCE_OVERFLOW', 'Balance limit exceeded.');
  }

  const now = nextIsoTimestamp();
  const transactionItem = {
    transactionId,
    accountId: account.accountId,
    mobile: account.mobile,
    accountNumber: account.accountNumber,
    type: 'Deposit',
    amountPaise,
    balanceAfterPaise: nextBalancePaise,
    mode,
    remarks: remarks || `Deposit via ${mode}`,
    status: 'Completed',
    createdAt: now,
  };

  try {
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: accountsTable,
              Key: { accountId },
              UpdateExpression: 'SET balancePaise = balancePaise + :amt, updatedAt = :now',
              ConditionExpression:
                'attribute_exists(accountId) AND mobile = :ownerMobile AND #status = :active AND balancePaise = :expectedBalance',
              ExpressionAttributeNames: {
                '#status': 'status',
              },
              ExpressionAttributeValues: {
                ':amt': amountPaise,
                ':now': now,
                ':ownerMobile': claims.mobile,
                ':active': 'Active',
                ':expectedBalance': currentBalancePaise,
              },
            },
          },
          {
            Put: {
              TableName: transactionsTable,
              Item: transactionItem,
              ConditionExpression: 'attribute_not_exists(transactionId)',
            },
          },
        ],
      })
    );
  } catch (err) {
    if (err?.name === 'TransactionCanceledException') {
      if (idempotencyKey) {
        const replay = await checkIdempotentReplay({
          db,
          transactionsTable,
          accountsTable,
          transactionId,
          accountId,
          type: 'Deposit',
          amountPaise,
        });
        if (replay) return json(200, replay);
      }
      throw new HttpError(
        409,
        'TRANSACTION_CONFLICT',
        'Account status or balance changed concurrently. Please retry.'
      );
    }
    throw err;
  }

  return json(201, {
    account: {
      ...account,
      balancePaise: nextBalancePaise,
      updatedAt: now,
    },
    transaction: transactionItem,
  });
});

export const withdraw = withHandler(async (event) => {
  const claims = authenticate(event);
  const body = parseJsonBody(event);
  const { accountId, amountPaise, mode, remarks } = validateTransactionBody(
    body,
    'Bank Withdrawal'
  );
  const idempotencyKey = extractIdempotencyKey(event, body);

  const db = getDocClient();
  const { accountsTable, transactionsTable } = getTableNames();

  const transactionId = idempotencyKey
    ? deriveIdempotentTxId(claims.mobile, idempotencyKey)
    : generateId('TXN');

  if (idempotencyKey) {
    const replay = await checkIdempotentReplay({
      db,
      transactionsTable,
      accountsTable,
      transactionId,
      accountId,
      type: 'Withdrawal',
      amountPaise,
    });
    if (replay) {
      return json(200, replay);
    }
  }

  const accRes = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );
  const account = accRes?.Item;
  assertCanTransact(account, claims);

  const currentBalancePaise = Number(account.balancePaise);
  if (!Number.isSafeInteger(currentBalancePaise) || currentBalancePaise < 0) {
    throw new HttpError(500, 'INVALID_ACCOUNT_STATE', 'Account balance integrity check failed.');
  }

  if (amountPaise > currentBalancePaise) {
    throw new HttpError(
      400,
      'INSUFFICIENT_FUNDS',
      'Insufficient Funds: withdrawal amount exceeds available balance.'
    );
  }

  const nextBalancePaise = currentBalancePaise - amountPaise;
  const now = nextIsoTimestamp();
  const transactionItem = {
    transactionId,
    accountId: account.accountId,
    mobile: account.mobile,
    accountNumber: account.accountNumber,
    type: 'Withdrawal',
    amountPaise,
    balanceAfterPaise: nextBalancePaise,
    mode,
    remarks: remarks || `Withdrawal via ${mode}`,
    status: 'Completed',
    createdAt: now,
  };

  try {
    await db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: accountsTable,
              Key: { accountId },
              UpdateExpression: 'SET balancePaise = balancePaise - :amt, updatedAt = :now',
              ConditionExpression:
                'attribute_exists(accountId) AND mobile = :ownerMobile AND #status = :active AND balancePaise = :expectedBalance AND balancePaise >= :amt',
              ExpressionAttributeNames: {
                '#status': 'status',
              },
              ExpressionAttributeValues: {
                ':amt': amountPaise,
                ':now': now,
                ':ownerMobile': claims.mobile,
                ':active': 'Active',
                ':expectedBalance': currentBalancePaise,
              },
            },
          },
          {
            Put: {
              TableName: transactionsTable,
              Item: transactionItem,
              ConditionExpression: 'attribute_not_exists(transactionId)',
            },
          },
        ],
      })
    );
  } catch (err) {
    if (err?.name === 'TransactionCanceledException') {
      if (idempotencyKey) {
        const replay = await checkIdempotentReplay({
          db,
          transactionsTable,
          accountsTable,
          transactionId,
          accountId,
          type: 'Withdrawal',
          amountPaise,
        });
        if (replay) return json(200, replay);
      }
      throw new HttpError(
        409,
        'TRANSACTION_CONFLICT',
        'Withdrawal conflict or insufficient balance due to concurrent update.'
      );
    }
    throw err;
  }

  return json(201, {
    account: {
      ...account,
      balancePaise: nextBalancePaise,
      updatedAt: now,
    },
    transaction: transactionItem,
  });
});

async function queryAllByAccount(db, transactionsTable, accountId) {
  const items = [];
  let exclusiveStartKey;
  do {
    const res = await db.send(
      new QueryCommand({
        TableName: transactionsTable,
        IndexName: 'accountId-createdAt-index',
        KeyConditionExpression: 'accountId = :accountId',
        ExpressionAttributeValues: { ':accountId': accountId },
        ScanIndexForward: false,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );
    items.push(...(res?.Items || []));
    exclusiveStartKey = res?.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items;
}

async function scanAllTransactions(db, transactionsTable) {
  const items = [];
  let exclusiveStartKey;
  do {
    const res = await db.send(
      new ScanCommand({
        TableName: transactionsTable,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      })
    );
    items.push(...(res?.Items || []));
    exclusiveStartKey = res?.LastEvaluatedKey;
  } while (exclusiveStartKey);
  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export const listTransactions = withHandler(async (event) => {
  const claims = authenticate(event);
  const query = event?.queryStringParameters || {};
  const db = getDocClient();
  const { accountsTable, transactionsTable } = getTableNames();

  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  const page = Math.max(1, Number(query.page) || 1);

  let targetAccountId = query.accountId ? String(query.accountId).trim() : null;

  if (claims.role !== 'admin') {
    const accRes = await db.send(
      new QueryCommand({
        TableName: accountsTable,
        IndexName: 'mobile-index',
        KeyConditionExpression: 'mobile = :mobile',
        ExpressionAttributeValues: { ':mobile': claims.mobile },
      })
    );
    const ownedAccounts = accRes?.Items || [];
    if (ownedAccounts.length === 0) {
      return json(200, {
        transactions: [],
        pagination: { page: 1, limit, totalItems: 0, totalPages: 1 },
      });
    }

    if (targetAccountId) {
      const ownsTarget = ownedAccounts.some((a) => a.accountId === targetAccountId);
      if (!ownsTarget) {
        throw new HttpError(403, 'FORBIDDEN', 'You cannot view transactions for this account.');
      }
    } else {
      targetAccountId = ownedAccounts[0].accountId;
    }
  }

  let items = targetAccountId
    ? await queryAllByAccount(db, transactionsTable, targetAccountId)
    : await scanAllTransactions(db, transactionsTable);

  if (query.mobile && claims.role === 'admin') {
    items = items.filter((t) => t.mobile === query.mobile);
  }
  if (query.type && ['Deposit', 'Withdrawal'].includes(query.type)) {
    items = items.filter((t) => t.type === query.type);
  }
  if (query.status && ['Completed', 'Flagged', 'Reversed'].includes(query.status)) {
    items = items.filter((t) => t.status === query.status);
  }
  if (query.search) {
    const q = String(query.search).trim().toLowerCase();
    items = items.filter((t) => {
      const amountDecimal = Number.isSafeInteger(t.amountPaise)
        ? (t.amountPaise / 100).toFixed(2)
        : '';
      return (
        (t.transactionId || '').toLowerCase().includes(q) ||
        (t.remarks || '').toLowerCase().includes(q) ||
        (t.mode || '').toLowerCase().includes(q) ||
        (t.accountNumber || '').toLowerCase().includes(q) ||
        (t.mobile || '').includes(q) ||
        amountDecimal.includes(q)
      );
    });
  }

  if (query.sortOrder === 'oldest') {
    items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  } else if (query.sortOrder === 'amount_desc') {
    items.sort((a, b) => Number(b.amountPaise) - Number(a.amountPaise));
  } else if (query.sortOrder === 'amount_asc') {
    items.sort((a, b) => Number(a.amountPaise) - Number(b.amountPaise));
  }

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return json(200, {
    transactions: items.slice(start, start + limit),
    pagination: {
      page: safePage,
      limit,
      totalItems,
      totalPages,
    },
  });
});
