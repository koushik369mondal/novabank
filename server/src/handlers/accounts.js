import {
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { authenticate } from '../lib/auth.js';
import {
  generateAccountNumber,
  generateId,
  getDocClient,
  getTableNames,
  nextIsoTimestamp,
} from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import {
  validateCreateAccountBody,
  validateUpdateAccountBody,
} from '../lib/validation.js';
import { verifyUploadedObjectMetadata } from './uploads.js';

function assertAccountAccess(account, claims, { allowAdmin = true } = {}) {
  if (!account) {
    throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Bank account not found.');
  }
  const isOwner = account.mobile === claims.mobile;
  const isAdminAllowed = allowAdmin && claims.role === 'admin';
  if (!isOwner && !isAdminAllowed) {
    throw new HttpError(403, 'FORBIDDEN', 'You are not authorized to access this account.');
  }
}

function maskDocNumber(docNumber) {
  const clean = String(docNumber || '').trim();
  return clean.length > 4
    ? `${clean.slice(0, 2)}••••${clean.slice(-4)}`
    : `••••${clean}`;
}

export const createAccount = withHandler(async (event) => {
  const claims = authenticate(event);
  const body = parseJsonBody(event);
  const { accountType, branchName, nickname, initialDepositPaise } =
    validateCreateAccountBody(body);

  const db = getDocClient();
  const { usersTable, accountsTable, transactionsTable } = getTableNames();
  const now = nextIsoTimestamp();

  const userRes = await db.send(
    new GetCommand({
      TableName: usersTable,
      Key: { mobile: claims.mobile },
    })
  );
  const user = userRes?.Item;
  if (!user) {
    throw new HttpError(404, 'USER_NOT_FOUND', 'Authenticated user profile not found.');
  }
  if (user.accountId) {
    throw new HttpError(
      409,
      'DUPLICATE_ACCOUNT',
      'One bank account per mobile number is allowed. Duplicate accounts are not permitted.'
    );
  }

  const accountId = generateId('ACC');
  const accountNumber = generateAccountNumber();
  const accountItem = {
    accountId,
    mobile: user.mobile,
    accountNumber,
    holderName: user.name,
    accountType,
    nickname,
    branchName,
    ifscOrRouting: 'NVBK0004120',
    balancePaise: initialDepositPaise,
    status: 'Active',
    freezeReason: '',
    kyc: {
      status: 'Not Submitted',
      docType: '',
      docNumber: '',
      s3Key: '',
      fileName: '',
      uploadedAt: '',
    },
    createdAt: now,
    updatedAt: now,
  };

  const transactItems = [
    {
      Put: {
        TableName: accountsTable,
        Item: accountItem,
        ConditionExpression: 'attribute_not_exists(accountId)',
      },
    },
    {
      Update: {
        TableName: usersTable,
        Key: { mobile: user.mobile },
        UpdateExpression: 'SET accountId = :accountId, updatedAt = :now',
        ConditionExpression: 'attribute_exists(mobile) AND attribute_not_exists(accountId)',
        ExpressionAttributeValues: {
          ':accountId': accountId,
          ':now': now,
        },
      },
    },
  ];

  let openingTransaction = null;
  if (initialDepositPaise > 0) {
    openingTransaction = {
      transactionId: generateId('TXN'),
      accountId,
      mobile: user.mobile,
      accountNumber,
      type: 'Deposit',
      amountPaise: initialDepositPaise,
      balanceAfterPaise: initialDepositPaise,
      mode: 'Opening Deposit',
      remarks: `Initial funding for ${accountType}`,
      status: 'Completed',
      createdAt: now,
    };
    transactItems.push({
      Put: {
        TableName: transactionsTable,
        Item: openingTransaction,
        ConditionExpression: 'attribute_not_exists(transactionId)',
      },
    });
  }

  try {
    await db.send(new TransactWriteCommand({ TransactItems: transactItems }));
  } catch (err) {
    if (err?.name === 'TransactionCanceledException') {
      throw new HttpError(
        409,
        'DUPLICATE_ACCOUNT',
        'One bank account per mobile number is allowed. Duplicate accounts are not permitted.'
      );
    }
    throw err;
  }

  return json(201, {
    account: accountItem,
    ...(openingTransaction ? { openingTransaction } : {}),
  });
});

export const getAccountById = withHandler(async (event) => {
  const claims = authenticate(event);
  const accountId = event?.pathParameters?.id;
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Account ID path parameter is required.');
  }

  const db = getDocClient();
  const { accountsTable } = getTableNames();
  const res = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );

  assertAccountAccess(res?.Item, claims);
  return json(200, { account: res.Item });
});

