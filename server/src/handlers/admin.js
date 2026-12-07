import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { authenticate, requireRole } from '../lib/auth.js';
import { getDocClient, getTableNames } from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import { validateFreezeBody } from '../lib/validation.js';

export const freezeAccount = withHandler(async (event) => {
  const claims = authenticate(event);
  requireRole(claims, ['admin']);

  const accountId = event?.pathParameters?.id;
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Account ID path parameter is required.');
  }

  const body = parseJsonBody(event);
  const { reason } = validateFreezeBody(body);

  const db = getDocClient();
  const { accountsTable } = getTableNames();
  const now = new Date().toISOString();

  try {
    const res = await db.send(
      new UpdateCommand({
        TableName: accountsTable,
        Key: { accountId },
        UpdateExpression:
          'SET #status = :frozen, freezeReason = :reason, frozenBy = :adminMobile, updatedAt = :now',
        ConditionExpression: 'attribute_exists(accountId)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':frozen': 'Frozen',
          ':reason': reason,
          ':adminMobile': claims.mobile,
          ':now': now,
        },
        ReturnValues: 'ALL_NEW',
      })
    );
    return json(200, { account: res.Attributes });
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Target bank account not found.');
    }
    throw err;
  }
});

export const unfreezeAccount = withHandler(async (event) => {
  const claims = authenticate(event);
  requireRole(claims, ['admin']);

  const accountId = event?.pathParameters?.id;
  if (!accountId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Account ID path parameter is required.');
  }

  const db = getDocClient();
  const { accountsTable } = getTableNames();
  const now = new Date().toISOString();

  try {
    const res = await db.send(
      new UpdateCommand({
        TableName: accountsTable,
        Key: { accountId },
        UpdateExpression:
          'SET #status = :active, freezeReason = :empty, unfrozenBy = :adminMobile, updatedAt = :now',
        ConditionExpression: 'attribute_exists(accountId)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':active': 'Active',
          ':empty': '',
          ':adminMobile': claims.mobile,
          ':now': now,
        },
        ReturnValues: 'ALL_NEW',
      })
    );
    return json(200, { account: res.Attributes });
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Target bank account not found.');
    }
    throw err;
  }
});
