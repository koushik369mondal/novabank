import { useState } from 'react';
import { Building2, CheckCircle2, PlusCircle } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
import { formatCurrency } from '../../utils/formatters';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

export function CreateAccountForm({ onNotify }) {
  const { user, accounts, refreshOverview } = useAuth();
  const [accountType, setAccountType] = useState('Premier Savings');
  const [nickname, setNickname] = useState('');
  const [branchName, setBranchName] = useState('San Francisco Digital Hub');
  const [initialDeposit, setInitialDeposit] = useState('500');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const nextErrors = {};

    const depositNum = Number(initialDeposit);
    if (initialDeposit === '' || !Number.isFinite(depositNum) || depositNum < 0) {
      nextErrors.initialDeposit = 'Initial deposit must be $0.00 or higher.';
    } else if (depositNum > 500000) {
      nextErrors.initialDeposit = 'Initial opening deposit cannot exceed $500,000.';
    }

    if (!branchName.trim()) {
      nextErrors.branchName = 'Please select or enter a branch.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      const created = await bankService.createAccount(user.id, {
        accountType,
        nickname,
        branchName,
        initialDeposit: depositNum,
      });
      await refreshOverview();
      setNickname('');
      setInitialDeposit('500');
      onNotify?.(
        `Bank account ${created.accountNumber} (${created.accountType}) opened with ${formatCurrency(created.balance)}.`
      );
    } catch (err) {
      setSubmitError(err.message || 'Unable to open bank account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="Create Bank Account"
      subtitle="Open a new digital checking or savings account with instant account number provisioning"
      action={
        <Badge variant="info">
          {accounts.length} Active {accounts.length === 1 ? 'Account' : 'Accounts'}
        </Badge>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Select
            id="create-account-type"
            label="Account Type"
            value={accountType}
            onChange={(e) => setAccountType(e.target.value)}
            options={[
              { value: 'Premier Savings', label: 'Premier Savings (4.25% APY)' },
              { value: 'Platinum Checking', label: 'Platinum Checking (Zero Fee)' },
              { value: 'Salary Direct', label: 'Salary Direct Account' },
              { value: 'Business Reserve', label: 'Business Reserve Account' },
            ]}
          />

          <Select
            id="create-branch"
            label="Home Branch Hub"
            value={branchName}
            error={errors.branchName}
            onChange={(e) => setBranchName(e.target.value)}
            options={[
              { value: 'San Francisco Digital Hub', label: 'San Francisco Digital Hub' },
              { value: 'New York Financial Center', label: 'New York Financial Center' },
              { value: 'Austin Regional Hub', label: 'Austin Regional Hub' },
              { value: 'Seattle Tech Branch', label: 'Seattle Tech Branch' },
            ]}
          />

          <Input
            id="create-nickname"
            label="Account Nickname (Optional)"
            placeholder="e.g. Emergency Reserve"
            icon={Building2}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
          />

          <Input
            id="create-initial-deposit"
            label="Initial Opening Deposit (USD)"
            type="number"
            min="0"
            step="0.01"
            placeholder="500.00"
            value={initialDeposit}
            error={errors.initialDeposit}
            onChange={(e) => {
              setInitialDeposit(e.target.value);
              if (errors.initialDeposit) setErrors((p) => ({ ...p, initialDeposit: '' }));
            }}
          />
        </div>

        {accounts.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-slate-600">Your Provisioned Accounts</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="bg-white rounded-xl border border-slate-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-navy-900 truncate">{acc.nickname}</p>
                    <p className="text-[11px] font-mono text-slate-500">{acc.accountNumber}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono font-bold text-navy-900">
                      {formatCurrency(acc.balance)}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" />
                      {acc.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Button type="submit" variant="primary" icon={PlusCircle} loading={loading}>
            Open Bank Account
          </Button>
        </div>
      </form>
    </Card>
  );
}
