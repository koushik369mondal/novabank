import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterAndSortTransactions, paginateRecords } from '../src/services/bankingRules.js';
import { mockApi } from '../src/services/mockApi.js';

function installMemoryStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

describe('mockApi — End-to-End Business Logic QA Scenarios', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('1. Blocks duplicate mobile registration and invalid registration payloads', async () => {
    const created = await mockApi.register({
      fullName: 'Priya Sharma',
      mobile: '9911223344',
      password: 'Password1',
      role: 'user',
    });
    assert.equal(created.user.mobile, '9911223344');

    await assert.rejects(
      () =>
        mockApi.register({
          fullName: 'Another User',
          mobile: '9911223344',
          password: 'Password1',
          role: 'user',
        }),
      /already registered/i
    );

    // Also blocks existing seeded customer mobile
    await assert.rejects(
      () =>
        mockApi.register({
          fullName: 'Spoof User',
          mobile: '9876543210',
          password: 'Password1',
          role: 'user',
        }),
      /already registered/i
    );
  });

  it('2. Enforces single account per mobile number and blocks duplicate account creation', async () => {
    const { user } = await mockApi.register({
      fullName: 'Rohan Kapoor',
      mobile: '9811122233',
      password: 'Password1',
    });

    const first = await mockApi.createAccount(user.id, {
      accountType: 'Premier Savings',
      branchName: 'San Francisco Digital Hub',
      initialDeposit: 500,
    });
    assert.equal(first.balance, 500);

    await assert.rejects(
      () =>
        mockApi.createAccount(user.id, {
          accountType: 'Platinum Checking',
          initialDeposit: 100,
        }),
      /duplicate accounts are not permitted/i
    );

    const overview = await mockApi.getAccountOverview(user.id);
    assert.equal(overview.accounts.length, 1);
  });

  it('3 & 4 & 11. Rejects over-balance withdrawal without changing balance, allows exact balance withdrawal to $0.00', async () => {
    const { user } = await mockApi.register({
      fullName: 'Meera Nair',
      mobile: '9822233344',
      password: 'Password1',
    });
    const acc = await mockApi.createAccount(user.id, { initialDeposit: 100.35 });
    const beforeOverview = await mockApi.getAccountOverview(user.id);
    const txCountBefore = beforeOverview.transactions.length;

    // 3. Withdraw more than available balance
    await assert.rejects(
      () => mockApi.withdraw(user.id, { accountId: acc.id, amount: 100.36 }),
      /Insufficient Funds/i
    );

    // 11. Failed withdrawal did not change balance or passbook count
    const afterFailed = await mockApi.getAccountOverview(user.id);
    assert.equal(afterFailed.primaryAccount.balance, 100.35);
    assert.equal(afterFailed.transactions.length, txCountBefore);

    // 4. Withdraw exact available balance down to 0
    const exact = await mockApi.withdraw(user.id, {
      accountId: acc.id,
      amount: 100.35,
      remarks: 'Full Sweep',
    });
    assert.equal(exact.account.balance, 0);
    assert.equal(exact.transaction.balanceAfter, 0);

    const afterExact = await mockApi.getAccountOverview(user.id);
    assert.equal(afterExact.primaryAccount.balance, 0);
    assert.equal(afterExact.transactions.length, txCountBefore + 1);
  });

  it('5 & 6 & 10 & 11. Handles valid decimal deposit accurately, rejects zero/negative deposits, and records passbook entries', async () => {
    const { user } = await mockApi.register({
      fullName: 'Vikram Patel',
      mobile: '9833344455',
      password: 'Password1',
    });
    const acc = await mockApi.createAccount(user.id, { initialDeposit: 0.1 });

    // 5. Valid deposit avoiding floating-point 0.1 + 0.2 = 0.30000000000000004 bug
    const dep = await mockApi.deposit(user.id, {
      accountId: acc.id,
      amount: 0.2,
      mode: 'Instant Transfer',
      remarks: 'Precision Check',
    });
    assert.equal(dep.account.balance, 0.3);
    assert.equal(dep.transaction.balanceAfter, 0.3);

    // 10. Verify passbook entry created
    const overviewAfterValid = await mockApi.getAccountOverview(user.id);
    assert.equal(overviewAfterValid.transactions.length, 2); // opening + deposit
    assert.equal(overviewAfterValid.transactions[0].id, dep.transaction.id);
    assert.equal(overviewAfterValid.transactions[0].remarks, 'Precision Check');

    // 6. Deposit 0, negative, and >2 decimals must fail
    for (const badAmount of [0, -100, -0.01, '10.999', '']) {
      await assert.rejects(() =>
        mockApi.deposit(user.id, { accountId: acc.id, amount: badAmount })
      );
    }

    // 11. Failed deposits leave balance and passbook untouched
    const overviewAfterFailed = await mockApi.getAccountOverview(user.id);
    assert.equal(overviewAfterFailed.primaryAccount.balance, 0.3);
    assert.equal(overviewAfterFailed.transactions.length, 2);
  });

  it('7 & 8 & 11. Enforces admin-only freeze/unfreeze and blocks transactions on frozen accounts', async () => {
    const { user } = await mockApi.register({
      fullName: 'Neha Verma',
      mobile: '9844455566',
      password: 'Password1',
    });
    const acc = await mockApi.createAccount(user.id, { initialDeposit: 500 });

    // Non-admin customer cannot freeze or unfreeze
    await assert.rejects(
      () => mockApi.adminToggleFreeze(acc.id, true, 'Unauthorized attempt'),
      /only administrators/i
    );

    // 7. Admin freezes the account
    await mockApi.mockDemoSignIn('admin');
    const frozen = await mockApi.adminToggleFreeze(acc.id, true, 'Compliance review');
    assert.equal(frozen.status, 'Frozen');

    // 8. Attempt deposit and withdrawal on frozen account
    await assert.rejects(
      () => mockApi.deposit(user.id, { accountId: acc.id, amount: 100 }),
      /frozen/i
    );
    await assert.rejects(
      () => mockApi.withdraw(user.id, { accountId: acc.id, amount: 50 }),
      /frozen/i
    );

    // 11. Balance and passbook unchanged while frozen
    const duringFreeze = await mockApi.getAccountOverview(user.id);
    assert.equal(duringFreeze.primaryAccount.balance, 500);
    assert.equal(duringFreeze.transactions.length, 1);

    // Unfreeze restores transactions
    const unfrozen = await mockApi.adminToggleFreeze(acc.id, false);
    assert.equal(unfrozen.status, 'Active');
    const dep = await mockApi.deposit(user.id, { accountId: acc.id, amount: 100 });
    assert.equal(dep.account.balance, 600);
  });

  it('9 & 10. Guarantees unique transaction IDs across rapid consecutive operations', async () => {
    const { user } = await mockApi.register({
      fullName: 'Karan Malhotra',
      mobile: '9855566677',
      password: 'Password1',
    });
    const acc = await mockApi.createAccount(user.id, { initialDeposit: 1000 });

    const createdIds = new Set();
    for (let i = 0; i < 15; i += 1) {
      const res = await mockApi.deposit(user.id, {
        accountId: acc.id,
        amount: 10,
        remarks: `Burst Deposit ${i + 1}`,
      });
      createdIds.add(res.transaction.id);
    }

    assert.equal(createdIds.size, 15);
    const overview = await mockApi.getAccountOverview(user.id);
    assert.equal(overview.primaryAccount.balance, 1150);
    assert.equal(overview.transactions.length, 16); // 1 opening + 15 deposits
    assert.equal(new Set(overview.transactions.map((t) => t.id)).size, 16);
  });

  it('12. Verifies transaction search and 10-per-page pagination on seeded ledger', async () => {
    const { user } = await mockApi.mockDemoSignIn('user');
    const overview = await mockApi.getAccountOverview(user.id);

    assert.equal(overview.transactions.length, 28);

    const page1 = paginateRecords(overview.transactions, 1, 10);
    const page2 = paginateRecords(overview.transactions, 2, 10);
    const page3 = paginateRecords(overview.transactions, 3, 10);

    assert.equal(page1.items.length, 10);
    assert.equal(page2.items.length, 10);
    assert.equal(page3.items.length, 8);

    const payrollMatches = filterAndSortTransactions(overview.transactions, {
      searchQuery: 'Payroll Settlement',
    });
    assert.equal(payrollMatches.length, 4);

    const flaggedMatches = filterAndSortTransactions(overview.transactions, {
      statusFilter: 'Flagged',
    });
    assert.equal(flaggedMatches.length, 1);
    assert.equal(flaggedMatches[0].remarks, 'Flight Reservation #NV882');
  });
});
