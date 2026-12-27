import { useEffect, useRef, useState } from 'react';
import { Bot, Eye, EyeOff, RefreshCw, X } from 'lucide-react';
import {
  CategoryGroup,
  FinanceData,
  MemberRole,
  PeriodMode,
  Transaction,
} from '../types/finance';
import {
  COLOR_STYLES,
  formatCompactVND,
  formatPlainVND,
  formatVND,
} from '../utils/format';
import {
  calcPctDelta,
  getPrevPeriodRef,
  getPrevShortLabel,
  isDateInPeriod,
} from '../utils/period';
import {
  computePeriodSummary,
  filterTransactionsByAccount,
} from '../utils/calculations';
import { PeriodBar } from './PeriodBar';
import { TransactionRow } from './TransactionRow';

interface OverviewViewProps {
  data: FinanceData;
  selectedAccountId: string;
  periodMode: PeriodMode;
  selectedMonth: string;
  hideBalance: boolean;
  botStatus?: 'disconnected' | 'syncing' | 'connected' | 'error';
  onQuickSyncBot?: () => void;
  onSelectAccount: (accountId: string) => void;
  onOpenAccountDetail: (accountId: string) => void;
  onShiftPeriod: (delta: number) => void;
  onPeriodModeChange: (mode: PeriodMode) => void;
  onToggleHideBalance: () => void;
  onSwitchUser: (role: MemberRole) => void;
  onEditTx: (tx: Transaction) => void;
  onGoHistory: () => void;
}

