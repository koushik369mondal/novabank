import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, DollarSign } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
import { formatCurrency } from '../../utils/formatters';
import { validateAmount } from '../../utils/validators';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

function MoneyActionForm({ kind, accounts, primaryAccount, userId, refreshOverview, onNotify }) {
  const isDeposit = kind === 'deposit';
  const [accountId, setAccountId] = useState(primaryAccount?.id || '');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState(isDeposit ? 'Instant Transfer' : 'Bank Withdrawal');
  const [remarks, setRemarks] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const targetAccount =
    accounts.find((a) => a.id === accountId) || primaryAccount || accounts[0] || null;
  const activeAccountId = targetAccount?.id || '';
  const isFrozen = targetAccount?.status === 'Frozen';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!targetAccount) {
      setSubmitError('Create a bank account above before making transactions.');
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

    setLoading(true);
    try {
      const payload = {
        accountId: targetAccount.id,
        amount: Number(amount),
        mode,
        remarks,
      };
      const res = isDeposit
        ? await bankService.deposit(userId, payload)
        : await bankService.withdraw(userId, payload);

      await refreshOverview();
      setAmount('');
      setRemarks('');
      onNotify?.(
        `${isDeposit ? 'Deposited' : 'Withdrew'} ${formatCurrency(payload.amount)} (${res.transaction.id}).`
      );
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}
        {isFrozen && (
          <Alert
            type="warning"
            title="Account Frozen"
            message={targetAccount.freezeReason || 'Operations paused by administrator.'}
          />
        )}

        <Select
          id={`${kind}-account`}
          label="Select Account"
          value={activeAccountId}
          disabled={accounts.length === 0}
          onChange={(e) => setAccountId(e.target.value)}
          options={
            accounts.length > 0
              ? accounts.map((acc) => ({
                  value: acc.id,
                  label: `${acc.accountNumber} — ${acc.nickname} (${formatCurrency(acc.balance)})`,
                }))
              : [{ value: '', label: 'No bank account available' }]
          }
        />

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
          disabled={accounts.length === 0}
          onChange={(e) => {
            setAmount(e.target.value);
            if (fieldError) setFieldError('');
          }}
        />

        <Select
          id={`${kind}-mode`}
          label={isDeposit ? 'Deposit Source' : 'Withdrawal Method'}
          value={mode}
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
          label="Reference / Remarks"
          placeholder={isDeposit ? 'e.g. Bonus Savings Deposit' : 'e.g. Monthly Rent Payment'}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />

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
