import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calendar,
  Check,
  Clock,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Filter,
  ListFilter,
  Mail,
  Phone,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { bankService, isMockMode } from '../services/bankService';
import {
  DEFAULT_PAGE_SIZE,
  addPaise,
  filterAndSortTransactions,
  fromPaise,
  paginateRecords,
  subtractPaise,
  toPaise,
} from '../services/bankingRules';
import {
  formatCurrency,
  formatDateShort,
  formatDateTime,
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
import { Modal } from '../components/ui/Modal';

const PAGE_SIZE = DEFAULT_PAGE_SIZE;

const STATUS_BADGE = {
  Completed: 'success',
  Flagged: 'warning',
  Reversed: 'danger',
};

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading banking dashboard">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 h-60 rounded-2xl bg-navy-900/15 animate-pulse" />
        <div className="lg:col-span-5 h-60 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-white border border-slate-200/80 animate-pulse"
          />
        ))}
      </div>
      <div className="h-80 rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
    </div>
  );
}

export function DashboardPage() {
  const {
    user,
    accounts,
    primaryAccount,
    transactions,
    overviewLoading,
    overviewError,
    refreshOverview,
  } = useAuth();

  const historySectionRef = useRef(null);

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [revealAccountNo, setRevealAccountNo] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [copiedTxId, setCopiedTxId] = useState('');

  const [viewMode, setViewMode] = useState('transactions'); // 'transactions' | 'passbook'
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'Deposit' | 'Withdrawal'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'Completed' | 'Flagged' | 'Reversed'
  const [dateRange, setDateRange] = useState('ALL'); // 'ALL' | '7D' | '30D' | '90D'
  const [sortOrder, setSortOrder] = useState('NEWEST'); // 'NEWEST' | 'OLDEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC'
  const [currentPage, setCurrentPage] = useState(1);
  const [referenceNow, setReferenceNow] = useState(() => Date.now());

  const [modalState, setModalState] = useState({ open: false, mode: 'deposit' });
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [bannerMessage, setBannerMessage] = useState('');
  const [remoteTxState, setRemoteTxState] = useState({
    transactions: [],
    pagination: { page: 1, limit: PAGE_SIZE, totalItems: 0, totalPages: 1 },
    loading: false,
    error: '',
  });

  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) || primaryAccount || accounts[0] || null;

  // All transactions belonging to the active account (newest first)
  const accountTransactions = useMemo(() => {
    if (!activeAccount) return [];
    return transactions
      .filter((tx) => tx.accountId === activeAccount.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [transactions, activeAccount]);

  // Latest 4 transactions for the Recent Transactions quick-glance strip
  const recentTransactions = useMemo(
    () => accountTransactions.slice(0, 4),
    [accountTransactions]
  );

  // Account-level financial summary metrics (integer paise math)
  const accountStats = useMemo(() => {
    let creditsPaise = 0;
    let debitsPaise = 0;
    let flaggedCount = 0;

    accountTransactions.forEach((tx) => {
      if (tx.status === 'Flagged') flaggedCount += 1;
      if (tx.status === 'Reversed') return;
      const amtPaise = toPaise(tx.amount ?? 0, { allowZero: true });
      if (tx.type === 'Deposit') {
        creditsPaise = addPaise(creditsPaise, amtPaise);
      } else if (tx.type === 'Withdrawal') {
        debitsPaise = addPaise(debitsPaise, amtPaise);
      }
    });

    return {
      credits: fromPaise(creditsPaise),
      debits: fromPaise(debitsPaise),
      netFlow: fromPaise(subtractPaise(creditsPaise, debitsPaise)),
      totalCount: accountTransactions.length,
      flaggedCount,
    };
  }, [accountTransactions]);

  // Apply search, type, status, date range, and sort order via bankingRules service layer
  const filteredTransactions = useMemo(
    () =>
      filterAndSortTransactions(accountTransactions, {
        searchQuery,
        typeFilter,
        statusFilter,
        dateRange,
        sortOrder,
        referenceNow,
      }),
    [accountTransactions, typeFilter, statusFilter, dateRange, referenceNow, searchQuery, sortOrder]
  );

  const pagination = useMemo(
    () => paginateRecords(filteredTransactions, currentPage, PAGE_SIZE),
    [filteredTransactions, currentPage]
  );
  const safeCurrentPage = pagination.currentPage;
  const paginatedTransactions = pagination.items;

  // In real AWS API mode, query GET /transactions for server-side search & pagination
  useEffect(() => {
    if (isMockMode || !activeAccount?.id) return;
    let active = true;
    const timer = setTimeout(async () => {
      setRemoteTxState((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const res = await bankService.getTransactions({
          accountId: activeAccount.id,
          searchQuery,
          typeFilter,
          statusFilter,
          sortOrder,
          page: currentPage,
          limit: PAGE_SIZE,
        });
        if (!active) return;
        setRemoteTxState({
          transactions: res.transactions || [],
          pagination: res.pagination || {
            page: currentPage,
            limit: PAGE_SIZE,
            totalItems: (res.transactions || []).length,
            totalPages: 1,
          },
          loading: false,
          error: '',
        });
      } catch (err) {
        if (!active) return;
        setRemoteTxState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Unable to load transactions.',
        }));
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    activeAccount?.id,
    searchQuery,
    typeFilter,
    statusFilter,
    sortOrder,
    currentPage,
    transactions.length,
  ]);

  const displayedTransactions = isMockMode ? paginatedTransactions : remoteTxState.transactions;
  const displayedTotalItems = isMockMode
    ? filteredTransactions.length
    : remoteTxState.pagination.totalItems;
  const displayedPage = isMockMode
    ? safeCurrentPage
    : remoteTxState.pagination.page || currentPage;
  const tableLoading = isMockMode ? overviewLoading : overviewLoading || remoteTxState.loading;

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

  const handleCopyTxId = async (txId) => {
    if (!txId) return;
    try {
      await navigator.clipboard.writeText(txId);
      setCopiedTxId(txId);
      setTimeout(() => setCopiedTxId(''), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    dateRange !== 'ALL' ||
    sortOrder !== 'NEWEST';

  const clearFilters = () => {
    setSearchQuery('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setDateRange('ALL');
    setSortOrder('NEWEST');
    setCurrentPage(1);
  };

  const scrollToHistory = (mode = 'transactions') => {
    setViewMode(mode);
    historySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isFrozen = activeAccount?.status === 'Frozen';
  const showInitialSkeleton = overviewLoading && !activeAccount;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Top Welcome Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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
              Monitor your balances, execute instant deposits and withdrawals, and inspect your
              digital passbook.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            {accounts.length > 1 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="dash-account-select"
                  className="text-xs font-semibold text-slate-500"
                >
                  Account:
                </label>
                <select
                  id="dash-account-select"
                  value={activeAccount?.id || ''}
                  onChange={(e) => {
                    setSelectedAccountId(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-9.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.nickname} ({acc.accountNumber})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              loading={overviewLoading}
              onClick={refreshOverview}
              aria-label="Refresh dashboard data"
            >
              Refresh
            </Button>
          </div>
        </div>

        {overviewError && (
          <Alert
            type="error"
            title="Unable to sync banking data"
            message={overviewError}
          />
        )}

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

        {showInitialSkeleton ? (
          <DashboardSkeleton />
        ) : !activeAccount ? (
          /* Empty state when user registered fresh and has no bank account yet */
          <Card>
            <div className="py-10 text-center max-w-md mx-auto space-y-4">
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
          <>
            {/* Hero Balance Card + Account Holder Information */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Hero Balance & Quick Actions Card */}
              <div className="lg:col-span-7 rounded-2xl bg-gradient-to-br from-navy-900 via-navy-900 to-navy-800 text-white p-6 sm:p-7 shadow-navy relative overflow-hidden flex flex-col justify-between">
                <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-blue-500/15 blur-2xl pointer-events-none" />
                <div className="absolute -bottom-20 -left-16 w-56 h-56 rounded-full bg-blue-400/10 blur-2xl pointer-events-none" />

                <div className="relative z-10 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-blue-200">
                      Available Bank Balance &bull; {activeAccount.nickname || 'Primary Account'}
                    </p>
                    <div className="flex items-center gap-3 mt-2.5">
                      <p className="text-3xl sm:text-4xl font-extrabold font-mono tracking-tight tabular-nums">
                        {hideBalance
                          ? '••••••••'
                          : formatCurrency(activeAccount.balance ?? 0)}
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
                    <span>{activeAccount.accountType || 'Premier Savings'}</span>
                  </div>
                </div>

                {/* Account Number Row + Deposit & Withdraw Shortcuts */}
                <div className="relative z-10 mt-6 pt-5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-slate-300">
                      Account Number
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono text-sm sm:text-base font-semibold tracking-wider">
                        {maskAccountNumber(activeAccount.accountNumber, revealAccountNo)}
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

                  {/* Deposit & Withdraw Action Shortcuts */}
                  <div className="flex items-center gap-2.5 no-print">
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
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 no-print"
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
                      <span className="truncate">{activeAccount.holderName || user?.fullName}</span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Mobile Number
                    </dt>
                    <dd className="font-medium text-navy-900 mt-1 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{formatMobile(user?.mobile)}</span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Email Address
                    </dt>
                    <dd className="font-medium text-navy-900 mt-1 flex items-center gap-1.5 text-xs">
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{user?.email || 'Not provided'}</span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Opened On
                    </dt>
                    <dd className="font-medium text-navy-900 mt-1 flex items-center gap-1.5 text-xs">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{formatDateShort(activeAccount.createdAt)}</span>
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Branch &amp; Routing
                    </dt>
                    <dd className="font-medium text-navy-900 mt-1 text-xs">
                      <span className="block truncate">
                        {activeAccount.branchName || 'Digital Core'}
                      </span>
                      <span className="block font-mono text-[11px] text-slate-500">
                        {activeAccount.ifscOrRouting || 'NVBK0004120'}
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
                          activeAccount.kyc?.status === 'Verified'
                            ? 'success'
                            : activeAccount.kyc?.status === 'Pending Review'
                            ? 'warning'
                            : 'neutral'
                        }
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {activeAccount.kyc?.status || 'Not Submitted'}
                      </Badge>
                    </dd>
                  </div>
                </dl>
              </Card>
            </div>

            {/* Account Summary KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Credits
                  </p>
                  <p className="text-xl font-mono font-bold text-emerald-600 mt-1 tabular-nums">
                    +{formatCurrency(accountStats.credits)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Debits
                  </p>
                  <p className="text-xl font-mono font-bold text-navy-900 mt-1 tabular-nums">
                    -{formatCurrency(accountStats.debits)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-navy-900 flex items-center justify-center shrink-0">
                  <TrendingDown className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Net Ledger Flow
                  </p>
                  <p
                    className={`text-xl font-mono font-bold mt-1 tabular-nums ${
                      accountStats.netFlow >= 0 ? 'text-blue-600' : 'text-rose-600'
                    }`}
                  >
                    {accountStats.netFlow >= 0 ? '+' : ''}
                    {formatCurrency(accountStats.netFlow)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-card p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Transactions
                  </p>
                  <p className="text-xl font-mono font-bold text-navy-900 mt-1 tabular-nums">
                    {accountStats.totalCount}
                  </p>
                  {accountStats.flaggedCount > 0 && (
                    <p className="text-[11px] font-medium text-amber-600 mt-0.5">
                      {accountStats.flaggedCount} flagged for review
                    </p>
                  )}
                </div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Recent Transactions Quick-Glance Strip */}
            <Card
              title="Recent Transactions"
              subtitle="Latest activity posted to your account (click any entry for receipt details)"
              className="no-print"
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => scrollToHistory('transactions')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    Full History &darr;
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => scrollToHistory('passbook')}
                    className="text-xs font-semibold text-navy-900 hover:text-blue-700 cursor-pointer"
                  >
                    Open Passbook &rarr;
                  </button>
                </div>
              }
            >
              {recentTransactions.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">
                  No recent transactions yet. Use <strong className="text-navy-900">Deposit</strong>{' '}
                  or <strong className="text-navy-900">Withdraw</strong> above to get started.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {recentTransactions.map((tx) => {
                    const isDeposit = tx.type === 'Deposit';
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => setSelectedTransaction(tx)}
                        className="text-left rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-blue-50/40 hover:border-blue-200 p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isDeposit
                                  ? 'bg-emerald-50 text-emerald-600'
                                  : 'bg-slate-200/70 text-navy-900'
                              }`}
                            >
                              {isDeposit ? (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-slate-500 truncate">
                              {tx.id}
                            </span>
                          </div>
                          <Badge variant={STATUS_BADGE[tx.status] || 'neutral'}>
                            {tx.status}
                          </Badge>
                        </div>

                        <div>
                          <p className="text-xs font-semibold text-navy-900 truncate">
                            {tx.remarks}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {formatDateTime(tx.createdAt)}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
                          <span className="text-[11px] text-slate-500 truncate">{tx.mode}</span>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              isDeposit ? 'text-emerald-600' : 'text-navy-900'
                            }`}
                          >
                            {isDeposit ? '+' : '-'}
                            {formatCurrency(tx.amount)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Full Transaction History & Digital Passbook Section */}
            <div ref={historySectionRef}>
              <Card
                title={
                  viewMode === 'transactions' ? 'Transaction History' : 'Digital Passbook View'
                }
                subtitle={
                  viewMode === 'transactions'
                    ? 'Search, filter, and browse your complete account ledger (10 records per page)'
                    : 'Chronological bank passbook with running balance, full CSV export, and print support'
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
                      <span>Transaction History</span>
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
                <div className="pb-5 mb-5 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
                  <div className="relative flex-1 xl:max-w-lg">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Search by Transaction ID, description, mode, or amount..."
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
                      <span>Filters:</span>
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

                    <select
                      aria-label="Filter by date range"
                      value={dateRange}
                      onChange={(e) => {
                        setDateRange(e.target.value);
                        setReferenceNow(Date.now());
                        setCurrentPage(1);
                      }}
                      className="h-8.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    >
                      <option value="ALL">All Dates</option>
                      <option value="7D">Last 7 Days</option>
                      <option value="30D">Last 30 Days</option>
                      <option value="90D">Last 90 Days</option>
                    </select>

                    <select
                      aria-label="Sort transactions"
                      value={sortOrder}
                      onChange={(e) => {
                        setSortOrder(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="h-8.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-navy-900 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    >
                      <option value="NEWEST">Newest First</option>
                      <option value="OLDEST">Oldest First</option>
                      <option value="AMOUNT_DESC">Amount: High to Low</option>
                      <option value="AMOUNT_ASC">Amount: Low to High</option>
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

                {!isMockMode && remoteTxState.error && (
                  <div className="mb-4">
                    <Alert
                      type="error"
                      message={remoteTxState.error}
                      onClose={() => setRemoteTxState((p) => ({ ...p, error: '' }))}
                    />
                  </div>
                )}

                {viewMode === 'transactions' ? (
                  <>
                    <TransactionTable
                      transactions={displayedTransactions}
                      totalCount={accountTransactions.length}
                      hasFilters={hasActiveFilters}
                      loading={tableLoading}
                      onClearFilters={clearFilters}
                      onSelectTransaction={setSelectedTransaction}
                    />
                    <Pagination
                      currentPage={displayedPage}
                      totalItems={displayedTotalItems}
                      pageSize={PAGE_SIZE}
                      onPageChange={setCurrentPage}
                    />
                  </>
                ) : (
                  <>
                    <PassbookView
                      account={activeAccount}
                      transactions={displayedTransactions}
                      allTransactions={filteredTransactions}
                      hasFilters={hasActiveFilters}
                      onClearFilters={clearFilters}
                      onSelectTransaction={setSelectedTransaction}
                    />
                    <div className="mt-4">
                      <Pagination
                        currentPage={displayedPage}
                        totalItems={displayedTotalItems}
                        pageSize={PAGE_SIZE}
                        onPageChange={setCurrentPage}
                      />
                    </div>
                  </>
                )}
              </Card>
            </div>
          </>
        )}
      </div>

      {/* Quick Deposit / Withdraw Modal */}
      {modalState.open && (
        <QuickTransactionModal
          key={`${modalState.mode}-${activeAccount?.id || 'none'}`}
          isOpen={modalState.open}
          mode={modalState.mode}
          defaultAccountId={activeAccount?.id || ''}
          onClose={() => setModalState((p) => ({ ...p, open: false }))}
          onSuccess={(msg) => {
            setBannerMessage(msg);
            setReferenceNow(Date.now());
            setCurrentPage(1);
          }}
        />
      )}

      {/* Transaction Details / Receipt Modal */}
      <Modal
        isOpen={Boolean(selectedTransaction)}
        onClose={() => setSelectedTransaction(null)}
        title="Transaction Receipt"
        subtitle={
          selectedTransaction
            ? `${selectedTransaction.type} • ${formatDateTime(selectedTransaction.createdAt)}`
            : ''
        }
      >
        {selectedTransaction && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Amount
                </p>
                <p
                  className={`text-2xl font-mono font-extrabold tabular-nums mt-0.5 ${
                    selectedTransaction.type === 'Deposit'
                      ? 'text-emerald-600'
                      : 'text-navy-900'
                  }`}
                >
                  {selectedTransaction.type === 'Deposit' ? '+' : '-'}
                  {formatCurrency(selectedTransaction.amount)}
                </p>
              </div>
              <Badge variant={STATUS_BADGE[selectedTransaction.status] || 'neutral'}>
                {selectedTransaction.status}
              </Badge>
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs font-medium text-slate-500">Transaction ID</dt>
                <dd className="flex items-center gap-1.5 font-mono text-xs font-semibold text-navy-900">
                  <span>{selectedTransaction.id}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyTxId(selectedTransaction.id)}
                    aria-label="Copy transaction ID"
                    className="p-1 rounded-md text-slate-400 hover:text-navy-900 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedTxId === selectedTransaction.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs font-medium text-slate-500">Account Number</dt>
                <dd className="font-mono text-xs font-semibold text-navy-900">
                  {selectedTransaction.accountNumber || activeAccount?.accountNumber}
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs font-medium text-slate-500">Payment Channel</dt>
                <dd className="text-xs font-semibold text-navy-900">
                  {selectedTransaction.mode}
                </dd>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs font-medium text-slate-500">Balance After</dt>
                <dd className="font-mono text-xs font-bold text-navy-900 tabular-nums">
                  {selectedTransaction.balanceAfter !== undefined
                    ? formatCurrency(selectedTransaction.balanceAfter)
                    : '—'}
                </dd>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-4">
                <dt className="text-xs font-medium text-slate-500 shrink-0">Description</dt>
                <dd className="text-xs font-medium text-navy-900 text-right">
                  {selectedTransaction.remarks}
                </dd>
              </div>

              {selectedTransaction.adminNote && (
                <div className="py-2.5 flex items-start justify-between gap-4">
                  <dt className="text-xs font-medium text-slate-500 shrink-0">Compliance Note</dt>
                  <dd className="text-xs font-medium text-amber-700 text-right">
                    {selectedTransaction.adminNote}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-2 flex justify-end">
              <Button variant="primary" size="sm" onClick={() => setSelectedTransaction(null)}>
                Close Receipt
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppLayout>
  );
}
