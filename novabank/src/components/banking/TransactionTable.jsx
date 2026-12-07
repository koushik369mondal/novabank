import { ArrowDownLeft, ArrowUpRight, SearchX } from 'lucide-react';
import { formatCurrency, formatDateTime } from '../../utils/formatters';
import { Badge } from '../ui/Badge';

const STATUS_BADGE = {
  Completed: 'success',
  Flagged: 'warning',
  Reversed: 'danger',
};

export function TransactionTable({ transactions = [] }) {
  if (transactions.length === 0) {
    return (
      <div className="py-12 text-center">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <SearchX className="w-6 h-6" />
        </div>
        <p className="text-sm font-semibold text-navy-900">No matching transactions found</p>
        <p className="text-xs text-slate-500 mt-1">
          Try clearing your search query or adjusting the transaction filter.
        </p>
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
              <th className="py-3 pl-4 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {transactions.map((tx) => {
              const isDeposit = tx.type === 'Deposit';
              return (
                <tr
                  key={tx.id}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-3.5 pr-4 font-mono text-xs font-medium text-navy-900 whitespace-nowrap">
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
                    className={`py-3.5 pl-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                      isDeposit ? 'text-emerald-600' : 'text-navy-900'
                    }`}
                  >
                    {isDeposit ? '+' : '-'}
                    {formatCurrency(tx.amount)}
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
          return (
            <div key={tx.id} className="py-3.5 flex items-start justify-between gap-3">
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
                    <span className="font-mono">{tx.id}</span> &bull; {tx.type}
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
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
