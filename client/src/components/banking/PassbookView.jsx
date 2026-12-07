import { BookOpen, Download, Printer } from 'lucide-react';
import { addPaise, fromPaise, toPaise } from '../../services/bankingRules';
import { formatCurrency, formatDateShort } from '../../utils/formatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

const STATUS_DOT = {
  Completed: 'bg-emerald-500',
  Flagged: 'bg-amber-500',
  Reversed: 'bg-rose-500',
};

function PassbookRows({ rows, onSelectTransaction }) {
  return rows.map((tx) => {
    const isDeposit = tx.type === 'Deposit';
    const isReversed = tx.status === 'Reversed';
    const isInteractive = Boolean(onSelectTransaction);
    return (
      <tr
        key={tx.id}
        onClick={isInteractive ? () => onSelectTransaction(tx) : undefined}
        className={`transition-colors ${
          isInteractive ? 'hover:bg-blue-50/40 cursor-pointer' : 'hover:bg-blue-50/30'
        } ${isReversed ? 'opacity-65' : ''}`}
      >
        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
          {formatDateShort(tx.createdAt)}
        </td>
        <td className="py-3 px-4 font-mono text-xs font-semibold text-navy-900 whitespace-nowrap">
          {tx.id}
        </td>
        <td className="py-3 px-4">
          <p className={`font-medium text-navy-900 ${isReversed ? 'line-through' : ''}`}>
            {tx.remarks}
          </p>
          <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 mt-0.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[tx.status] || 'bg-slate-400'}`}
            />
            <span>
              {tx.mode} &bull; {tx.status}
            </span>
          </p>
        </td>
        <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900 whitespace-nowrap">
          {!isDeposit ? formatCurrency(tx.amount) : '—'}
        </td>
        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 font-semibold whitespace-nowrap">
          {isDeposit ? formatCurrency(tx.amount) : '—'}
        </td>
        <td className="py-3 px-4 text-right font-mono font-bold text-navy-900 tabular-nums whitespace-nowrap">
          {tx.balanceAfter !== undefined ? formatCurrency(tx.balanceAfter) : '—'}
        </td>
      </tr>
    );
  });
}

export function PassbookView({
  account,
  transactions = [],
  allTransactions = transactions,
  hasFilters = false,
  onClearFilters,
  onSelectTransaction,
}) {
  const summarySource = allTransactions;

  const creditEntries = summarySource.filter(
    (t) => t.type === 'Deposit' && t.status !== 'Reversed'
  );
  const debitEntries = summarySource.filter(
    (t) => t.type === 'Withdrawal' && t.status !== 'Reversed'
  );

  const totalCredits = fromPaise(
    creditEntries.reduce((sumPaise, t) => addPaise(sumPaise, toPaise(t.amount ?? 0, { allowZero: true })), 0)
  );
  const totalDebits = fromPaise(
    debitEntries.reduce((sumPaise, t) => addPaise(sumPaise, toPaise(t.amount ?? 0, { allowZero: true })), 0)
  );

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Transaction ID',
      'Type',
      'Mode',
      'Particulars',
      'Debit',
      'Credit',
      'Balance',
      'Status',
    ];
    const rows = summarySource.map((tx) => [
      new Date(tx.createdAt).toISOString(),
      tx.id,
      tx.type,
      tx.mode,
      `"${(tx.remarks || '').replace(/"/g, '""')}"`,
      tx.type === 'Withdrawal' ? Number(tx.amount).toFixed(2) : '',
      tx.type === 'Deposit' ? Number(tx.amount).toFixed(2) : '',
      tx.balanceAfter !== undefined ? Number(tx.balanceAfter).toFixed(2) : '',
      tx.status,
    ]);
    const csvContent = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `NovaBank_Passbook_${account?.accountNumber || 'Statement'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Passbook Header Banner */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-navy-900 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-navy-900">Digital Passbook Ledger</h3>
              <Badge variant={account?.status === 'Frozen' ? 'danger' : 'success'}>
                {account?.status || 'Active'}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Holder: <span className="font-semibold text-navy-900">{account?.holderName || '—'}</span>
              {' '}&bull; Account{' '}
              <span className="font-mono font-semibold text-navy-900">
                {account?.accountNumber || '—'}
              </span>
              {' '}&bull; {account?.accountType || 'Savings'} &bull;{' '}
              {account?.branchName || 'Digital Hub'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <Button
            variant="secondary"
            size="sm"
            icon={Download}
            onClick={handleExportCsv}
            disabled={summarySource.length === 0}
          >
            Export CSV ({summarySource.length})
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Printer}
            onClick={() => window.print()}
            disabled={summarySource.length === 0}
          >
            Print Passbook
          </Button>
        </div>
      </div>

      {/* Ledger Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Credits ({creditEntries.length} {creditEntries.length === 1 ? 'entry' : 'entries'})
          </p>
          <p className="text-lg font-mono font-bold text-emerald-600 mt-1 tabular-nums">
            +{formatCurrency(totalCredits)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Debits ({debitEntries.length} {debitEntries.length === 1 ? 'entry' : 'entries'})
          </p>
          <p className="text-lg font-mono font-bold text-navy-900 mt-1 tabular-nums">
            -{formatCurrency(totalDebits)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Current Available Balance
          </p>
          <p className="text-lg font-mono font-bold text-blue-600 mt-1 tabular-nums">
            {formatCurrency(account?.balance ?? 0)}
          </p>
        </div>
      </div>

      {/* Passbook Ledger Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-left border-collapse">
          <thead className="bg-navy-900 text-white text-[11px] uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4 font-semibold">Date</th>
              <th className="py-3 px-4 font-semibold">Transaction ID</th>
              <th className="py-3 px-4 font-semibold">Particulars</th>
              <th className="py-3 px-4 font-semibold text-right">Debit (-)</th>
              <th className="py-3 px-4 font-semibold text-right">Credit (+)</th>
              <th className="py-3 px-4 font-semibold text-right">Balance</th>
            </tr>
          </thead>

          {/* On-screen paginated rows */}
          <tbody className="divide-y divide-slate-100 bg-white text-xs sm:text-sm print:hidden">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-500">
                  <p>
                    {hasFilters
                      ? 'No passbook entries match the current filters.'
                      : 'No passbook entries recorded for this account yet.'}
                  </p>
                  {hasFilters && onClearFilters && (
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="mt-2 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              <PassbookRows rows={transactions} onSelectTransaction={onSelectTransaction} />
            )}
          </tbody>

          {/* Full filtered passbook rows for print */}
          <tbody className="hidden print:table-row-group divide-y divide-slate-100 bg-white text-xs">
            <PassbookRows rows={summarySource} />
          </tbody>
        </table>
      </div>
    </div>
  );
}
