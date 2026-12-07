import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, DollarSign } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { addPaise, fromPaise, subtractPaise, toPaise } from '../../services/bankingRules';
import { bankService } from '../../services/bankService';
import { formatCurrency } from '../../utils/formatters';
import { validateAmount } from '../../utils/validators';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

const QUICK_AMOUNTS = [100, 250, 500, 1000];

export function QuickTransactionModal({
  isOpen,
  mode = 'deposit',
  defaultAccountId = '',
  onClose,
  onSuccess,
}) {
  const { user, accounts, primaryAccount, refreshOverview } = useAuth();
  const [selectedAccountId, setSelectedAccountId] = useState(
    defaultAccountId || primaryAccount?.id || ''
  );
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState(
    mode === 'deposit' ? 'Instant Transfer' : 'Bank Withdrawal'
  );
  const [remarks, setRemarks] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const isDeposit = mode === 'deposit';
  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) || primaryAccount || accounts[0] || null;

  const trimmedAmount = String(amount).trim();
  let projectedBalance = null;
  if (trimmedAmount !== '' && activeAccount) {
    try {
      const amountPaise = toPaise(trimmedAmount, { allowZero: false, allowNegative: false });
      const balancePaise = toPaise(activeAccount.balance ?? 0, { allowZero: true, allowNegative: false });
      const nextPaise = isDeposit
        ? addPaise(balancePaise, amountPaise)
        : Math.max(0, subtractPaise(balancePaise, amountPaise));
      projectedBalance = fromPaise(nextPaise);
    } catch {
      projectedBalance = null;
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!activeAccount) {
      setSubmitError('Please create a bank account first in Account Management.');
      return;
    }

    const validationMsg = validateAmount(amount, {
      min: 1,
      max: 100000,
      availableBalance: isDeposit ? null : activeAccount.balance,
    });
    if (validationMsg) {
      setFieldError(validationMsg);
      return;
    }

    setLoading(true);
    try {
      const payload = {
        accountId: activeAccount.id,
        amount: Number(amount),
        mode: channel,
        remarks,
      };
      const result = isDeposit
        ? await bankService.deposit(user.id, payload)
        : await bankService.withdraw(user.id, payload);

      await refreshOverview();
      onSuccess?.(
        `${isDeposit ? 'Deposited' : 'Withdrew'} ${formatCurrency(amount)} successfully (${result.transaction.id}).`
      );
      onClose();
    } catch (err) {
      setSubmitError(err.message || 'Transaction could not be processed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isDeposit ? 'Deposit Funds' : 'Withdraw Funds'}
      subtitle={
        activeAccount
          ? `Account ${activeAccount.accountNumber} • Available: ${formatCurrency(activeAccount.balance)}`
          : 'Select an active NovaBank account'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}

        {activeAccount?.status === 'Frozen' && (
          <Alert
            type="warning"
            title="Account Frozen"
            message={
              activeAccount.freezeReason ||
              'Transactions are suspended until an administrator unfreezes this account.'
            }
          />
        )}

        {accounts.length > 1 && (
          <Select
            id="modal-account"
            label="Target Account"
            value={activeAccount?.id || ''}
            onChange={(e) => {
              setSelectedAccountId(e.target.value);
              setFieldError('');
              setSubmitError('');
            }}
            options={accounts.map((acc) => ({
              value: acc.id,
              label: `${acc.accountNumber} (${acc.accountType}) — ${formatCurrency(acc.balance)}`,
            }))}
          />
        )}

        <div>
          <Input
            id="modal-amount"
            label="Amount (USD)"
            type="number"
            step="0.01"
            min="1"
            placeholder="0.00"
            icon={DollarSign}
            value={amount}
            error={fieldError}
            onChange={(e) => {
              setAmount(e.target.value);
              if (fieldError) setFieldError('');
            }}
          />
          <div className="flex flex-wrap gap-2 mt-2">
            {QUICK_AMOUNTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setAmount(String(preset));
                  setFieldError('');
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-navy-900 hover:bg-blue-50 hover:text-blue-700 transition-colors cursor-pointer"
              >
                {isDeposit ? '+' : ''}${preset}
              </button>
            ))}
            {!isDeposit && activeAccount?.balance > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAmount(String(Math.min(100000, activeAccount.balance)));
                  setFieldError('');
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"
              >
                Max Available
              </button>
            )}
          </div>
        </div>

        <Select
          id="modal-channel"
          label={isDeposit ? 'Funding Method' : 'Withdrawal Destination'}
          value={channel}
          onChange={(e) => setChannel(e.target.value)}
          options={
            isDeposit
              ? [
                  { value: 'Instant Transfer', label: 'Instant Bank Transfer' },
                  { value: 'ACH Direct Deposit', label: 'ACH Clearing' },
                  { value: 'Mobile Check Deposit', label: 'Mobile Check Deposit' },
                  { value: 'Wire Transfer', label: 'Domestic Wire Transfer' },
                ]
              : [
                  { value: 'Bank Withdrawal', label: 'Linked External Bank' },
                  { value: 'Wire Transfer', label: 'Domestic Wire Transfer' },
                  { value: 'ATM Cardless Cash', label: 'ATM Cardless Withdrawal' },
                ]
          }
        />

        <Input
          id="modal-remarks"
          label="Remarks (Optional)"
          placeholder={isDeposit ? 'e.g. Monthly Savings Top-up' : 'e.g. Utility / Vendor Payout'}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />

        {projectedBalance !== null && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500">Projected Balance After Transaction</span>
            <span className="font-mono font-bold text-navy-900 tabular-nums">
              {formatCurrency(projectedBalance)}
            </span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={isDeposit ? 'accent' : 'primary'}
            icon={isDeposit ? ArrowDownLeft : ArrowUpRight}
            loading={loading}
            disabled={activeAccount?.status === 'Frozen'}
          >
            {isDeposit ? 'Confirm Deposit' : 'Confirm Withdrawal'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
