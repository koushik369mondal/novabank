import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { hashPassword, signAuthToken, verifyPassword } from '../lib/auth.js';
import { getDocClient, getTableNames, nextIsoTimestamp } from '../lib/db.js';
import { HttpError, json, parseJsonBody, withHandler } from '../lib/http.js';
import { validateLoginBody, validateRegisterBody } from '../lib/validation.js';

const DUMMY_SCRYPT_HASH =
  'scrypt$00112233445566778899aabbccddeeff$' + '00'.repeat(64);

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash: _removed, ...safeUser } = user;
  return safeUser;
}

export const register = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const { name, mobile, password } = validateRegisterBody(body);

  const db = getDocClient();
  const { usersTable } = getTableNames();
  const now = nextIsoTimestamp();
  const passwordHash = await hashPassword(password);

  // Public self-registration always assigns 'user' to prevent role escalation.
  const userItem = {
    mobile,
    name,
    passwordHash,
    role: 'user',
    email: '',
    address: '',
    createdAt: now,
    updatedAt: now,
  };

  try {
    await db.send(
      new PutCommand({
        TableName: usersTable,
        Item: userItem,
        ConditionExpression: 'attribute_not_exists(mobile)',
      })
    );
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      throw new HttpError(
        409,
        'DUPLICATE_MOBILE',
        'A user with this mobile number is already registered.'
      );
    }
    throw err;
  }

  const safeUser = sanitizeUser(userItem);
  const token = signAuthToken(safeUser);

  return json(201, {
    token,
    user: safeUser,
  });
});

export const login = withHandler(async (event) => {
  const body = parseJsonBody(event);
  const { mobile, password, role } = validateLoginBody(body);

  const db = getDocClient();
  const { usersTable } = getTableNames();

  const res = await db.send(
    new GetCommand({
      TableName: usersTable,
      Key: { mobile },
    })
  );

  const user = res?.Item;
  if (!user) {
    // Run dummy scrypt verification to avoid leaking registered mobiles via response timing.
    await verifyPassword(password, DUMMY_SCRYPT_HASH);
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid mobile number or password.');
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid mobile number or password.');
  }

  if (role && user.role !== role) {
    throw new HttpError(
      403,
      'ROLE_MISMATCH',
      `This mobile number is registered with role "${user.role}".`
    );
  }

  const safeUser = sanitizeUser(user);
  const token = signAuthToken(safeUser);

  return json(200, {
    token,
    user: safeUser,
  });
});
