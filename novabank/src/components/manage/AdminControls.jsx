import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flag,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { bankService } from '../../services/bankService';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';

export function AdminControls({ onNotify }) {
  const { isAdmin, refreshOverview } = useAuth();
  const [allAccounts, setAllAccounts] = useState([]);
  const [allTransactions, setAllTransactions] = useState([]);
  const [txFilter, setTxFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [actionId, setActionId] = useState('');
  const [error, setError] = useState('');

  // Freeze confirmation modal state
  const [freezeTarget, setFreezeTarget] = useState(null);
  const [freezeReason, setFreezeReason] = useState('');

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
    Promise.all([
      bankService.adminGetAllAccounts(),
      bankService.adminGetAllTransactions(),
    ])
      .then(([accs, txns]) => {
        if (!active) return;
        setAllAccounts(accs);
        setAllTransactions(txns);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Unable to load admin oversight data.');
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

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
            Sign in with an <strong className="text-navy-900">Admin</strong> account on the Login
            page to manage customer account freeze/unfreeze controls and global transaction reviews.
          </p>
        </div>
      </Card>
    );
  }

  const handleToggleFreeze = async (account, shouldFreeze, reason = '') => {
    setActionId(account.id);
    setError('');
    try {
      await bankService.adminToggleFreeze(account.id, shouldFreeze, reason);
      await Promise.all([loadAdminData(), refreshOverview()]);
      onNotify?.(
        `Account ${account.accountNumber} has been ${shouldFreeze ? 'frozen' : 'unfrozen'}.`
      );
      setFreezeTarget(null);
      setFreezeReason('');
    } catch (err) {
      setError(err.message || 'Unable to update account status.');
    } finally {
      setActionId('');
    }
  };

  const handleVerifyKyc = async (account) => {
    setActionId(`kyc-${account.id}`);
    setError('');
    try {
      await bankService.adminVerifyKyc(account.id, 'Verified');
      await Promise.all([loadAdminData(), refreshOverview()]);
      onNotify?.(`KYC verified for ${account.holderName} (${account.accountNumber}).`);
    } catch (err) {
      setError(err.message || 'Failed to update KYC status.');
    } finally {
      setActionId('');
    }
  };

  const handleUpdateTransaction = async (tx, status) => {
    setActionId(tx.id);
    setError('');
    try {
      await bankService.adminUpdateTransactionStatus(
        tx.id,
        status,
        `Marked ${status} by Admin`
      );
      await Promise.all([loadAdminData(), refreshOverview()]);
      onNotify?.(`Transaction ${tx.id} updated to ${status}.`);
    } catch (err) {
      setError(err.message || 'Unable to update transaction.');
    } finally {
      setActionId('');
    }
  };

  const filteredTransactions = allTransactions
    .filter((tx) => (txFilter === 'ALL' ? true : tx.status === txFilter))
    .slice(0, 12);

  return (
    <div className="space-y-6">
      {error && <Alert type="error" message={error} onClose={() => setError('')} />}

      {/* Admin Freeze / Unfreeze Controls */}
      <Card
        title="Admin Account Freeze & Compliance Controls"
        subtitle="Freeze suspicious accounts, restore access, or approve pending KYC submissions"
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={loadAdminData}
          >
            Refresh
          </Button>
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
              {allAccounts.map((acc) => {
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
                        <Badge
                          variant={
                            acc.kyc?.status === 'Verified'
                              ? 'success'
                              : acc.kyc?.status === 'Pending Review'
                              ? 'warning'
                              : 'neutral'
                          }
                        >
                          {acc.kyc?.status || 'Not Submitted'}
                        </Badge>
                        {acc.kyc?.status === 'Pending Review' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyKyc(acc)}
                            disabled={actionId === `kyc-${acc.id}`}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge variant={isFrozen ? 'danger' : 'success'}>{acc.status}</Badge>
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
                          }}
                        >
                          Freeze
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin Transaction Management */}
      <Card
        title="Admin Transaction Management"
        subtitle="Review recent customer ledger activity, flag anomalies, or reverse erroneous entries"
        action={
          <div className="flex items-center gap-1.5">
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
              {filteredTransactions.map((tx) => (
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Freeze Reason Modal */}
      <Modal
        isOpen={Boolean(freezeTarget)}
        onClose={() => setFreezeTarget(null)}
        title="Freeze Bank Account"
        subtitle={
          freezeTarget
            ? `${freezeTarget.holderName} • ${freezeTarget.accountNumber}`
            : ''
        }
      >
        <div className="space-y-4">
          <Alert
            type="warning"
            message="Freezing this account will immediately block deposits and withdrawals until unfrozen."
          />
          <Input
            id="freeze-reason"
            label="Compliance Reason"
            placeholder="e.g. Unusual wire activity pending verification"
            value={freezeReason}
            onChange={(e) => setFreezeReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setFreezeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon={Lock}
              loading={actionId === freezeTarget?.id}
              onClick={() => handleToggleFreeze(freezeTarget, true, freezeReason)}
            >
              Confirm Freeze
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
