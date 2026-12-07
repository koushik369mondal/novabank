import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Filter,
  ListFilter,
  Phone,
  PlusCircle,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import {
  formatCurrency,
  formatMobile,
  maskAccountNumber,
} from '../utils/formatters';
import { AppLayout } from '../components/layout/AppLayout';
import { PassbookView } from '../components/banking/PassbookView';
import { Pagination } from '../components/banking/Pagination';
import { QuickTransactionModal } from '../components/banking/QuickTransactionModal';
import { TransactionTable } from '../components/banking/TransactionTable';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

const PAGE_SIZE = 10;

export function DashboardPage() {
  const { user, accounts, primaryAccount, transactions, overviewLoading } = useAuth();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [revealAccountNo, setRevealAccountNo] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);

  const [viewMode, setViewMode] = useState('transactions'); // 'transactions' | 'passbook'
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'Deposit' | 'Withdrawal'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'Completed' | 'Flagged' | 'Reversed'
  const [currentPage, setCurrentPage] = useState(1);

  const [modalState, setModalState] = useState({ open: false, mode: 'deposit' });
  const [bannerMessage, setBannerMessage] = useState('');

  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) || primaryAccount || accounts[0] || null;

  // Scope transactions to active account and apply search/filters
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (activeAccount && tx.accountId !== activeAccount.id) return false;
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;

      if (q) {
        const matchesId = (tx.id || '').toLowerCase().includes(q);
        const matchesRemarks = (tx.remarks || '').toLowerCase().includes(q);
        const matchesMode = (tx.mode || '').toLowerCase().includes(q);
        const matchesAmount = String(tx.amount).includes(q);
        if (!matchesId && !matchesRemarks && !matchesMode && !matchesAmount) {
          return false;
        }
      }
      return true;
    });
  }, [transactions, activeAccount, typeFilter, statusFilter, searchQuery]);

  const paginatedTransactions = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredTransactions.slice(start, start + PAGE_SIZE);
  }, [filteredTransactions, currentPage]);

  const handleCopyAccount = async () => {
    if (!activeAccount?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(activeAccount.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || typeFilter !== 'ALL' || statusFilter !== 'ALL';

  const clearFilters = () => {
    setSearchQuery('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setCurrentPage(1);
  };

  const isFrozen = activeAccount?.status === 'Frozen';

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Top Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-navy-900 tracking-tight">
                Welcome back, {user?.fullName?.split(' ')[0] || 'Customer'}
              </h1>
              {activeAccount && (
                <Badge variant={isFrozen ? 'danger' : 'success'}>
                  {activeAccount.status} Account
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Manage your balances, inspect real-time ledger activity, and export your passbook.
            </p>
          </div>

          {accounts.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="dash-account-select" className="text-xs font-semibold text-slate-500">
                Account:
              </label>
              <select
                id="dash-account-select"
                value={activeAccount?.id || ''}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nickname} ({acc.accountNumber})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {bannerMessage && (
          <Alert
            type="success"
            message={bannerMessage}
            onClose={() => setBannerMessage('')}
          />
        )}

        {isFrozen && (
          <Alert
            type="warning"
            title="Account Temporarily Frozen"
            message={
              activeAccount.freezeReason ||
              'Deposits and withdrawals are currently restricted. Please contact an administrator.'
            }
          />
        )}

        {/* If user registered fresh and has no bank account yet */}
        {!overviewLoading && !activeAccount ? (
          <Card>
            <div className="py-8 text-center max-w-md mx-auto space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <Building2 className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-navy-900">
                  No Bank Account Provisioned Yet
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Open your first NovaBank digital savings or checking account in under a minute to
                  receive an account number and start transacting.
                </p>
              </div>
              <Link to="/manage" className="inline-block">
                <Button variant="primary" icon={PlusCircle}>
                  Create Bank Account
                </Button>
              </Link>
            </div>
          </Card>
        ) : (
          /* Balance Card + Account Holder Info */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Hero Balance & Quick Actions Card */}
            <div className="lg:col-span-7 rounded-2xl bg-gradient-to-br from-navy-900 via-navy-900 to-navy-800 text-white p-6 sm:p-7 shadow-navy relative overflow-hidden flex flex-col justify-between">
              <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-blue-500/15 blur-2xl pointer-events-none" />

              <div className="relative z-10 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-blue-200">
                    {activeAccount?.nickname || 'Available Balance'}
                  </p>
                  <div className="flex items-center gap-3 mt-2">
                    <p className="text-3xl sm:text-4xl font-extrabold font-mono tracking-tight tabular-nums">
                      {hideBalance
                        ? '••••••••'
                        : formatCurrency(activeAccount?.balance ?? 0)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setHideBalance((prev) => !prev)}
                      aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-blue-100 transition-colors cursor-pointer"
                    >
                      {hideBalance ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-blue-100">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{activeAccount?.accountType || 'Premier Savings'}</span>
                </div>
              </div>

              {/* Account Number Row */}
              <div className="relative z-10 mt-6 pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-300">
                    Account Number
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono text-sm sm:text-base font-semibold tracking-wider">
                      {maskAccountNumber(activeAccount?.accountNumber, revealAccountNo)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRevealAccountNo((p) => !p)}
                      aria-label="Toggle account number visibility"
                      className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {revealAccountNo ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyAccount}
                      aria-label="Copy account number"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/10 hover:bg-white/20 text-blue-100 transition-colors cursor-pointer"
                    >
                      {copiedAccount ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Deposit & Withdraw Action Buttons */}
                <div className="flex items-center gap-2.5">
                  <Button
                    variant="accent"
                    icon={ArrowDownLeft}
                    disabled={isFrozen}
                    onClick={() => setModalState({ open: true, mode: 'deposit' })}
                  >
                    Deposit
                  </Button>
                  <Button
                    variant="secondary"
                    icon={ArrowUpRight}
                    disabled={isFrozen}
                    onClick={() => setModalState({ open: true, mode: 'withdraw' })}
                  >
                    Withdraw
                  </Button>
                </div>
              </div>
            </div>

            {/* Account Holder Information Card */}
            <Card
              title="Account Holder Information"
              subtitle="Verified profile & banking coordinates"
              className="lg:col-span-5"
              action={
                <Link
                  to="/manage"
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Edit Details &rarr;
                </Link>
              }
            >
              <dl className="grid grid-cols-2 gap-y-4 gap-x-4 text-sm">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Account Holder
                  </dt>
                  <dd className="font-semibold text-navy-900 mt-1 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">{activeAccount?.holderName || user?.fullName}</span>
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Mobile Number
                  </dt>
                  <dd className="font-medium text-navy-900 mt-1 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{formatMobile(user?.mobile)}</span>
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Branch &amp; Routing
                  </dt>
                  <dd className="font-medium text-navy-900 mt-1 text-xs">
                    {activeAccount?.branchName || 'Digital Core'}
                    <span className="block font-mono text-[11px] text-slate-500">
                      {activeAccount?.ifscOrRouting || 'NVBK0004120'}
                    </span>
                  </dd>
                </div>

                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    KYC Verification
                  </dt>
                  <dd className="mt-1">
                    <Badge
                      variant={
                        activeAccount?.kyc?.status === 'Verified'
                          ? 'success'
                          : activeAccount?.kyc?.status === 'Pending Review'
                          ? 'warning'
                          : 'neutral'
                      }
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {activeAccount?.kyc?.status || 'Not Submitted'}
                    </Badge>
                  </dd>
                </div>
              </dl>
            </Card>
          </div>
        )}

        {/* Transactions & Passbook Section */}
        {activeAccount && (
          <Card
            title={viewMode === 'transactions' ? 'Recent Transactions' : 'Digital Passbook View'}
            subtitle={
              viewMode === 'transactions'
                ? 'Search, filter, and browse your account activity (10 records per page)'
                : 'Chronological bank passbook with running balance, export, and print support'
            }
            action={
              <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/70 no-print">
                <button
                  type="button"
                  onClick={() => setViewMode('transactions')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'transactions'
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <ListFilter className="w-3.5 h-3.5" />
                  <span>Transactions</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('passbook')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'passbook'
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Passbook View</span>
                </button>
              </div>
            }
          >
            {/* Search & Filter Toolbar */}
            <div className="pb-5 mb-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by Transaction ID, description, or amount..."
                  aria-label="Search transactions"
                  className="w-full h-10 pl-10 pr-9 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-navy-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-navy-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1">
                  <Filter className="w-3.5 h-3.5" />
                  <span>Filter:</span>
                </div>

                {['ALL', 'Deposit', 'Withdrawal'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTypeFilter(t);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      typeFilter === t
                        ? 'bg-navy-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t === 'ALL' ? 'All Types' : `${t}s`}
                  </button>
                ))}

                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-8.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Completed">Completed</option>
                  <option value="Flagged">Flagged</option>
                  <option value="Reversed">Reversed</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {viewMode === 'transactions' ? (
              <>
                <TransactionTable transactions={paginatedTransactions} />
                <Pagination
                  currentPage={currentPage}
                  totalItems={filteredTransactions.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={setCurrentPage}
                />
              </>
            ) : (
              <>
                <PassbookView
                  account={activeAccount}
                  transactions={paginatedTransactions}
                />
                <div className="mt-4">
                  <Pagination
                    currentPage={currentPage}
                    totalItems={filteredTransactions.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                  />
                </div>
              </>
            )}
          </Card>
        )}
      </div>

      {/* Quick Deposit / Withdraw Modal */}
      {modalState.open && (
        <QuickTransactionModal
          key={`${modalState.mode}-${activeAccount?.id || 'none'}`}
          isOpen={modalState.open}
          mode={modalState.mode}
          onClose={() => setModalState((p) => ({ ...p, open: false }))}
          onSuccess={(msg) => setBannerMessage(msg)}
        />
      )}
    </AppLayout>
  );
}
