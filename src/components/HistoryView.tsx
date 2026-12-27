import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { PeriodMode, Transaction } from '../types/finance';
import { formatCompactVND, formatPlainVND, formatVND } from '../utils/format';
import { computeHistorySummary } from '../utils/calculations';
import {
  addMonthsYM,
  formatDayGroupHeader,
  getPeriodLabel,
  getTodayISO,
  isDateInPeriod,
  parseYearMonth,
} from '../utils/period';
import { PeriodBar } from './PeriodBar';
import { TransactionRow } from './TransactionRow';

type HistoryFilter = 'all' | 'Chồng' | 'Vợ' | 'invest' | 'transfer' | 'reimburse';
type HistoryViewMode = 'list' | 'calendar';

interface HistoryViewProps {
  transactions: Transaction[];
  selectedMonth: string;
  periodMode: PeriodMode;
  hideBalance: boolean;
  onShiftPeriod: (delta: number) => void;
  onPeriodModeChange: (mode: PeriodMode) => void;
  onChangeMonth: (ym: string) => void;
  onAddTxForDate: (dateISO: string) => void;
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

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export function HistoryView({
  transactions,
  selectedMonth,
  periodMode,
  hideBalance,
  onShiftPeriod,
  onPeriodModeChange,
  onChangeMonth,
  onAddTxForDate,
  onEditTx,
}: HistoryViewProps) {
  const [viewMode, setViewMode] = useState<HistoryViewMode>('list');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());

  const todayISO = getTodayISO();

  const matchesFilterAndSearch = (t: Transaction, q: string) => {
    if (filter === 'Chồng' && t.who !== 'Chồng') return false;
    if (filter === 'Vợ' && t.who !== 'Vợ') return false;
    if (filter === 'invest' && t.type !== 'invest') return false;
    if (filter === 'transfer' && t.type !== 'transfer') return false;
    if (filter === 'reimburse' && !t.reimburse) return false;
    if (!q) return true;
    const hay = [t.title, t.category, t.wallet, t.toWallet, t.who]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => isDateInPeriod(t.date, selectedMonth, periodMode))
      .filter((t) => matchesFilterAndSearch(t, q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, selectedMonth, periodMode, filter, search]);

