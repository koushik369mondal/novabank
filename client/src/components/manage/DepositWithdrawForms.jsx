import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, DollarSign } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { addPaise, fromPaise, subtractPaise, toPaise } from '../../services/bankingRules';
import { bankService } from '../../services/bankService';
import { formatCurrency } from '../../utils/formatters';
import { validateAmount } from '../../utils/validators';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

const QUICK_AMOUNTS = [100, 250, 500, 1000];

function MoneyActionForm({ kind, accounts, primaryAccount, userId, refreshOverview, onNotify }) {
  const isDeposit = kind === 'deposit';
  const [accountId, setAccountId] = useState(primaryAccount?.id || '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState(isDeposit ? 'Instant Transfer' : 'Bank Withdrawal');
  const [remarks, setRemarks] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [lastTransaction, setLastTransaction] = useState(null);
  const [loading, setLoading] = useState(false);

  const targetAccount =
    accounts.find((a) => a.id === accountId) || primaryAccount || accounts[0] || null;
  const activeAccountId = targetAccount?.id || '';
  const isFrozen = targetAccount?.status === 'Frozen';
  const inputsDisabled = !targetAccount || isFrozen || loading;

  const trimmedAmount = String(amount).trim();
  const numericAmount = Number(trimmedAmount);
  let projectedBalance = null;
  if (trimmedAmount !== '' && targetAccount) {
    try {
      const amountPaise = toPaise(trimmedAmount, { allowZero: false, allowNegative: false });
      const balancePaise = toPaise(targetAccount.balance ?? 0, { allowZero: true, allowNegative: false });
      projectedBalance = fromPaise(
        isDeposit ? addPaise(balancePaise, amountPaise) : subtractPaise(balancePaise, amountPaise)
      );
    } catch {
      projectedBalance = null;
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    setFieldError('');
    setRemarksError('');

    if (!targetAccount) {
      setSubmitError('Create a bank account above before making transactions.');
      return;
    }

    if (isFrozen) {
      setSubmitError(
        `Account ${targetAccount.accountNumber} is frozen. Deposits and withdrawals are disabled.`
      );
      return;
    }

    if (trimmedAmount !== '' && !/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
      setFieldError('Enter a valid positive amount with up to 2 decimal places.');
      return;
    }

    if (!isDeposit && Number.isFinite(numericAmount) && numericAmount > targetAccount.balance) {
      setFieldError(
        `Insufficient Funds: available balance is ${formatCurrency(targetAccount.balance)}.`
      );
      return;
    }

    const amountError = validateAmount(amount, {
      min: 1,
      max: 250000,
      availableBalance: isDeposit ? null : targetAccount.balance,
    });
    if (amountError) {
      setFieldError(amountError);
      return;
    }

    if (remarks.trim().length > 120) {
      setRemarksError('Reference / remarks must be 120 characters or fewer.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        accountId: targetAccount.id,
        amount: Number(numericAmount.toFixed(2)),
        mode,
        remarks: remarks.trim(),
      };
      const res = isDeposit
        ? await bankService.deposit(userId, payload)
        : await bankService.withdraw(userId, payload);

      await refreshOverview();
      setAmount('');
      setRemarks('');
      setLastTransaction({
        id: res.transaction.id,
        amount: payload.amount,
        balanceAfter: res.transaction.balanceAfter,
        mode: res.transaction.mode,
      });

      const feedbackMsg = `${isDeposit ? 'Deposited' : 'Withdrew'} ${formatCurrency(
        payload.amount
      )} via ${res.transaction.mode} (${res.transaction.id}). New balance: ${formatCurrency(
        res.transaction.balanceAfter
      )}.`;
      onNotify?.({ type: 'success', message: feedbackMsg });
    } catch (err) {
      setSubmitError(err.message || 'Transaction failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title={isDeposit ? 'Deposit Money' : 'Withdraw Money'}
      subtitle={
        targetAccount
          ? `Available balance: ${formatCurrency(targetAccount.balance)}`
          : 'Open an account to transact'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}

        {lastTransaction && !submitError && (
          <Alert
            type="success"
            title={isDeposit ? 'Deposit Confirmed' : 'Withdrawal Confirmed'}
            message={`Ref ${lastTransaction.id} • ${formatCurrency(
              lastTransaction.amount
            )} processed. Updated balance: ${formatCurrency(lastTransaction.balanceAfter)}.`}
            onClose={() => setLastTransaction(null)}
          />
        )}

        {isFrozen && (
          <Alert
            type="warning"
            title="Account Frozen — Transactions Blocked"
            message={
              targetAccount.freezeReason ||
              'Deposits and withdrawals are suspended until an administrator unfreezes this account.'
            }
          />
        )}

        <Select
          id={`${kind}-account`}
          label="Select Account"
          value={activeAccountId}
          disabled={accounts.length === 0 || loading}
          onChange={(e) => {
            setAccountId(e.target.value);
            setFieldError('');
            setSubmitError('');
            setLastTransaction(null);
          }}
          options={
            accounts.length > 0
              ? accounts.map((acc) => ({
                  value: acc.id,
                  label: `${acc.accountNumber} — ${acc.nickname} (${formatCurrency(acc.balance)})`,
                }))
              : [{ value: '', label: 'No bank account available' }]
          }
        />

        <div>
          <Input
            id={`${kind}-amount`}
            label="Amount (USD)"
            type="number"
            step="0.01"
            min="1"
            placeholder="0.00"
            icon={DollarSign}
            value={amount}
            error={fieldError}
            disabled={inputsDisabled}
            onChange={(e) => {
              setAmount(e.target.value);
              setSubmitError('');
              if (fieldError) setFieldError('');
            }}
          />

          <div className="flex flex-wrap gap-2 mt-2">
            {QUICK_AMOUNTS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={inputsDisabled}
                onClick={() => {
                  setAmount(String(preset));
                  setFieldError('');
                  setSubmitError('');
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-navy-900 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isDeposit ? '+' : ''}${preset}
              </button>
            ))}
            {!isDeposit && targetAccount && targetAccount.balance > 0 && (
              <button
                type="button"
                disabled={inputsDisabled}
                onClick={() => {
                  setAmount(String(Math.min(250000, targetAccount.balance)));
                  setFieldError('');
                  setSubmitError('');
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Max Available
              </button>
            )}
          </div>
        </div>

        <Select
          id={`${kind}-mode`}
          label={isDeposit ? 'Deposit Source' : 'Withdrawal Method'}
          value={mode}
          disabled={inputsDisabled}
          onChange={(e) => setMode(e.target.value)}
          options={
            isDeposit
              ? [
                  { value: 'Instant Transfer', label: 'Instant Bank Transfer' },
                  { value: 'ACH Direct Deposit', label: 'ACH Direct Deposit' },
                  { value: 'Mobile Check Deposit', label: 'Mobile Check Deposit' },
                  { value: 'Wire Transfer', label: 'Wire Transfer' },
                ]
              : [
                  { value: 'Bank Withdrawal', label: 'Linked Bank Withdrawal' },
                  { value: 'Wire Transfer', label: 'Wire Transfer' },
                  { value: 'ATM Cardless Cash', label: 'ATM Cash Out' },
                ]
          }
        />

        <Input
          id={`${kind}-remarks`}
          label="Reference / Remarks (Optional)"
          placeholder={isDeposit ? 'e.g. Bonus Savings Deposit' : 'e.g. Monthly Rent Payment'}
          maxLength={120}
          value={remarks}
          error={remarksError}
          disabled={inputsDisabled}
          onChange={(e) => {
            setRemarks(e.target.value);
            if (remarksError) setRemarksError('');
          }}
        />

        {projectedBalance !== null && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500">Projected Balance</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                projectedBalance < 0 ? 'text-rose-600' : 'text-navy-900'
              }`}
            >
              {projectedBalance < 0
                ? 'Insufficient Funds'
                : formatCurrency(projectedBalance)}
            </span>
          </div>
        )}

        <Button
          type="submit"
          variant={isDeposit ? 'accent' : 'primary'}
          icon={isDeposit ? ArrowDownLeft : ArrowUpRight}
          loading={loading}
          disabled={!targetAccount || isFrozen}
          className="w-full"
        >
          {isDeposit ? 'Deposit Funds' : 'Withdraw Funds'}
        </Button>
      </form>
    </Card>
  );
}

export function DepositWithdrawForms({ onNotify }) {
  const { user, accounts, primaryAccount, refreshOverview } = useAuth();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <MoneyActionForm
        kind="deposit"
        accounts={accounts}
        primaryAccount={primaryAccount}
        userId={user.id}
        refreshOverview={refreshOverview}
        onNotify={onNotify}
      />
      <MoneyActionForm
        kind="withdraw"
        accounts={accounts}
        primaryAccount={primaryAccount}
        userId={user.id}
        refreshOverview={refreshOverview}
        onNotify={onNotify}
      />
    </div>
  );
}
