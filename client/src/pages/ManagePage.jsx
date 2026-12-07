import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Lock,
  ShieldCheck,
  UserCog,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { formatCurrency } from '../utils/formatters';
import { AppLayout } from '../components/layout/AppLayout';
import { AdminControls } from '../components/manage/AdminControls';
import { CreateAccountForm } from '../components/manage/CreateAccountForm';
import { DepositWithdrawForms } from '../components/manage/DepositWithdrawForms';
import { EditAccountForm } from '../components/manage/EditAccountForm';
import { IdProofUpload } from '../components/manage/IdProofUpload';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';

const SECTION_TABS = [
  { id: 'all', label: 'All Controls', icon: Building2 },
  { id: 'banking', label: 'Accounts & Transfers', icon: Wallet },
  { id: 'kyc', label: 'KYC & Profile', icon: UserCog },
  { id: 'admin', label: 'Admin Controls', icon: ShieldCheck },
];

export function ManagePage() {
  const { user, primaryAccount, isAdmin } = useAuth();
  const [activeSection, setActiveSection] = useState('all');
  const [notification, setNotification] = useState(null);

  const handleNotify = (payload) => {
    if (!payload) return;
    if (typeof payload === 'string') {
      setNotification({ type: 'success', message: payload });
    } else {
      setNotification(payload);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showBanking = activeSection === 'all' || activeSection === 'banking';
  const showKycProfile = activeSection === 'all' || activeSection === 'kyc';
  const showAdmin = activeSection === 'all' || activeSection === 'admin';
  const isFrozen = primaryAccount?.status === 'Frozen';

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 tracking-tight">
              Account Management
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Open your bank account, deposit or withdraw funds, submit KYC ID proof, and manage
              settings.
            </p>
          </div>
          <Link to="/dashboard">
            <Button variant="secondary" icon={ArrowLeft}>
              Back to Dashboard
            </Button>
          </Link>
        </div>

        {/* Live Account & Compliance Status Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Account Number
            </p>
            <p className="text-sm font-mono font-bold text-navy-900 mt-1">
              {primaryAccount?.accountNumber || 'Not Provisioned'}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Available Balance
            </p>
            <p className="text-sm font-mono font-bold text-navy-900 mt-1 tabular-nums">
              {primaryAccount ? formatCurrency(primaryAccount.balance) : '—'}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Account Status
              </p>
              <div className="mt-1">
                {primaryAccount ? (
                  <Badge variant={isFrozen ? 'danger' : 'success'}>
                    {isFrozen && <Lock className="w-3 h-3" />}
                    {primaryAccount.status}
                  </Badge>
                ) : (
                  <Badge variant="neutral">Pending Setup</Badge>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              KYC Verification
            </p>
            <div className="mt-1">
              <Badge
                variant={
                  primaryAccount?.kyc?.status === 'Verified'
                    ? 'success'
                    : primaryAccount?.kyc?.status === 'Pending Review'
                    ? 'warning'
                    : primaryAccount?.kyc?.status === 'Rejected'
                    ? 'danger'
                    : 'neutral'
                }
              >
                {primaryAccount?.kyc?.status || 'Not Submitted'}
              </Badge>
            </div>
          </div>
        </div>

        {/* Section Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {SECTION_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeSection === id
                  ? 'bg-navy-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-navy-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {id === 'admin' && !isAdmin && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-500">
                  Admin Only
                </span>
              )}
            </button>
          ))}
        </div>

        {notification && (
          <Alert
            type={notification.type || 'success'}
            title={notification.title}
            message={notification.message}
            onClose={() => setNotification(null)}
          />
        )}

        {isFrozen && (
          <Alert
            type="warning"
            title="Account Currently Frozen"
            message={
              primaryAccount.freezeReason ||
              'Deposits and withdrawals are disabled until an administrator unfreezes your account.'
            }
          />
        )}

        <div className="space-y-6">
          {showBanking && (
            <>
              <CreateAccountForm onNotify={handleNotify} />
              <DepositWithdrawForms onNotify={handleNotify} />
            </>
          )}

          {showKycProfile && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <IdProofUpload onNotify={handleNotify} />
              <EditAccountForm
                key={`${user?.id}-${user?.fullName}-${user?.mobile}-${user?.email || ''}-${
                  user?.address || ''
                }-${primaryAccount?.id || 'none'}-${primaryAccount?.nickname || ''}`}
                onNotify={handleNotify}
              />
            </div>
          )}

          {showAdmin && <AdminControls onNotify={handleNotify} />}
        </div>
      </div>
    </AppLayout>
  );
}
