import { useEffect, useMemo, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import { FundItem, PeriodMode, Transaction } from '../types/finance';
import { formatCompactVND, formatPlainVND, formatVND } from '../utils/format';
import { computePeriodSummary, filterTransactionsByAccount } from '../utils/calculations';
import { getPeriodLabel, isDateInPeriod } from '../utils/period';
import { TransactionRow } from './TransactionRow';

type DetailFilter = 'all' | 'income' | 'expense' | 'invest' | 'transfer';

interface AccountDetailModalProps {
  fund: FundItem | null;
  transactions: Transaction[];
  funds: FundItem[];
  selectedMonth: string;
  periodMode: PeriodMode;
  hideBalance: boolean;
  onClose: () => void;
  onEditTx: (tx: Transaction) => void;
}

export function AccountDetailModal({
  fund,
  transactions,
  funds,
  selectedMonth,
  periodMode,
  hideBalance,
  onClose,
  onEditTx,
}: AccountDetailModalProps) {
  const [rangeMode, setRangeMode] = useState<'all' | 'period'>('all');
  const [filter, setFilter] = useState<DetailFilter>('all');

  useEffect(() => {
    if (!fund) return;
    setRangeMode('all');
    setFilter('all');
  }, [fund]);

  const accountTxAll = useMemo(() => {
    if (!fund) return [];
    return filterTransactionsByAccount(transactions, funds, fund.id).sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.txTime || '').localeCompare(a.txTime || '') ||
        b.id.localeCompare(a.id)
    );
  }, [fund, transactions, funds]);

  const scopedTx = useMemo(() => {
    if (rangeMode === 'all') return accountTxAll;
    return accountTxAll.filter((t) => isDateInPeriod(t.date, selectedMonth, periodMode));
  }, [accountTxAll, rangeMode, selectedMonth, periodMode]);

  const summary = useMemo(() => computePeriodSummary(scopedTx), [scopedTx]);

  const transferStats = useMemo(() => {
    if (!fund) return { count: 0, net: 0 };
    let count = 0;
    let net = 0;
    scopedTx.forEach((t) => {
      if (t.type !== 'transfer') return;
      count++;
      const abs = Math.abs(Math.round(t.amount));
      if (t.wallet === fund.name && t.toWallet === fund.name) return;
      if (t.toWallet === fund.name) net += abs;
      else if (t.wallet === fund.name) net -= abs;
    });
    return { count, net };
  }, [fund, scopedTx]);

  const shownTx = useMemo(() => {
    if (filter === 'all') return scopedTx;
    return scopedTx.filter((t) => t.type === filter);
  }, [scopedTx, filter]);

  const netForAccount = (tx: Transaction) => {
    if (!fund) return tx.amount;
    const abs = Math.abs(Math.round(tx.amount));
    if (tx.type === 'transfer') {
      if (tx.toWallet === fund.name && tx.wallet !== fund.name) return abs;
      if (tx.wallet === fund.name && tx.toWallet !== fund.name) return -abs;
      return 0;
    }
    return tx.amount;
  };

  const shownTotal = useMemo(
    () => shownTx.reduce((sum, tx) => sum + netForAccount(tx), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shownTx, fund]
  );

  if (!fund) return null;

  const ownerLabel =
    fund.owner === 'shared'
      ? 'Ví chung (2 vợ chồng)'
      : fund.owner === 'wife'
        ? 'Tài khoản Vợ (Hoàng Oanh)'
        : 'Tài khoản Chồng (Quốc Bảo)';

  const headerGradient =
    fund.owner === 'shared'
      ? 'from-emerald-500 to-teal-500'
      : fund.owner === 'wife'
        ? 'from-rose-500 to-pink-500'
        : 'from-sky-500 to-indigo-500';

  const filterChips: { key: DetailFilter; label: string; count: number }[] = [
    { key: 'all', label: 'Tất cả', count: scopedTx.length },
    { key: 'income', label: 'Thu', count: summary.incomeTx.length },
    { key: 'expense', label: 'Chi', count: summary.expenseTx.length },
    { key: 'invest', label: 'Đầu tư', count: summary.investTx.length },
    { key: 'transfer', label: 'Chuyển quỹ', count: transferStats.count },
  ];

  const opening = fund.openingBalance ?? 0;

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-[2px] flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-xl max-h-[90dvh] flex flex-col bg-slate-50 rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`p-4 sm:p-5 bg-gradient-to-br ${headerGradient} text-white shrink-0 space-y-3`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold truncate">{fund.name}</h2>
                <p className="text-xs text-white/85 truncate">{ownerLabel}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center shrink-0"
              aria-label="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-end justify-between gap-2 flex-wrap">
            <div>
              <p className="text-xs text-white/80">Số dư hiện tại</p>
              <p className="text-2xl font-bold tabular-nums tracking-tight">
                {formatPlainVND(fund.balance, hideBalance)}
              </p>
            </div>
            {opening !== 0 && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/20 tabular-nums">
                Đầu kỳ: {formatPlainVND(opening, hideBalance)}
              </span>
            )}
          </div>

          {/* Range toggle */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-black/15 text-xs">
            <button
              type="button"
              onClick={() => setRangeMode('all')}
              className={`py-1.5 rounded-lg font-semibold transition-all ${
                rangeMode === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-white/85'
              }`}
            >
              Tất cả thời gian ({accountTxAll.length})
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('period')}
              className={`py-1.5 rounded-lg font-semibold transition-all ${
                rangeMode === 'period' ? 'bg-white text-slate-800 shadow-sm' : 'text-white/85'
              }`}
            >
              {getPeriodLabel(selectedMonth, periodMode)}
            </button>
          </div>
        </div>

        {/* Metrics + Filter Chips */}
        <div className="p-3.5 sm:p-4 bg-white border-b border-slate-100 space-y-3 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="px-2.5 py-2 rounded-xl bg-emerald-50 border border-emerald-100">
              <div className="text-emerald-700/80 font-medium">Tổng Thu</div>
              <div className="font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
                {formatCompactVND(summary.totalIncome, hideBalance)}
              </div>
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-rose-50 border border-rose-100">
              <div className="text-rose-600/80 font-medium">Tổng Chi</div>
              <div className="font-bold text-rose-600 tabular-nums mt-0.5 truncate">
                {formatCompactVND(summary.totalExpense, hideBalance)}
              </div>
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-sky-50 border border-sky-100">
              <div className="text-sky-700/80 font-medium">Đầu tư ròng</div>
              <div className="font-bold text-sky-700 tabular-nums mt-0.5 truncate">
                {formatCompactVND(summary.netInvest, hideBalance)}
              </div>
            </div>
            <div className="px-2.5 py-2 rounded-xl bg-indigo-50 border border-indigo-100">
              <div className="text-indigo-700/80 font-medium">Chuyển quỹ</div>
              <div className="font-bold text-indigo-700 tabular-nums mt-0.5 truncate">
                {transferStats.net === 0
                  ? '0 ₫'
                  : formatVND(transferStats.net, hideBalance)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
            {filterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilter(chip.key)}
                className={`px-3 py-1.5 rounded-full whitespace-nowrap shrink-0 transition-colors border ${
                  filter === chip.key
                    ? 'bg-slate-800 text-white border-slate-800 font-semibold'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {chip.label} ({chip.count})
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Full Transaction List */}
        <div className="flex-1 overflow-y-auto px-4 bg-white divide-y divide-slate-100">
          {shownTx.length ? (
            shownTx.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                hideBalance={hideBalance}
                onEdit={onEditTx}
              />
            ))
          ) : (
            <p className="py-10 text-center text-xs text-slate-400">
              Chưa có giao dịch nào phù hợp cho tài khoản này.
            </p>
          )}
        </div>

        {/* Footer Total */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
          <span className="text-slate-500">
            Biến động ròng ({shownTx.length} giao dịch)
          </span>
          <span
            className={`font-bold tabular-nums ${
              shownTotal > 0
                ? 'text-emerald-600'
                : shownTotal < 0
                  ? 'text-rose-600'
                  : 'text-slate-600'
            }`}
          >
            {shownTotal === 0 ? '0 ₫' : formatVND(shownTotal, hideBalance)}
          </span>
        </div>
      </div>
    </div>
  );
}