export const updateAccount = withHandler(async (event) => {
  const claims = authenticate(event);
  const accountId = event?.pathParameters?.id;
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Account ID path parameter is required.');
  }

  const body = parseJsonBody(event);
  const updates = validateUpdateAccountBody(body);

  const db = getDocClient();
  const { usersTable, accountsTable } = getTableNames();
  const now = nextIsoTimestamp();

  const existingRes = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );
  const account = existingRes?.Item;
  assertAccountAccess(account, claims, { allowAdmin: false });

  let verifiedKycMeta = null;
  if (updates.kyc) {
    const expectedPrefix = `kyc/${account.mobile}/${account.accountId}/`;
    if (!updates.kyc.s3Key.startsWith(expectedPrefix)) {
      throw new HttpError(
        403,
        'INVALID_S3_KEY',
        'Uploaded KYC document key does not belong to this account.'
      );
    }
    verifiedKycMeta = await verifyUploadedObjectMetadata({ s3Key: updates.kyc.s3Key });
  }

  const accountSets = ['updatedAt = :now'];
  const accountNames = {};
  const accountValues = { ':now': now };

  if (updates.name !== undefined) {
    accountSets.push('holderName = :holderName');
    accountValues[':holderName'] = updates.name;
  }
  if (updates.nickname !== undefined) {
    accountSets.push('nickname = :nickname');
    accountValues[':nickname'] = updates.nickname;
  }
  if (updates.kyc !== undefined) {
    accountSets.push('kyc = :kyc');
    accountValues[':kyc'] = {
      status: 'Pending Review',
      docType: updates.kyc.docType,
      docNumber: maskDocNumber(updates.kyc.docNumber),
      s3Key: updates.kyc.s3Key,
      fileName: updates.kyc.fileName,
      contentType: verifiedKycMeta.contentType,
      fileSize: verifiedKycMeta.contentLength,
      uploadedAt: now,
    };
  }

  const transactItems = [
    {
      Update: {
        TableName: accountsTable,
        Key: { accountId },
        UpdateExpression: `SET ${accountSets.join(', ')}`,
        ConditionExpression: 'attribute_exists(accountId)',
        ...(Object.keys(accountNames).length ? { ExpressionAttributeNames: accountNames } : {}),
        ExpressionAttributeValues: accountValues,
      },
    },
  ];

  const userSets = [];
  const userNames = {};
  const userValues = { ':now': now };

  if (updates.name !== undefined) {
    userSets.push('#name = :name');
    userNames['#name'] = 'name';
    userValues[':name'] = updates.name;
  }
  if (updates.email !== undefined) {
    userSets.push('email = :email');
    userValues[':email'] = updates.email;
  }
  if (updates.address !== undefined) {
    userSets.push('address = :address');
    userValues[':address'] = updates.address;
  }

  if (userSets.length > 0) {
    userSets.push('updatedAt = :now');
    transactItems.push({
      Update: {
        TableName: usersTable,
        Key: { mobile: account.mobile },
        UpdateExpression: `SET ${userSets.join(', ')}`,
        ConditionExpression: 'attribute_exists(mobile)',
        ...(Object.keys(userNames).length ? { ExpressionAttributeNames: userNames } : {}),
        ExpressionAttributeValues: userValues,
      },
    });
  }

  await db.send(new TransactWriteCommand({ TransactItems: transactItems }));

  const refreshed = await db.send(
    new GetCommand({
      TableName: accountsTable,
      Key: { accountId },
    })
  );

  return json(200, { account: refreshed?.Item });
});

export const listAccounts = withHandler(async (event) => {
  const claims = authenticate(event);
  const query = event?.queryStringParameters || {};
  const db = getDocClient();
  const { accountsTable } = getTableNames();

  if (claims.role !== 'admin') {
    const res = await db.send(
      new QueryCommand({
        TableName: accountsTable,
        IndexName: 'mobile-index',
        KeyConditionExpression: 'mobile = :mobile',
        ExpressionAttributeValues: { ':mobile': claims.mobile },
      })
    );
    return json(200, { accounts: res?.Items || [] });
  }

  const scanRes = await db.send(new ScanCommand({ TableName: accountsTable }));
  let items = scanRes?.Items || [];

  if (query.status) {
    items = items.filter((a) => a.status === query.status);
  }
  if (query.mobile) {
    items = items.filter((a) => a.mobile === query.mobile);
  }
  if (query.search) {
    const q = String(query.search).trim().toLowerCase();
    items = items.filter(
      (a) =>
        (a.accountNumber || '').toLowerCase().includes(q) ||
        (a.holderName || '').toLowerCase().includes(q) ||
        (a.mobile || '').includes(q)
    );
  }

  items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const page = Math.max(1, Number(query.page) || 1);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return json(200, {
    accounts: items.slice(start, start + limit),
    pagination: {
      page: safePage,
      limit,
      totalItems,
      totalPages,
    },
  });
});
