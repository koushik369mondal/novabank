import crypto from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { HttpError } from './http.js';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_KEYLEN = 64;
const JWT_ISSUER = 'novabank-api';
const JWT_AUDIENCE = 'novabank-web';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET environment variable must be configured (at least 16 chars).');
  }
  return secret;
}

/**
 * Hashes a plaintext password using per-user random salt and Node.js scrypt.
 */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash in constant time.
 */
export async function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

  const [, salt, hexDigest] = parts;
  const expected = Buffer.from(hexDigest, 'hex');
  const derived = Buffer.from(await scryptAsync(password, salt, SCRYPT_KEYLEN));
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.mobile,
      mobile: user.mobile,
      name: user.name,
      role: user.role,
    },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

export function verifyAuthToken(token) {
  try {
    return jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token.');
  }
}

export function authenticate(event) {
  const headers = event?.headers || {};
  const authHeader = headers.authorization || headers.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(authHeader).trim());
  if (!match) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Missing Bearer authorization token.');
  }
  const claims = verifyAuthToken(match[1]);
  if (!claims?.mobile || !claims?.role) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Malformed token claims.');
  }
  return claims;
}

export function requireRole(claims, allowedRoles = []) {
  if (!claims || !allowedRoles.includes(claims.role)) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'You do not have permission to perform this operation.'
    );
  }
}
