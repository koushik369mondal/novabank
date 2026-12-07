import { ArrowDownLeft, ArrowUpRight, ChevronRight, ReceiptText, SearchX } from 'lucide-react';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

const STATUS_BADGE = {
  Completed: 'success',
  Flagged: 'warning',
  Reversed: 'danger',
};

export function TransactionTable({
  transactions = [],
  totalCount = transactions.length,
  hasFilters = false,
  loading = false,
  onClearFilters,
  onSelectTransaction,
}) {
  if (loading && transactions.length === 0) {
    return (
      <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading transactions">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-14 rounded-xl bg-slate-100/80 animate-pulse flex items-center justify-between px-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-200" />
              <div className="space-y-1.5">
                <div className="w-36 h-3 rounded bg-slate-200" />
                <div className="w-24 h-2.5 rounded bg-slate-200/70" />
              </div>
            </div>
            <div className="w-20 h-3.5 rounded bg-slate-200" />
          </div>
        ))}
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className="py-12 text-center">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
          {hasFilters ? <SearchX className="w-6 h-6" /> : <ReceiptText className="w-6 h-6" />}
        </div>
        <p className="text-sm font-semibold text-navy-900">
          {hasFilters ? 'No matching transactions found' : 'No transactions recorded yet'}
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
          {hasFilters || totalCount > 0
            ? 'Try clearing your search query or adjusting the type, status, or date filters.'
            : 'Use the Deposit or Withdraw shortcuts above to record your first transaction.'}
        </p>
        {hasFilters && onClearFilters && (
          <div className="mt-4">
            <Button variant="secondary" size="sm" onClick={onClearFilters}>
              Reset Search &amp; Filters
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="py-3 pr-4">Transaction ID</th>
              <th className="py-3 px-4">Date &amp; Time</th>
              <th className="py-3 px-4">Description</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 pl-2 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {transactions.map((tx) => {
              const isDeposit = tx.type === 'Deposit';
              const isInteractive = Boolean(onSelectTransaction);
              return (
                <tr
                  key={tx.id}
                  onClick={isInteractive ? () => onSelectTransaction(tx) : undefined}
                  onKeyDown={
                    isInteractive
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTransaction(tx);
                          }
                        }
                      : undefined
                  }
                  tabIndex={isInteractive ? 0 : undefined}
                  className={`transition-colors group ${
                    isInteractive
                      ? 'hover:bg-blue-50/40 focus:bg-blue-50/50 focus:outline-none cursor-pointer'
                      : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="py-3.5 pr-4 font-mono text-xs font-semibold text-navy-900 whitespace-nowrap">
                    {tx.id}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(tx.createdAt)}
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-navy-900 text-sm leading-snug">
                      {tx.remarks}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">{tx.mode}</p>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        isDeposit ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center ${
                          isDeposit
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-slate-100 text-navy-900'
                        }`}
                      >
                        {isDeposit ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </span>
                      {tx.type}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <Badge variant={STATUS_BADGE[tx.status] || 'neutral'}>
                      {tx.status}
                    </Badge>
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                      isDeposit ? 'text-emerald-600' : 'text-navy-900'
                    }`}
                  >
                    {isDeposit ? '+' : '-'}
                    {formatCurrency(tx.amount)}
                  </td>
                  <td className="py-3.5 pl-2 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span>
                        {tx.balanceAfter !== undefined ? formatCurrency(tx.balanceAfter) : '—'}
                      </span>
                      {isInteractive && (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden divide-y divide-slate-100">
        {transactions.map((tx) => {
          const isDeposit = tx.type === 'Deposit';
          const isInteractive = Boolean(onSelectTransaction);
          return (
            <div
              key={tx.id}
              onClick={isInteractive ? () => onSelectTransaction(tx) : undefined}
              role={isInteractive ? 'button' : undefined}
              tabIndex={isInteractive ? 0 : undefined}
              onKeyDown={
                isInteractive
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTransaction(tx);
                      }
                    }
                  : undefined
              }
              className={`py-3.5 flex items-start justify-between gap-3 ${
                isInteractive ? 'cursor-pointer active:bg-slate-50 rounded-xl px-1 -mx-1' : ''
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    isDeposit
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-slate-100 text-navy-900'
                  }`}
                >
                  {isDeposit ? (
                    <ArrowDownLeft className="w-4 h-4" />
                  ) : (
                    <ArrowUpRight className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy-900 truncate">{tx.remarks}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    <span className="font-mono">{tx.id}</span> &bull; {tx.mode}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {formatDateTime(tx.createdAt)}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 space-y-1">
                <p
                  className={`text-sm font-mono font-bold tabular-nums ${
                    isDeposit ? 'text-emerald-600' : 'text-navy-900'
                  }`}
                >
                  {isDeposit ? '+' : '-'}
                  {formatCurrency(tx.amount)}
                </p>
                <Badge variant={STATUS_BADGE[tx.status] || 'neutral'}>{tx.status}</Badge>
                {tx.balanceAfter !== undefined && (
                  <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                    Bal: {formatCurrency(tx.balanceAfter)}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
