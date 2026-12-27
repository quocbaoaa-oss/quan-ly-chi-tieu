import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { PeriodMode, Transaction } from '../types/finance';
import { formatVND } from '../utils/format';
import { computeHistorySummary } from '../utils/calculations';
import { formatDayGroupHeader, getPeriodLabel, isDateInPeriod } from '../utils/period';
import { PeriodBar } from './PeriodBar';
import { TransactionRow } from './TransactionRow';

type HistoryFilter = 'all' | 'Chồng' | 'Vợ' | 'invest' | 'transfer' | 'reimburse';

interface HistoryViewProps {
  transactions: Transaction[];
  selectedMonth: string;
  periodMode: PeriodMode;
  hideBalance: boolean;
  onShiftPeriod: (delta: number) => void;
  onPeriodModeChange: (mode: PeriodMode) => void;
  onEditTx: (tx: Transaction) => void;
}

const FILTERS: { key: HistoryFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'Chồng', label: 'Chồng' },
  { key: 'Vợ', label: 'Vợ' },
  { key: 'invest', label: 'Đầu tư' },
  { key: 'transfer', label: 'Chuyển quỹ' },
  { key: 'reimburse', label: 'Chi hộ' },
];

export function HistoryView({
  transactions,
  selectedMonth,
  periodMode,
  hideBalance,
  onShiftPeriod,
  onPeriodModeChange,
  onEditTx,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => isDateInPeriod(t.date, selectedMonth, periodMode))
      .filter((t) => {
        if (filter === 'Chồng') return t.who === 'Chồng';
        if (filter === 'Vợ') return t.who === 'Vợ';
        if (filter === 'invest') return t.type === 'invest';
        if (filter === 'transfer') return t.type === 'transfer';
        if (filter === 'reimburse') return t.reimburse;
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        const hay = [t.title, t.category, t.wallet, t.toWallet, t.who]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [transactions, selectedMonth, periodMode, filter, search]);

  const summary = useMemo(() => computeHistorySummary(filtered), [filtered]);

  const groups = useMemo(() => {
    const result: { date: string; items: Transaction[]; net: number }[] = [];
    const map = new Map<string, { date: string; items: Transaction[]; net: number }>();
    filtered.forEach((tx) => {
      const key = tx.date || 'unknown';
      let g = map.get(key);
      if (!g) {
        g = { date: key, items: [], net: 0 };
        map.set(key, g);
        result.push(g);
      }
      g.items.push(tx);
      if (tx.type !== 'transfer') {
        g.net += tx.amount;
      }
    });
    return result;
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-0.5">
        <div>
          <h1 className="text-lg font-bold text-slate-800">Sổ ghi giao dịch</h1>
          <p className="text-xs text-slate-400">Chạm vào một dòng để sửa hoặc xóa</p>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-slate-200/70 text-slate-600 font-semibold">
          {filtered.length} mục
        </span>
      </div>

      <PeriodBar
        selectedMonth={selectedMonth}
        periodMode={periodMode}
        onShift={onShiftPeriod}
        onModeChange={onPeriodModeChange}
      />

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm ghi chú, danh mục, ví..."
          className="w-full pl-9 pr-9 py-2.5 text-sm rounded-xl bg-white border border-slate-200 text-slate-800 focus:outline-none focus:border-emerald-400 shadow-sm"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center"
            aria-label="Xóa tìm kiếm"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 text-xs">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1.5 rounded-full whitespace-nowrap transition-colors shrink-0 ${
              filter === f.key
                ? 'bg-emerald-500 text-white font-semibold shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-emerald-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-2xl bg-white border border-slate-100 shadow-sm text-xs">
        <div className="px-2 py-1 rounded-xl bg-emerald-50/70">
          <div className="text-emerald-700/80 font-medium">Thu vào</div>
          <div className="font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
            {formatVND(summary.totalIn, hideBalance)}
          </div>
        </div>
        <div className="px-2 py-1 rounded-xl bg-rose-50/70">
          <div className="text-rose-600/80 font-medium">Chi ra</div>
          <div className="font-bold text-rose-600 tabular-nums mt-0.5 truncate">
            {formatVND(-summary.totalOut, hideBalance)}
          </div>
        </div>
        <div className="px-2 py-1 rounded-xl bg-slate-50">
          <div className="text-slate-500 font-medium">Ròng</div>
          <div
            className={`font-bold tabular-nums mt-0.5 truncate ${
              summary.net >= 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {formatVND(summary.net, hideBalance)}
          </div>
        </div>
      </div>

      {/* Grouped List */}
      <div className="space-y-3">
        {groups.length ? (
          groups.map((g) => (
            <div
              key={g.date}
              className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden"
            >
              <div className="px-3.5 py-2 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">
                  {formatDayGroupHeader(g.date)}
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    g.net > 0
                      ? 'text-emerald-600'
                      : g.net < 0
                        ? 'text-slate-700'
                        : 'text-slate-400'
                  }`}
                >
                  {g.net === 0 ? '0 ₫' : formatVND(g.net, hideBalance)}
                </span>
              </div>
              <div className="divide-y divide-slate-100 px-3.5">
                {g.items.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    hideBalance={hideBalance}
                    onEdit={onEditTx}
                  />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-2xl bg-white border border-slate-100 shadow-sm p-8 text-center text-xs text-slate-400">
            Không tìm thấy giao dịch phù hợp trong {getPeriodLabel(selectedMonth, periodMode)}.
          </div>
        )}
      </div>
    </div>
  );
}
