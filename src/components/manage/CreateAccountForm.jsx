import { useState } from 'react';
import { Building2, CheckCircle2, Lock, Phone, PlusCircle } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
import { formatCurrency, formatMobile } from '../../utils/formatters';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';

const ACCOUNT_TYPES = [
  { value: 'Premier Savings', label: 'Premier Savings (4.25% APY)' },
  { value: 'Platinum Checking', label: 'Platinum Checking (Zero Fee)' },
  { value: 'Salary Direct', label: 'Salary Direct Account' },
  { value: 'Business Reserve', label: 'Business Reserve Account' },
];

const BRANCH_OPTIONS = [
  { value: 'San Francisco Digital Hub', label: 'San Francisco Digital Hub' },
  { value: 'New York Financial Center', label: 'New York Financial Center' },
  { value: 'Austin Regional Hub', label: 'Austin Regional Hub' },
  { value: 'Seattle Tech Branch', label: 'Seattle Tech Branch' },
];

export function CreateAccountForm({ onNotify }) {
  const { user, accounts, refreshOverview } = useAuth();
  const [accountType, setAccountType] = useState('Premier Savings');
  const [nickname, setNickname] = useState('');
  const [branchName, setBranchName] = useState('San Francisco Digital Hub');
  const [initialDeposit, setInitialDeposit] = useState('500');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [loading, setLoading] = useState(false);

  const hasExistingAccount = accounts.length > 0;
  const existingAccount = accounts[0] || null;

  const validateForm = () => {
    const nextErrors = {};

    if (!ACCOUNT_TYPES.some((t) => t.value === accountType)) {
      nextErrors.accountType = 'Select a valid account type.';
    }

    if (!branchName.trim()) {
      nextErrors.branchName = 'Please select a home branch.';
    }

    const trimmedNickname = nickname.trim();
    if (trimmedNickname.length > 40) {
      nextErrors.nickname = 'Account nickname must be 40 characters or fewer.';
    }

    const trimmedDeposit = String(initialDeposit).trim();
    const depositNum = Number(trimmedDeposit);
    if (trimmedDeposit === '' || !Number.isFinite(depositNum) || depositNum < 0) {
      nextErrors.initialDeposit = 'Initial deposit must be $0.00 or higher (negative balances are not allowed).';
    } else if (!/^\d+(\.\d{1,2})?$/.test(trimmedDeposit)) {
      nextErrors.initialDeposit = 'Enter a valid amount with up to 2 decimal places.';
    } else if (depositNum > 500000) {
      nextErrors.initialDeposit = 'Initial opening deposit cannot exceed $500,000.00.';
    }

    setErrors(nextErrors);
    return { valid: Object.keys(nextErrors).length === 0, depositNum };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (hasExistingAccount) {
      setSubmitError(
        `Duplicate accounts are not allowed. Only one bank account is permitted per mobile number (${formatMobile(user?.mobile)}).`
      );
      return;
    }

    const { valid, depositNum } = validateForm();
    if (!valid) return;

    setLoading(true);
    try {
      const created = await bankService.createAccount(user.id, {
        accountType,
        nickname: nickname.trim(),
        branchName,
        initialDeposit: depositNum,
      });
      await refreshOverview();
      setNickname('');
      setInitialDeposit('500');
      setErrors({});
      onNotify?.({
        type: 'success',
        message: `Bank account ${created.accountNumber} (${created.accountType}) opened with ${formatCurrency(created.balance)}.`,
      });
    } catch (err) {
      setSubmitError(err.message || 'Unable to open bank account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="Create Bank Account"
      subtitle="Open a digital checking or savings account (one account per registered mobile number)"
      action={
        <Badge variant={hasExistingAccount ? 'success' : 'info'}>
          {hasExistingAccount ? '1 / 1 Account Provisioned' : '0 / 1 Accounts'}
        </Badge>
      }
    >
      <div className="space-y-4">
        {submitError && (
          <Alert type="error" message={submitError} onClose={() => setSubmitError('')} />
        )}

        {hasExistingAccount && existingAccount ? (
          <>
            <Alert
              type="info"
              title="One Account Per Mobile Number"
              message={`Mobile number ${formatMobile(user?.mobile)} already has an active NovaBank account (${existingAccount.accountNumber}). Duplicate accounts are not permitted.`}
            />

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Provisioned Account Summary
                </p>
                <Badge variant={existingAccount.status === 'Frozen' ? 'danger' : 'success'}>
                  {existingAccount.status === 'Frozen' ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3" />
                  )}
                  {existingAccount.status}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-slate-200/70 px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-400">Account Number</p>
                  <p className="text-sm font-mono font-bold text-navy-900 mt-0.5">
                    {existingAccount.accountNumber}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200/70 px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-400">Nickname &amp; Type</p>
                  <p className="text-xs font-bold text-navy-900 mt-0.5 truncate">
                    {existingAccount.nickname}
                  </p>
                  <p className="text-[11px] text-slate-500">{existingAccount.accountType}</p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200/70 px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-400">Registered Mobile</p>
                  <p className="text-xs font-semibold text-navy-900 mt-0.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{formatMobile(existingAccount.mobile || user?.mobile)}</span>
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200/70 px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-400">Available Balance</p>
                  <p className="text-sm font-mono font-bold text-navy-900 mt-0.5 tabular-nums">
                    {formatCurrency(existingAccount.balance)}
                  </p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Holder: <strong className="text-navy-900">{user?.fullName}</strong> &bull;
                Registered Mobile:{' '}
                <strong className="text-navy-900">{formatMobile(user?.mobile)}</strong>
              </span>
              <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 rounded-full">
                Limit: 1 account per mobile
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Select
                id="create-account-type"
                label="Account Type"
                value={accountType}
                error={errors.accountType}
                onChange={(e) => {
                  setAccountType(e.target.value);
                  if (errors.accountType) setErrors((p) => ({ ...p, accountType: '' }));
                }}
                options={ACCOUNT_TYPES}
              />

              <Select
                id="create-branch"
                label="Home Branch Hub"
                value={branchName}
                error={errors.branchName}
                onChange={(e) => {
                  setBranchName(e.target.value);
                  if (errors.branchName) setErrors((p) => ({ ...p, branchName: '' }));
                }}
                options={BRANCH_OPTIONS}
              />

              <Input
                id="create-nickname"
                label="Account Nickname (Optional)"
                placeholder="e.g. Primary Everyday Account"
                icon={Building2}
                maxLength={40}
                value={nickname}
                error={errors.nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  if (errors.nickname) setErrors((p) => ({ ...p, nickname: '' }));
                }}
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

            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" icon={PlusCircle} loading={loading}>
                Open Bank Account
              </Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
