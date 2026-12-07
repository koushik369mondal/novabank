import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  ShieldCheck,
  UserCog,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { AppLayout } from '../components/layout/AppLayout';
import { AdminControls } from '../components/manage/AdminControls';
import { CreateAccountForm } from '../components/manage/CreateAccountForm';
import { DepositWithdrawForms } from '../components/manage/DepositWithdrawForms';
import { EditAccountForm } from '../components/manage/EditAccountForm';
import { IdProofUpload } from '../components/manage/IdProofUpload';
import { Alert } from '../components/ui/Alert';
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
  const [notification, setNotification] = useState('');

  const handleNotify = (msg) => {
    setNotification(msg);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showBanking = activeSection === 'all' || activeSection === 'banking';
  const showKycProfile = activeSection === 'all' || activeSection === 'kyc';
  const showAdmin = activeSection === 'all' || activeSection === 'admin';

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
              Open bank accounts, deposit or withdraw funds, submit KYC ID proof, and manage settings.
            </p>
          </div>
          <Link to="/dashboard">
            <Button variant="secondary" icon={ArrowLeft}>
              Back to Dashboard
            </Button>
          </Link>
        </div>

        {/* Section Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {SECTION_TABS.map(({ id, label, icon: Icon }) => {
            if (id === 'admin' && !isAdmin && activeSection !== 'admin') {
              // Still allow clicking to view Admin role status card
            }
            return (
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
              </button>
            );
          })}
        </div>

        {notification && (
          <Alert
            type="success"
            message={notification}
            onClose={() => setNotification('')}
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
                key={`${user?.id}-${user?.fullName}-${user?.mobile}-${primaryAccount?.id || 'none'}`}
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