  const calendarTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => isDateInPeriod(t.date, selectedMonth, 'month'))
      .filter((t) => matchesFilterAndSearch(t, q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, selectedMonth, filter, search]);

  // Đồng bộ ngày đang chọn khi chuyển tháng
  useEffect(() => {
    if (selectedDate.startsWith(selectedMonth)) return;
    if (todayISO.startsWith(selectedMonth)) {
      setSelectedDate(todayISO);
      return;
    }
    const latestInMonth = transactions
      .filter((t) => isDateInPeriod(t.date, selectedMonth, 'month'))
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    setSelectedDate(latestInMonth || `${selectedMonth}-01`);
  }, [selectedMonth, selectedDate, todayISO, transactions]);

  const activeDataForSummary = viewMode === 'calendar' ? calendarTx : filtered;
  const summary = useMemo(
    () => computeHistorySummary(activeDataForSummary),
    [activeDataForSummary]
  );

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

  const calendarByDay = useMemo(() => {
    const map = new Map<
      string,
      { inc: number; exp: number; hasInvest: boolean; items: Transaction[] }
    >();
    calendarTx.forEach((tx) => {
      const cur = map.get(tx.date) ?? { inc: 0, exp: 0, hasInvest: false, items: [] };
      const abs = Math.abs(Math.round(tx.amount));
      if (tx.type === 'income') {
        cur.inc += abs;
      } else if (tx.type === 'expense') {
        cur.exp += abs;
      } else if (tx.type === 'invest') {
        cur.hasInvest = true;
      }
      cur.items.push(tx);
      map.set(tx.date, cur);
    });
    return map;
  }, [calendarTx]);

  const calendarCells = useMemo(() => {
    const { y, m } = parseYearMonth(selectedMonth);
    const firstDay = new Date(y, m - 1, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Thứ 2 = 0
    const daysInMonth = new Date(y, m, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const cells: ({ dateISO: string; day: number } | null)[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startOffset + 1;
      if (dayNum < 1 || dayNum > daysInMonth) {
        cells.push(null);
      } else {
        cells.push({
          dateISO: `${y}-${String(m).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`,
          day: dayNum,
        });
      }
    }
    return cells;
  }, [selectedMonth]);

  const selectedDayItems = useMemo(
    () =>
      (calendarByDay.get(selectedDate)?.items ?? []).sort((a, b) =>
        (b.txTime || '').localeCompare(a.txTime || '') || b.id.localeCompare(a.id)
      ),
    [calendarByDay, selectedDate]
  );

  const selectedDaySummary = useMemo(
    () => computeHistorySummary(selectedDayItems),
    [selectedDayItems]
  );

  const formatCellAmt = (amt: number) =>
    formatCompactVND(amt, hideBalance).replace(/\s+/g, '');

  const selectedDateLabel = useMemo(() => {
    const parts = selectedDate.split('-');
    if (parts.length !== 3) return selectedDate;
    return `Ngày ${parts[2]}/${parts[1]}/${parts[0]}`;
  }, [selectedDate]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h1 className="text-lg font-bold text-slate-800">Sổ ghi giao dịch</h1>
          <p className="text-xs text-slate-400">
            {viewMode === 'calendar'
              ? 'Chạm vào một ngày trên lịch để xem chi tiết'
              : 'Chạm vào một dòng để sửa hoặc xóa'}
          </p>
        </div>
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-all ${
              viewMode === 'list'
                ? 'bg-white text-emerald-600 font-semibold shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Danh sách
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-all ${
              viewMode === 'calendar'
                ? 'bg-white text-emerald-600 font-semibold shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Lịch
          </button>
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <div className="flex items-center justify-between p-2 rounded-2xl bg-white border border-slate-100 shadow-sm">
          <button
            type="button"
            onClick={() => onChangeMonth(addMonthsYM(selectedMonth, -1))}
            className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold flex items-center gap-1"
            aria-label="Tháng trước"
          >
            <ChevronLeft className="w-4 h-4" />
            Tháng trước
          </button>
          <span className="text-sm font-bold text-slate-800">
            {getPeriodLabel(selectedMonth, 'month')}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(addMonthsYM(selectedMonth, 1))}
            className="px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold flex items-center gap-1"
            aria-label="Tháng sau"
          >
            Tháng sau
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <PeriodBar
          selectedMonth={selectedMonth}
          periodMode={periodMode}
          onShift={onShiftPeriod}
          onModeChange={onPeriodModeChange}
        />
      )}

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

      {viewMode === 'calendar' ? (
        <div className="space-y-4">
          {/* Calendar Grid */}
          <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[336px]">
                <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/90 text-xs font-semibold text-center">
                  {WEEKDAYS.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`py-2 ${
                        idx === 5
                          ? 'text-sky-600'
                          : idx === 6
                            ? 'text-rose-500'
                            : 'text-slate-500'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 border-b border-slate-100">
                  {calendarCells.map((cell, idx) => {
                    if (!cell) {
                      return (
                        <div
                          key={`empty_${idx}`}
                          className="min-h-[64px] sm:min-h-[74px] bg-slate-50/40"
                        />
                      );
                    }
                    const info = calendarByDay.get(cell.dateISO);
                    const isToday = cell.dateISO === todayISO;
                    const isSelected = cell.dateISO === selectedDate;
                    return (
                      <button
                        key={cell.dateISO}
                        type="button"
                        onClick={() => setSelectedDate(cell.dateISO)}
                        className={`min-h-[64px] sm:min-h-[74px] p-1 sm:p-1.5 text-left flex flex-col justify-between transition-colors ${
                          isSelected
                            ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-500 z-10'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full gap-0.5">
                          <span
                            className={`text-xs font-bold tabular-nums leading-none ${
                              isToday
                                ? 'w-5 h-5 rounded-full bg-emerald-500 text-white inline-flex items-center justify-center'
                                : 'text-slate-700'
                            }`}
                          >
                            {cell.day}
                          </span>
                          {info?.hasInvest && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0"
                              title="Có giao dịch đầu tư"
                            />
                          )}
                        </div>
                        <div className="space-y-0.5 w-full overflow-hidden">
                          {info && info.inc > 0 && (
                            <div className="text-xs font-semibold text-emerald-600 tabular-nums truncate leading-tight">
                              +{formatCellAmt(info.inc)}
                            </div>
                          )}
                          {info && info.exp > 0 && (
                            <div className="text-xs font-semibold text-rose-500 tabular-nums truncate leading-tight">
                              -{formatCellAmt(info.exp)}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-3.5 py-2 bg-slate-50/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Thu
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Chi
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                Có đầu tư
              </span>
            </div>
          </div>

          {/* Selected Day Detail Panel */}
          <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-800">{selectedDateLabel}</h2>
                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                  Thu {formatPlainVND(selectedDaySummary.totalIn, hideBalance)} · Chi/Đầu tư{' '}
                  {formatPlainVND(selectedDaySummary.totalOut, hideBalance)} · Ròng{' '}
                  <strong
                    className={
                      selectedDaySummary.net >= 0 ? 'text-emerald-600' : 'text-rose-500'
                    }
                  >
                    {formatVND(selectedDaySummary.net, hideBalance)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onAddTxForDate(selectedDate)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 shadow-sm hover:brightness-105 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ghi ngày này
              </button>
            </div>
            <div className="divide-y divide-slate-100 px-3.5">
              {selectedDayItems.length ? (
                selectedDayItems.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    hideBalance={hideBalance}
                    onEdit={onEditTx}
                  />
                ))
              ) : (
                <p className="py-6 text-center text-xs text-slate-400">
                  Ngày này chưa có giao dịch nào.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Grouped List View */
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
      )}
    </div>
  );
}
