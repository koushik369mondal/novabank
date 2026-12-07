import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addPaise,
  assertAdminUser,
  assertSingleAccountPerMobile,
  assertUniqueMobile,
  computeDeposit,
  computeReversalBalance,
  computeWithdrawal,
  filterAndSortTransactions,
  fromPaise,
  generateUniqueId,
  paginateRecords,
  subtractPaise,
  toPaise,
  validateInitialDepositPaise,
  validateRegistrationInput,
} from '../src/services/bankingRules.js';

describe('bankingRules — Integer Paise Monetary Engine', () => {
  it('avoids floating-point drift on 0.1 + 0.2 and 19.99 conversions', () => {
    const p1 = toPaise(0.1);
    const p2 = toPaise(0.2);
    assert.equal(p1, 10);
    assert.equal(p2, 20);
    assert.equal(addPaise(p1, p2), 30);
    assert.equal(fromPaise(addPaise(p1, p2)), 0.3);

    // Classic IEEE-754 hazard: 19.99 * 100 === 1998.9999999999998
    assert.equal(toPaise(19.99), 1999);
    assert.equal(fromPaise(1999), 19.99);

    const diffPaise = subtractPaise(toPaise('1000.00'), toPaise('999.99'));
    assert.equal(diffPaise, 1);
    assert.equal(fromPaise(diffPaise), 0.01);
  });

  it('rejects zero, negative, non-finite, and >2 decimal amounts', () => {
    assert.throws(() => toPaise(0), /greater than zero/i);
    assert.throws(() => toPaise(-25), /negative/i);
    assert.throws(() => toPaise(NaN), /finite/i);
    assert.throws(() => toPaise(Infinity), /finite/i);
    assert.throws(() => toPaise('10.123'), /2 decimal places/i);
    assert.throws(() => toPaise('abc'), /valid monetary amount/i);
    assert.equal(toPaise(0, { allowZero: true }), 0);
  });
});

describe('bankingRules — Business Rules & Validation', () => {
  it('validates registration input independently of UI', () => {
    assert.throws(
      () => validateRegistrationInput({ fullName: 'A', mobile: '9876543210', password: 'Password1' }),
      /at least 3 characters/i
    );
    assert.throws(
      () => validateRegistrationInput({ fullName: 'Aarav Mehta', mobile: '12345', password: 'Password1' }),
      /10-digit/i
    );
    assert.throws(
      () => validateRegistrationInput({ fullName: 'Aarav Mehta', mobile: '9876543210', password: 'abc' }),
      /at least 6 characters/i
    );
  });

  it('enforces unique mobile registration and single account per mobile number', () => {
    assert.throws(
      () => assertUniqueMobile([{ id: 'u1', mobile: '9876543210' }], '9876543210'),
      /already registered/i
    );
    assert.throws(
      () => assertSingleAccountPerMobile([{ userId: 'u1', mobile: '9876543210' }], 'u1', '9876543210'),
      /one bank account per mobile/i
    );
    assert.throws(
      () => assertSingleAccountPerMobile([{ userId: 'u2', mobile: '9876543210' }], 'u1', '9876543210'),
      /one bank account per mobile/i
    );
    assert.throws(() => validateInitialDepositPaise(-1), /negative/i);
  });

  it('handles deposit, exact-balance withdrawal, over-balance withdrawal, and frozen accounts', () => {
    const activeAccount = { accountNumber: 'NB100', balance: 100.25, status: 'Active' };

    const dep = computeDeposit({ account: activeAccount, amount: 0.75 });
    assert.equal(dep.nextBalance, 101);

    const exactWd = computeWithdrawal({ account: activeAccount, amount: 100.25 });
    assert.equal(exactWd.nextBalancePaise, 0);
    assert.equal(exactWd.nextBalance, 0);

    assert.throws(
      () => computeWithdrawal({ account: activeAccount, amount: 100.26 }),
      /Insufficient Funds/i
    );

    const frozenAccount = { accountNumber: 'NB101', balance: 500, status: 'Frozen', freezeReason: 'Audit' };
    assert.throws(() => computeDeposit({ account: frozenAccount, amount: 50 }), /frozen/i);
    assert.throws(() => computeWithdrawal({ account: frozenAccount, amount: 50 }), /frozen/i);
  });

  it('computes reversal balance in integer paise and enforces admin role', () => {
    const account = { balance: 100.3 };
    assert.equal(
      computeReversalBalance({ account, transaction: { type: 'Deposit', amount: 0.1 } }),
      100.2
    );
    assert.equal(
      computeReversalBalance({ account, transaction: { type: 'Withdrawal', amount: 0.2 } }),
      100.5
    );
    assert.throws(() => assertAdminUser({ role: 'user' }), /only administrators/i);
    assert.doesNotThrow(() => assertAdminUser({ role: 'admin' }));
  });

  it('generates guaranteed unique transaction IDs under rapid bursts', () => {
    const seen = new Set();
    for (let i = 0; i < 1000; i += 1) {
      generateUniqueId('TXN', seen);
    }
    assert.equal(seen.size, 1000);
  });
});

describe('bankingRules — Search, Filtering, and 10-per-page Pagination', () => {
  const now = Date.parse('2026-12-07T12:00:00.000Z');
  const day = 24 * 60 * 60 * 1000;
  const records = Array.from({ length: 25 }, (_, i) => ({
    id: `TXN-${1000 + i}`,
    accountId: 'acc_1',
    type: i % 2 === 0 ? 'Deposit' : 'Withdrawal',
    status: i === 3 ? 'Flagged' : 'Completed',
    mode: i % 3 === 0 ? 'Wire Transfer' : 'Debit Card',
    remarks: i === 12 ? 'Quarterly Dividend Payout' : `Ledger Entry #${i + 1}`,
    amount: 100 + i,
    createdAt: new Date(now - i * day).toISOString(),
  }));

  it('filters by search query (ID, remarks, mode, amount), type, status, and date range', () => {
    const byId = filterAndSortTransactions(records, { searchQuery: 'TXN-1012', referenceNow: now });
    assert.equal(byId.length, 1);
    assert.equal(byId[0].id, 'TXN-1012');

    const byRemarks = filterAndSortTransactions(records, { searchQuery: 'dividend', referenceNow: now });
    assert.equal(byRemarks.length, 1);

    const flagged = filterAndSortTransactions(records, { statusFilter: 'Flagged', referenceNow: now });
    assert.equal(flagged.length, 1);
    assert.equal(flagged[0].id, 'TXN-1003');

    const last7Days = filterAndSortTransactions(records, { dateRange: '7D', referenceNow: now });
    assert.equal(last7Days.length, 8); // days 0..7 inclusive
  });

  it('paginates cleanly at 10 records per page and clamps out-of-range pages', () => {
    const page1 = paginateRecords(records, 1, 10);
    const page2 = paginateRecords(records, 2, 10);
    const page3 = paginateRecords(records, 3, 10);
    const overflow = paginateRecords(records, 99, 10);

    assert.equal(page1.items.length, 10);
    assert.equal(page2.items.length, 10);
    assert.equal(page3.items.length, 5);
    assert.equal(page1.totalPages, 3);
    assert.equal(overflow.currentPage, 3);
    assert.equal(overflow.items.length, 5);
  });
});
