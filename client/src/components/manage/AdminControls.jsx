import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flag,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlock,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService, isMockMode } from '../../services/bankService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

const KYC_BADGE = {
  Verified: 'success',
  'Pending Review': 'warning',
  Rejected: 'danger',
  'Not Submitted': 'neutral',
};

export function AdminControls({ onNotify }) {
  const { isAdmin, refreshOverview } = useAuth();
  const [allAccounts, setAllAccounts] = useState([]);
  const [allTransactions, setAllTransactions] = useState([]);
  const [accountQuery, setAccountQuery] = useState('');
  const [txFilter, setTxFilter] = useState('ALL');
  const [txQuery, setTxQuery] = useState('');
  const [showAllTx, setShowAllTx] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState('');
  const [error, setError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');

  // Freeze confirmation modal state
  const [freezeTarget, setFreezeTarget] = useState(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezeReasonError, setFreezeReasonError] = useState('');

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const [accs, txns] = await Promise.all([
        bankService.adminGetAllAccounts(),
        bankService.adminGetAllTransactions(),
      ]);
      setAllAccounts(accs);
      setAllTransactions(txns);
    } catch (err) {
      setError(err.message || 'Unable to load admin oversight data.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    async function fetchInitial() {
      setLoading(true);
      setError('');
      try {
        const [accs, txns] = await Promise.all([
          bankService.adminGetAllAccounts(),
          bankService.adminGetAllTransactions(),
        ]);
        if (!active) return;
        setAllAccounts(accs);
        setAllTransactions(txns);
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Unable to load admin oversight data.');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const adminStats = useMemo(() => {
    const frozen = allAccounts.filter((a) => a.status === 'Frozen').length;
    const pendingKyc = allAccounts.filter((a) => a.kyc?.status === 'Pending Review').length;
    const flaggedTx = allTransactions.filter((t) => t.status === 'Flagged').length;
    return {
      totalAccounts: allAccounts.length,
      activeAccounts: allAccounts.length - frozen,
      frozenAccounts: frozen,
      pendingKyc,
      flaggedTx,
    };
  }, [allAccounts, allTransactions]);

  const filteredAccounts = useMemo(() => {
    const q = accountQuery.trim().toLowerCase();
    if (!q) return allAccounts;
    return allAccounts.filter(
      (acc) =>
        (acc.accountNumber || '').toLowerCase().includes(q) ||
        (acc.holderName || '').toLowerCase().includes(q) ||
        (acc.mobile || '').includes(q)
    );
  }, [allAccounts, accountQuery]);

  const filteredTransactions = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    const list = allTransactions.filter((tx) => {
      if (txFilter !== 'ALL' && tx.status !== txFilter) return false;
      if (!q) return true;
      return (
        (tx.id || '').toLowerCase().includes(q) ||
        (tx.holderName || '').toLowerCase().includes(q) ||
        (tx.accountNumber || '').toLowerCase().includes(q) ||
        (tx.remarks || '').toLowerCase().includes(q)
      );
    });
    return showAllTx ? list : list.slice(0, 10);
  }, [allTransactions, txFilter, txQuery, showAllTx]);

  const totalMatchingTx = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    return allTransactions.filter((tx) => {
      if (txFilter !== 'ALL' && tx.status !== txFilter) return false;
      if (!q) return true;
      return (
        (tx.id || '').toLowerCase().includes(q) ||
        (tx.holderName || '').toLowerCase().includes(q) ||
        (tx.accountNumber || '').toLowerCase().includes(q) ||
        (tx.remarks || '').toLowerCase().includes(q)
      );
    }).length;
  }, [allTransactions, txFilter, txQuery]);

  if (!isAdmin) {
    return (
      <Card
        title="Administrator Controls"
        subtitle="Restricted to NovaBank Compliance & Operations Administrators"
        action={<Badge variant="neutral">Customer Role</Badge>}
      >
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <ShieldCheck className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
          <p>
            You are currently signed in as a <strong className="text-navy-900">Customer</strong>.
            Only <strong className="text-navy-900">Administrators</strong> can freeze or unfreeze
            accounts, approve KYC submissions, or reverse flagged transactions.
          </p>
        </div>
      </Card>
    );
  }

  const handleToggleFreeze = async (account, shouldFreeze, reason = '') => {
    if (!isAdmin) return;
    if (shouldFreeze) {
      const trimmed = reason.trim();
      if (trimmed.length < 5) {
        setFreezeReasonError('Provide a compliance reason (at least 5 characters).');
        return;
      }
    }

    setActionId(account.id);
    setError('');
    setLocalSuccess('');
    try {
      await bankService.adminToggleFreeze(account.id, shouldFreeze, reason.trim());
      await Promise.all([loadAdminData(), refreshOverview()]);
      const msg = `Account ${account.accountNumber} (${account.holderName}) has been ${
        shouldFreeze ? 'frozen' : 'unfrozen'
      }.`;
      setLocalSuccess(msg);
      onNotify?.({ type: 'success', message: msg });
      setFreezeTarget(null);
      setFreezeReason('');
      setFreezeReasonError('');
    } catch (err) {
      setError(err.message || 'Unable to update account status.');
    } finally {
      setActionId('');
    }
  };

  const handleVerifyKyc = async (account, nextStatus) => {
    if (!isAdmin) return;
    setActionId(`kyc-${account.id}`);
    setError('');
    setLocalSuccess('');
    try {
      await bankService.adminVerifyKyc(account.id, nextStatus);
      await Promise.all([loadAdminData(), refreshOverview()]);
      const msg = `KYC ${nextStatus === 'Verified' ? 'approved' : 'rejected'} for ${
        account.holderName
      } (${account.accountNumber}).`;
      setLocalSuccess(msg);
      onNotify?.({ type: 'success', message: msg });
    } catch (err) {
      setError(err.message || 'Failed to update KYC status.');
    } finally {
      setActionId('');
    }
  };

  const handleUpdateTransaction = async (tx, status) => {
    if (!isAdmin) return;
    setActionId(tx.id);
    setError('');
    setLocalSuccess('');
    try {
      await bankService.adminUpdateTransactionStatus(
        tx.id,
        status,
        `Marked ${status} by Admin`
      );
      await Promise.all([loadAdminData(), refreshOverview()]);
      const msg = `Transaction ${tx.id} updated to ${status}.`;
      setLocalSuccess(msg);
      onNotify?.({ type: 'success', message: msg });
    } catch (err) {
      setError(err.message || 'Unable to update transaction.');
    } finally {
      setActionId('');
    }
  };

  return (
    <div className="space-y-6">
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      {localSuccess && (
        <Alert type="success" message={localSuccess} onClose={() => setLocalSuccess('')} />
      )}

      {/* Admin Oversight Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Accounts
          </p>
          <p className="text-xl font-mono font-bold text-navy-900 mt-1 tabular-nums">
            {adminStats.totalAccounts}
          </p>
          <p className="text-[11px] text-emerald-600 font-medium mt-0.5">
            {adminStats.activeAccounts} Active
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Frozen Accounts
          </p>
          <p className="text-xl font-mono font-bold text-rose-600 mt-1 tabular-nums">
            {adminStats.frozenAccounts}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Deposits &amp; withdrawals blocked</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pending KYC
          </p>
          <p className="text-xl font-mono font-bold text-amber-600 mt-1 tabular-nums">
            {adminStats.pendingKyc}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Awaiting compliance review</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Flagged Transactions
          </p>
          <p className="text-xl font-mono font-bold text-navy-900 mt-1 tabular-nums">
            {adminStats.flaggedTx}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Across {allTransactions.length} total</p>
        </div>
      </div>

      {/* Admin Freeze / Unfreeze Controls */}
      <Card
        title="Admin Account Freeze & Compliance Controls"
        subtitle="Freeze suspicious accounts, restore access, or approve/reject pending KYC submissions"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={accountQuery}
                onChange={(e) => setAccountQuery(e.target.value)}
                placeholder="Search account or holder..."
                aria-label="Search customer accounts"
                className="h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-navy-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              loading={loading}
              onClick={loadAdminData}
            >
              Refresh
            </Button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">Account</th>
                <th className="py-3 px-4">Holder</th>
                <th className="py-3 px-4">Balance</th>
                <th className="py-3 px-4">KYC</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 pl-4 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    {loading ? 'Loading customer accounts...' : 'No customer accounts match your search.'}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => {
                  const isFrozen = acc.status === 'Frozen';
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-navy-900">
                          {acc.accountNumber}
                        </p>
                        <p className="text-[11px] text-slate-400">{acc.accountType}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-navy-900">{acc.holderName}</p>
                        <p className="text-xs text-slate-500">{acc.mobile}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-navy-900 tabular-nums whitespace-nowrap">
                        {formatCurrency(acc.balance)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Badge variant={KYC_BADGE[acc.kyc?.status] || 'neutral'}>
                            {acc.kyc?.status || 'Not Submitted'}
                          </Badge>
                          {isMockMode && acc.kyc?.status === 'Pending Review' && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleVerifyKyc(acc, 'Verified')}
                                disabled={actionId === `kyc-${acc.id}`}
                                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <span className="text-slate-300">/</span>
                              <button
                                type="button"
                                onClick={() => handleVerifyKyc(acc, 'Rejected')}
                                disabled={actionId === `kyc-${acc.id}`}
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-rose-600 hover:text-rose-800 underline cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" />
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <Badge variant={isFrozen ? 'danger' : 'success'}>{acc.status}</Badge>
                        {isFrozen && acc.freezeReason && (
                          <p className="text-[11px] text-rose-600 max-w-[200px] truncate mt-0.5">
                            {acc.freezeReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                        {isFrozen ? (
                          <Button
                            size="sm"
                            variant="accent"
                            icon={Unlock}
                            loading={actionId === acc.id}
                            onClick={() => handleToggleFreeze(acc, false)}
                          >
                            Unfreeze
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="danger"
                            icon={Lock}
                            loading={actionId === acc.id}
                            onClick={() => {
                              setFreezeTarget(acc);
                              setFreezeReason('');
                              setFreezeReasonError('');
                            }}
                          >
                            Freeze
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin Transaction Management */}
      <Card
        title="Admin Transaction Management"
        subtitle="Review customer ledger activity, flag anomalies, or reverse erroneous entries"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={txQuery}
                onChange={(e) => setTxQuery(e.target.value)}
                placeholder="Search TXN ID, holder..."
                aria-label="Search global transactions"
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-navy-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1">
              {['ALL', 'Completed', 'Flagged', 'Reversed'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTxFilter(tab)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    txFilter === tab
                      ? 'bg-navy-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-4">Transaction</th>
                <th className="py-3 px-4">Account Holder</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 pl-4 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    {loading ? 'Loading transactions...' : 'No transactions match the selected filter.'}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pr-4">
                      <p className="font-mono text-xs font-semibold text-navy-900">{tx.id}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{tx.remarks}</p>
                      <p className="text-[11px] text-slate-400">{formatDateTime(tx.createdAt)}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-medium text-navy-900">{tx.holderName || 'Customer'}</p>
                      <p className="font-mono text-[11px] text-slate-400">{tx.accountNumber}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold tabular-nums whitespace-nowrap">
                      <span className={tx.type === 'Deposit' ? 'text-emerald-600' : 'text-navy-900'}>
                        {tx.type === 'Deposit' ? '+' : '-'}
                        {formatCurrency(tx.amount)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge
                        variant={
                          tx.status === 'Completed'
                            ? 'success'
                            : tx.status === 'Flagged'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {tx.status}
                      </Badge>
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                      {isMockMode ? (
                        <div className="inline-flex items-center gap-1.5">
                          {tx.status !== 'Completed' && tx.status !== 'Reversed' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={CheckCircle2}
                              loading={actionId === tx.id}
                              onClick={() => handleUpdateTransaction(tx, 'Completed')}
                            >
                              Approve
                            </Button>
                          )}
                          {tx.status === 'Completed' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Flag}
                              loading={actionId === tx.id}
                              onClick={() => handleUpdateTransaction(tx, 'Flagged')}
                            >
                              Flag
                            </Button>
                          )}
                          {tx.status !== 'Reversed' && (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={RotateCcw}
                              loading={actionId === tx.id}
                              onClick={() => handleUpdateTransaction(tx, 'Reversed')}
                            >
                              Reverse
                            </Button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Read-only ledger</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalMatchingTx > 10 && (
          <div className="pt-4 mt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {filteredTransactions.length} of {totalMatchingTx} matching transactions
            </span>
            <button
              type="button"
              onClick={() => setShowAllTx((prev) => !prev)}
              className="font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              {showAllTx ? 'Show Latest 10' : `Show All (${totalMatchingTx})`}
            </button>
          </div>
        )}
      </Card>

      {/* Freeze Reason Modal */}
      <Modal
        isOpen={Boolean(freezeTarget)}
        onClose={() => {
          setFreezeTarget(null);
          setFreezeReasonError('');
        }}
        title="Freeze Bank Account"
        subtitle={
          freezeTarget
            ? `${freezeTarget.holderName} • ${freezeTarget.accountNumber}`
            : ''
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (freezeTarget) {
              handleToggleFreeze(freezeTarget, true, freezeReason);
            }
          }}
          noValidate
          className="space-y-4"
        >
          <Alert
            type="warning"
            message="Freezing this account will immediately block deposits and withdrawals until an administrator unfrees it."
          />
          <Input
            id="freeze-reason"
            label="Compliance Reason"
            placeholder="e.g. Unusual wire activity pending verification"
            maxLength={140}
            value={freezeReason}
            error={freezeReasonError}
            onChange={(e) => {
              setFreezeReason(e.target.value);
              if (freezeReasonError) setFreezeReasonError('');
            }}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setFreezeTarget(null);
                setFreezeReasonError('');
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              icon={Lock}
              loading={actionId === freezeTarget?.id}
            >
              Confirm Freeze
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
