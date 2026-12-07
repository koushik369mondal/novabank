import crypto from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const defaultClient = new DynamoDBClient({});
const defaultDocClient = DynamoDBDocumentClient.from(defaultClient, {
  marshallOptions: { removeUndefinedValues: true },
});

let activeDocClient = defaultDocClient;

export function getDocClient() {
  return activeDocClient;
}

/**
 * Allows injecting an in-memory/mocked DocumentClient in unit tests.
 */
export function setDocClientForTests(mockClient) {
  activeDocClient = mockClient || defaultDocClient;
}

export function getTableNames() {
  return {
    usersTable: process.env.USERS_TABLE || 'novabank-users',
    accountsTable: process.env.ACCOUNTS_TABLE || 'novabank-accounts',
    transactionsTable: process.env.TRANSACTIONS_TABLE || 'novabank-transactions',
  };
}

export function generateId(prefix) {
  const uuid = crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  return `${prefix}-${uuid}`;
}

export function generateAccountNumber() {
  const bytes = crypto.randomBytes(10);
  const digits = Array.from(bytes, (b) => String(b % 10)).join('');
  return `NB${digits}`;
}