export function OverviewView({
  data,
  selectedAccountId,
  periodMode,
  selectedMonth,
  hideBalance,
  botStatus = 'disconnected',
  onQuickSyncBot,
  onSelectAccount,
  onOpenAccountDetail,
  onShiftPeriod,
  onPeriodModeChange,
  onToggleHideBalance,
  onSwitchUser,
  onEditTx,
  onGoHistory,
}: OverviewViewProps) {
  const [metric, setMetric] = useState<CategoryGroup>('expense');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; ts: number }>({ id: '', ts: 0 });

  const handleAccountTap = (accountId: string) => {
    const now = Date.now();
    if (lastTapRef.current.id === accountId && now - lastTapRef.current.ts <= 350) {
      lastTapRef.current = { id: '', ts: 0 };
      onSelectAccount(accountId);
      onOpenAccountDetail(accountId);
      return;
    }
    lastTapRef.current = { id: accountId, ts: now };
    onSelectAccount(selectedAccountId === accountId ? 'all' : accountId);
  };

  useEffect(() => {
    setSelectedCategory(null);
  }, [selectedAccountId, selectedMonth, periodMode]);

  const selectedFund =
    selectedAccountId === 'all'
      ? null
      : data.funds.find((f) => f.id === selectedAccountId) ?? null;
  const visibleFunds = selectedFund ? [selectedFund] : data.funds;
  const totalFundBalance = visibleFunds.reduce((sum, f) => sum + f.balance, 0);

  const scopedAll = filterTransactionsByAccount(
    data.transactions,
    data.funds,
    selectedAccountId
  );

  const periodTx = scopedAll
    .filter((t) => isDateInPeriod(t.date, selectedMonth, periodMode))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  const prevRef = getPrevPeriodRef(selectedMonth, periodMode);
  const prevTx = scopedAll.filter((t) => isDateInPeriod(t.date, prevRef, periodMode));
  const prevLabel = getPrevShortLabel(selectedMonth, periodMode);

  const {
    incomeTx,
    expenseTx,
    investTx,
    totalIncome,
    totalExpense,
    totalInvestIn,
    totalInvestOut,
    netInvest,
    netCashflow,
  } = computePeriodSummary(periodTx);

  const {
    totalIncome: prevIncome,
    totalExpense: prevExpense,
    netInvest: prevNetInvest,
  } = computePeriodSummary(prevTx);

  const incDelta = calcPctDelta(totalIncome, prevIncome);
  const expDelta = calcPctDelta(totalExpense, prevExpense);
  const invDelta = calcPctDelta(netInvest, prevNetInvest);

  const getColorStyle = (group: CategoryGroup, catName: string) => {
    const found = data.categories[group].find((c) => c.name === catName);
    const fallback = group === 'income' ? 'emerald' : group === 'invest' ? 'sky' : 'rose';
    return COLOR_STYLES[found?.color ?? fallback];
  };

  const groupSimple = (list: Transaction[]) => {
    const map = new Map<string, number>();
    list.forEach((t) => {
      const key = t.category || 'Khác';
      map.set(key, (map.get(key) ?? 0) + Math.abs(t.amount));
    });
    return [...map.entries()]
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  };

  const investMap = new Map<string, { name: string; inTotal: number; outTotal: number; net: number }>();
  investTx.forEach((t) => {
    const key = t.category || 'Khác';
    const cur = investMap.get(key) ?? { name: key, inTotal: 0, outTotal: 0, net: 0 };
    const amt = Math.abs(t.amount);
    if (t.investDirection === 'out') {
      cur.outTotal += amt;
      cur.net -= amt;
    } else {
      cur.inTotal += amt;
      cur.net += amt;
    }
    investMap.set(key, cur);
  });
  const investGroups = [...investMap.values()].sort(
    (a, b) => b.inTotal + b.outTotal - (a.inTotal + a.outTotal)
  );
  const maxInvestFlow = Math.max(...investGroups.map((g) => Math.max(g.inTotal, g.outTotal)), 1);

  const incomeGroups = groupSimple(incomeTx);
  const expenseGroups = groupSimple(expenseTx);

  const activeList =
    metric === 'income' ? incomeTx : metric === 'invest' ? investTx : expenseTx;
  const shownList = selectedCategory
    ? activeList.filter((t) => (t.category || 'Khác') === selectedCategory)
    : activeList;
  const shownTotal = shownList.reduce((s, t) => s + t.amount, 0);

  const metricMeta =
    metric === 'income'
      ? {
          title: 'Toàn bộ khoản thu trong kỳ',
          badge: 'bg-emerald-50 text-emerald-700',
          totalText: 'text-emerald-600',
          activeCat: 'border-emerald-300 bg-emerald-50/70',
        }
      : metric === 'invest'
        ? {
            title: 'Toàn bộ giao dịch đầu tư trong kỳ',
            badge: 'bg-sky-50 text-sky-700',
            totalText: shownTotal < 0 ? 'text-sky-600' : 'text-teal-600',
            activeCat: 'border-sky-300 bg-sky-50/70',
          }
        : {
            title: 'Toàn bộ khoản chi trong kỳ',
            badge: 'bg-rose-50 text-rose-600',
            totalText: 'text-rose-500',
            activeCat: 'border-rose-300 bg-rose-50/70',
          };

  const toggleCategory = (name: string) => {
    setSelectedCategory((prev) => (prev === name ? null : name));
  };

  const renderDeltaPill = (
    d: { pct: number; label: string } | null,
    goodWhenDown = false
  ) => {
    if (!d) return <span className="text-xs text-slate-400">Chưa có {prevLabel}</span>;
    const isGood = goodWhenDown ? d.pct <= 0 : d.pct >= 0;
    return (
      <span
        className={`inline-block px-1.5 py-0.5 rounded-md text-xs font-semibold tabular-nums whitespace-nowrap ${
          isGood ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'
        }`}
      >
        {d.label} {prevLabel}
      </span>
    );
  };

  const getOwnerLabel = (owner: 'shared' | 'husband' | 'wife') =>
    owner === 'shared' ? 'Ví chung' : owner === 'wife' ? 'Tài khoản Vợ' : 'Tài khoản Chồng';

  const getOwnerDot = (owner: 'shared' | 'husband' | 'wife') =>
    owner === 'shared' ? 'bg-emerald-500' : owner === 'wife' ? 'bg-rose-400' : 'bg-sky-500';

  const scopeTitle = selectedFund
    ? `${selectedFund.name} · ${getOwnerLabel(selectedFund.owner)}`
    : 'Tất cả tài khoản Gia đình';

  const initials = data.familyName
    .split(/\s+/)
    .filter((w) => w && w !== '&')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center text-sm font-bold shadow-sm shrink-0">
            {initials || 'GĐ'}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-400">Tài chính gia đình</p>
            <h1 className="text-base font-bold text-slate-800 truncate">{data.familyName}</h1>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onQuickSyncBot && (
            <button
              type="button"
              onClick={onQuickSyncBot}
              className={`px-2 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1 transition-colors ${
                botStatus === 'connected'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : botStatus === 'syncing'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : botStatus === 'error'
                      ? 'bg-rose-50 text-rose-600 border-rose-200'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
              title="Chạm để đồng bộ nhanh từ Bot Ví Đôi"
            >
              {botStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bot className="w-3.5 h-3.5" />
              )}
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  botStatus === 'connected'
                    ? 'bg-emerald-500'
                    : botStatus === 'syncing'
                      ? 'bg-amber-500'
                      : botStatus === 'error'
                        ? 'bg-rose-500'
                        : 'bg-slate-400'
                }`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => onSwitchUser(data.currentUser === 'Chồng' ? 'Vợ' : 'Chồng')}
            className={`px-2.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              data.currentUser === 'Vợ'
                ? 'bg-rose-50 text-rose-600 border-rose-200'
                : 'bg-sky-50 text-sky-600 border-sky-200'
            }`}
            title="Chuyển góc nhìn người dùng"
          >
            {data.currentUser}
          </button>
          <button
            type="button"
            onClick={onToggleHideBalance}
            className="p-2 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-emerald-600 shadow-sm transition-colors"
            title="Ẩn/hiện số dư"
            aria-label="Ẩn/hiện số dư"
          >
            {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Period Bar */}
      <PeriodBar
        selectedMonth={selectedMonth}
        periodMode={periodMode}
        onShift={onShiftPeriod}
        onModeChange={onPeriodModeChange}
      />

      {/* Account Filter List (replaces Cả nhà / Ví chung / Của tôi) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 text-xs">
        <button
          type="button"
          onClick={() => onSelectAccount('all')}
          className={`px-3 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 border ${
            !selectedFund
              ? 'bg-emerald-500 text-white border-emerald-500 font-semibold shadow-sm'
              : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
          }`}
        >
          Tất cả ({data.funds.length})
        </button>
        {data.funds.map((f) => {
          const active = selectedFund?.id === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => handleAccountTap(f.id)}
              title="Chạm 1 lần để lọc · Nháy đúp để xem toàn bộ thu chi"
              className={`px-3 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5 border touch-manipulation ${
                active
                  ? 'bg-white text-slate-900 border-emerald-500 ring-1 ring-emerald-500/40 font-semibold shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${getOwnerDot(f.owner)}`} />
              <span>{f.name}</span>
              {f.owner === 'shared' && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                  Chung
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. Hero Card: Tổng hợp tồn quỹ */}
      <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-500 text-white shadow-lg shadow-emerald-500/20 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-emerald-50/90 font-medium uppercase tracking-wider">
              Tổng hợp tồn quỹ
            </p>
            <p className="text-xs text-emerald-50/85 mt-0.5 truncate">{scopeTitle}</p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-medium shrink-0">
            {totalFundBalance >= 0 ? 'An toàn' : 'Âm quỹ'}
          </span>
        </div>
        <p className="text-3xl font-bold tracking-tight tabular-nums">
          {formatPlainVND(totalFundBalance, hideBalance)}
        </p>
        <div className="flex items-center justify-between gap-2 text-xs text-emerald-50/95 bg-white/10 rounded-xl px-3 py-1.5">
          <span>Dòng tiền ròng kỳ này (Thu − Chi − Đầu tư ròng)</span>
          <span className="font-bold tabular-nums shrink-0">
            {formatVND(netCashflow, hideBalance)}
          </span>
        </div>
        <div className="pt-3 border-t border-white/20 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {data.funds.map((f) => {
            const active = selectedFund?.id === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => handleAccountTap(f.id)}
                title="Chạm 1 lần để lọc · Nháy đúp để xem toàn bộ thu chi"
                className={`px-3 py-2 rounded-xl text-left backdrop-blur-sm transition-all touch-manipulation ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm ring-2 ring-white/80'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                <div
                  className={`flex items-center gap-1 text-xs truncate ${
                    active ? 'text-slate-600 font-medium' : 'text-emerald-50/90'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getOwnerDot(f.owner)}`} />
                  <span className="truncate">{f.name}</span>
                </div>
                <div className="text-xs font-bold tabular-nums mt-0.5">
                  {formatPlainVND(f.balance, hideBalance)}
                </div>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-emerald-50/80">
          Chạm 1 lần để lọc · <strong>Nháy đúp vào tài khoản</strong> để xem toàn bộ thu chi chi tiết.
        </p>
      </div>

      {/* 2. Compact 3-tile summary (Thu | Chi | Đầu tư) */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setMetric('income');
            setSelectedCategory(null);
          }}
          title={formatPlainVND(totalIncome, hideBalance)}
          className={`p-3 rounded-2xl text-left border transition-all shadow-sm ${
            metric === 'income'
              ? 'bg-emerald-50/80 border-emerald-400'
              : 'bg-white border-slate-100 hover:border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="font-medium">Thu</span>
            </span>
            <span className="text-slate-400 tabular-nums shrink-0">{incomeTx.length}</span>
          </div>
          <div className="text-base font-bold text-emerald-600 tabular-nums mt-1 truncate">
            {formatCompactVND(totalIncome, hideBalance)}
          </div>
          <div className="mt-1">{renderDeltaPill(incDelta, false)}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMetric('expense');
            setSelectedCategory(null);
          }}
          title={formatPlainVND(totalExpense, hideBalance)}
          className={`p-3 rounded-2xl text-left border transition-all shadow-sm ${
            metric === 'expense'
              ? 'bg-rose-50/80 border-rose-400'
              : 'bg-white border-slate-100 hover:border-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
              <span className="font-medium">Chi</span>
            </span>
            <span className="text-slate-400 tabular-nums shrink-0">{expenseTx.length}</span>
          </div>
          <div className="text-base font-bold text-rose-500 tabular-nums mt-1 truncate">
            {formatCompactVND(totalExpense, hideBalance)}
          </div>
          <div className="mt-1">{renderDeltaPill(expDelta, true)}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMetric('invest');
            setSelectedCategory(null);
          }}
          title={formatPlainVND(netInvest, hideBalance)}
          className={`p-3 rounded-2xl text-left border transition-all shadow-sm ${
            metric === 'invest'
              ? 'bg-sky-50/80 border-sky-400'
              : 'bg-white border-slate-100 hover:border-sky-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
              <span className="font-medium">Đầu tư</span>
            </span>
            <span className="text-slate-400 tabular-nums shrink-0">{investTx.length}</span>
          </div>
          <div className="text-base font-bold text-sky-600 tabular-nums mt-1 truncate">
            {formatCompactVND(netInvest, hideBalance)}
          </div>
          <div className="mt-1">{renderDeltaPill(invDelta, false)}</div>
        </button>
      </div>

      {/* 3. Active Breakdown Card */}
      {metric === 'income' && (
        <div className="p-4 rounded-2xl bg-white border border-emerald-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tổng hợp thu theo khoản mục
              </span>
            </div>
            <span className="text-sm font-bold tabular-nums text-emerald-600">
              {formatVND(totalIncome, hideBalance)}
            </span>
          </div>
          {incomeGroups.length ? (
            <div className="space-y-1.5">
              {incomeGroups.map((g) => {
                const pct = totalIncome > 0 ? Math.round((g.total / totalIncome) * 100) : 0;
                const cs = getColorStyle('income', g.name);
                const active = selectedCategory === g.name;
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleCategory(g.name)}
                    className={`w-full text-left p-2 rounded-xl border space-y-1 transition-all ${
                      active
                        ? metricMeta.activeCat
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                        <span className={`w-2 h-2 rounded-full ${cs.dot} shrink-0`} />
                        {g.name}
                      </span>
                      <span className="tabular-nums text-slate-500 shrink-0">
                        {formatPlainVND(g.total, hideBalance)} ·{' '}
                        <strong className="text-emerald-600">{pct}%</strong>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div className={`h-full rounded-full ${cs.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
              <p className="text-xs text-slate-400 pt-1">
                Chạm vào một danh mục để lọc nhanh danh sách bên dưới.
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Chưa có khoản thu trong kỳ này.</p>
          )}
        </div>
      )}

      {metric === 'expense' && (
        <div className="p-4 rounded-2xl bg-white border border-rose-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tổng hợp chi theo khoản mục
              </span>
            </div>
            <span className="text-sm font-bold tabular-nums text-rose-500">
              {formatVND(-totalExpense, hideBalance)}
            </span>
          </div>
          {expenseGroups.length ? (
            <div className="space-y-1.5">
              {expenseGroups.map((g) => {
                const pct = totalExpense > 0 ? Math.round((g.total / totalExpense) * 100) : 0;
                const cs = getColorStyle('expense', g.name);
                const active = selectedCategory === g.name;
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleCategory(g.name)}
                    className={`w-full text-left p-2 rounded-xl border space-y-1 transition-all ${
                      active
                        ? metricMeta.activeCat
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                        <span className={`w-2 h-2 rounded-full ${cs.dot} shrink-0`} />
                        {g.name}
                      </span>
                      <span className="tabular-nums text-slate-500 shrink-0">
                        {formatPlainVND(g.total, hideBalance)} ·{' '}
                        <strong className="text-rose-500">{pct}%</strong>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div className={`h-full rounded-full ${cs.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                );
              })}
              <p className="text-xs text-slate-400 pt-1">
                Chạm vào một danh mục để lọc nhanh danh sách bên dưới.
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Chưa có khoản chi trong kỳ này.</p>
          )}
        </div>
      )}

      {metric === 'invest' && (
        <div className="p-4 rounded-2xl bg-white border border-sky-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Đầu tư 2 chiều
              </span>
            </div>
            <span
              className={`text-sm font-bold tabular-nums ${
                netInvest >= 0 ? 'text-sky-600' : 'text-teal-600'
              }`}
            >
              {netInvest >= 0 ? '' : 'Rút ròng '}
              {formatPlainVND(Math.abs(netInvest), hideBalance)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="px-2.5 py-1.5 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-between gap-1">
              <span>Mua vào</span>
              <span className="font-bold tabular-nums">
                {formatPlainVND(totalInvestIn, hideBalance)}
              </span>
            </div>
            <div className="px-2.5 py-1.5 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-between gap-1">
              <span>Rút / Lời</span>
              <span className="font-bold tabular-nums">
                {formatPlainVND(totalInvestOut, hideBalance)}
              </span>
            </div>
          </div>
          {investGroups.length ? (
            <div className="space-y-1.5 pt-1">
              {investGroups.map((g) => {
                const inPct = Math.round((g.inTotal / maxInvestFlow) * 100);
                const outPct = Math.round((g.outTotal / maxInvestFlow) * 100);
                const cs = getColorStyle('invest', g.name);
                const active = selectedCategory === g.name;
                return (
                  <button
                    key={g.name}
                    type="button"
                    onClick={() => toggleCategory(g.name)}
                    className={`w-full text-left p-2 rounded-xl border space-y-1 transition-all ${
                      active
                        ? metricMeta.activeCat
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                        <span className={`w-2 h-2 rounded-full ${cs.dot} shrink-0`} />
                        {g.name}
                      </span>
                      <span className="tabular-nums text-slate-500 shrink-0">
                        {g.net < 0 ? 'Rút ròng ' : 'Ròng '}
                        <strong className={g.net < 0 ? 'text-teal-600' : 'text-sky-600'}>
                          {formatPlainVND(Math.abs(g.net), hideBalance)}
                        </strong>
                      </span>
                    </div>
                    <div className="space-y-1">
                      {g.inTotal > 0 && (
                        <div className="h-1.5 w-full rounded-full bg-sky-50 overflow-hidden">
                          <div className={`h-full rounded-full ${cs.bar}`} style={{ width: `${inPct}%` }} />
                        </div>
                      )}
                      {g.outTotal > 0 && (
                        <div className="h-1.5 w-full rounded-full bg-teal-50 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-400"
                            style={{ width: `${outPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between text-xs text-slate-400 tabular-nums">
                      <span>Mua: {formatPlainVND(g.inTotal, hideBalance)}</span>
                      <span>Rút/Lời: {formatPlainVND(g.outTotal, hideBalance)}</span>
                    </div>
                  </button>
                );
              })}
              <p className="text-xs text-slate-400 pt-1">
                Chạm vào một danh mục để lọc nhanh danh sách bên dưới.
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Chưa có khoản đầu tư trong kỳ này.</p>
          )}
        </div>
      )}

      {/* 4. Full Drill-down List for Active Metric (Thu / Chi / Đầu tư) */}
      <div className="rounded-2xl bg-white border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 truncate">
              {selectedCategory ?? metricMeta.title}
            </h2>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 tabular-nums ${metricMeta.badge}`}
            >
              {shownList.length} khoản
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {selectedCategory && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 text-xs font-semibold flex items-center gap-1"
              >
                Tất cả
                <X className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={onGoHistory}
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
            >
              Xem Sổ ghi
            </button>
          </div>
        </div>
        <div className="divide-y divide-slate-100 px-3.5">
          {shownList.length ? (
            shownList.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} hideBalance={hideBalance} onEdit={onEditTx} />
            ))
          ) : (
            <p className="py-6 text-center text-xs text-slate-400">
              Chưa có giao dịch thuộc nhóm này trong kỳ.
            </p>
          )}
        </div>
        <div className="px-4 py-2.5 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-500">Tổng cộng danh sách đang hiện</span>
          <span className={`font-bold tabular-nums ${metricMeta.totalText}`}>
            {formatVND(shownTotal, hideBalance)}
          </span>
        </div>
      </div>
    </div>
  );
}
