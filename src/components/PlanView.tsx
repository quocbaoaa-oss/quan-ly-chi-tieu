import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { ColorKey, FinanceData } from '../types/finance';
import { COLOR_KEYS, COLOR_STYLES, formatCompactVND, formatPlainVND } from '../utils/format';
import { computeBudgetSummary } from '../utils/calculations';
import { addMonthsYM, getPeriodLabel } from '../utils/period';

interface PlanViewProps {
  data: FinanceData;
  selectedMonth: string;
  hideBalance: boolean;
  onChangeMonth: (ym: string) => void;
  onEditBudgets: () => void;
  onAddGoal: (payload: { name: string; icon: string; target: number; color: ColorKey }) => void;
  onContributeGoal: (goalId: string, amount: number, fromWallet: string) => void;
  onDeleteGoal: (goalId: string) => void;
}

export function PlanView({
  data,
  selectedMonth,
  hideBalance,
  onChangeMonth,
  onEditBudgets,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
}: PlanViewProps) {
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalIcon, setGoalIcon] = useState('🎯');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalColor, setGoalColor] = useState<ColorKey>('emerald');

  const [contributingId, setContributingId] = useState<string | null>(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribWallet, setContribWallet] = useState(data.funds[0]?.name ?? 'Tài khoản Timo');

  const budgetSummary = computeBudgetSummary(
    data.categories.expense,
    data.transactions,
    selectedMonth
  );
  const budgets = budgetSummary.rows.map((r) => {
    const bar = r.pct > 90 ? 'bg-rose-400' : r.pct >= 75 ? 'bg-amber-400' : 'bg-emerald-500';
    const badge =
      r.pct > 90
        ? 'bg-rose-50 text-rose-600'
        : r.pct >= 75
          ? 'bg-amber-50 text-amber-700'
          : 'bg-emerald-50 text-emerald-700';
    const cs = COLOR_STYLES[r.color] ?? COLOR_STYLES.rose;
    return { ...r, dot: cs.dot, bar, badge };
  });
  const totalBudget = budgetSummary.totalBudget;
  const totalUsed = budgetSummary.totalBudgetedUsed;
  const unbudgetedUsed = budgetSummary.unbudgetedUsed;
  const totalMonthExpense = budgetSummary.totalMonthExpense;

  const handleCreateGoal = () => {
    const target = parseInt(goalTarget.replace(/\D/g, ''), 10) || 0;
    if (!goalName.trim() || !target) return;
    onAddGoal({ name: goalName, icon: goalIcon, target, color: goalColor });
    setGoalName('');
    setGoalTarget('');
    setShowAddGoal(false);
  };

  const handleContribute = (goalId: string) => {
    const amt = parseInt(contribAmount.replace(/\D/g, ''), 10) || 0;
    if (!amt) return;
    onContributeGoal(goalId, amt, contribWallet);
    setContributingId(null);
    setContribAmount('');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-0.5">
        <h1 className="text-lg font-bold text-slate-800">Kế hoạch &amp; Mục tiêu</h1>
        <button
          type="button"
          onClick={onEditBudgets}
          className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
        >
          Chỉnh hạn mức
        </button>
      </div>

      {/* Dynamic Monthly Budgets */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Ngân sách {getPeriodLabel(selectedMonth, 'month')}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Đã chi{' '}
              <strong className="text-slate-800">{formatCompactVND(totalUsed, hideBalance)}</strong>{' '}
              / {formatCompactVND(totalBudget, hideBalance)}
            </p>
            {unbudgetedUsed > 0 && (
              <p className="text-xs text-amber-700 mt-0.5 tabular-nums">
                Ngoài hạn mức: {formatCompactVND(unbudgetedUsed, hideBalance)} · Tổng chi tháng:{' '}
                <strong>{formatCompactVND(totalMonthExpense, hideBalance)}</strong>
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeMonth(addMonthsYM(selectedMonth, -1))}
              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
              aria-label="Tháng trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(addMonthsYM(selectedMonth, 1))}
              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
              aria-label="Tháng sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {budgets.length ? (
          <div className="space-y-3.5">
            {budgets.map((b) => (
              <div key={b.id} className="space-y-1.5">
                <div className="flex justify-between items-center text-xs gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-700 truncate">
                    <span className={`w-2 h-2 rounded-full ${b.dot} shrink-0`} />
                    {b.name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md tabular-nums font-medium shrink-0 ${b.badge}`}
                  >
                    {formatCompactVND(b.used, hideBalance)} /{' '}
                    {formatCompactVND(b.limit, hideBalance)} ({b.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${b.bar} transition-all`}
                    style={{ width: `${Math.min(b.pct, 100)}%` }}
                  />
                </div>
                <div className="flex justify-end text-xs tabular-nums">
                  {b.remaining >= 0 ? (
                    <span className="text-slate-400">
                      Còn {formatPlainVND(b.remaining, hideBalance)}
                    </span>
                  ) : (
                    <span className="text-rose-600 font-semibold">
                      Vượt {formatPlainVND(Math.abs(b.remaining), hideBalance)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Chưa có danh mục chi nào được đặt hạn mức. Bấm &ldquo;Chỉnh hạn mức&rdquo; để thiết lập.
          </p>
        )}
      </div>

      {/* Saving Goals */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Hũ mục tiêu chung
          </p>
          <button
            type="button"
            onClick={() => setShowAddGoal((v) => !v)}
            className="text-xs font-semibold text-emerald-600 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm mục tiêu
          </button>
        </div>

        {showAddGoal && (
          <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-sm space-y-2.5 text-xs">
            <div className="flex gap-2">
              <input
                type="text"
                value={goalIcon}
                onChange={(e) => setGoalIcon(e.target.value)}
                className="w-12 text-center py-2 rounded-xl bg-slate-50 border border-slate-200"
                maxLength={2}
                aria-label="Biểu tượng"
              />
              <input
                type="text"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="Tên mục tiêu (vd: Mua xe, Đóng học...)"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-emerald-400"
              />
            </div>
            <input
              type="number"
              min="0"
              step="500000"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Số tiền mục tiêu (VNĐ)..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 tabular-nums focus:outline-none focus:border-emerald-400"
            />
            <div className="flex items-center justify-between pt-0.5">
              <div className="flex items-center gap-2">
                {COLOR_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setGoalColor(k)}
                    className={`w-6 h-6 rounded-full ${COLOR_STYLES[k].dot} ${
                      goalColor === k ? 'ring-2 ring-offset-2 ring-slate-400' : 'opacity-60'
                    }`}
                    aria-label={k}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={handleCreateGoal}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-white font-semibold"
              >
                Tạo hũ
              </button>
            </div>
          </div>
        )}

        {data.goals.map((g) => {
          const cs = COLOR_STYLES[g.color] ?? COLOR_STYLES.emerald;
          const rawPct = g.target > 0 ? Math.round((g.current / g.target) * 100) : 0;
          const barPct = Math.min(100, Math.max(0, rawPct));
          const isOpen = contributingId === g.id;
          return (
            <div
              key={g.id}
              className={`p-4 rounded-2xl ${cs.bgSoft} border ${cs.border} space-y-2.5`}
            >
              <div className="flex justify-between items-center gap-2">
                <span className="text-sm font-bold text-slate-800 truncate">
                  {g.icon} {g.name}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-semibold tabular-nums ${cs.text}`}>
                    {formatCompactVND(g.current, hideBalance)} /{' '}
                    {formatCompactVND(g.target, hideBalance)} ({rawPct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteGoal(g.id)}
                    className="p-1 text-slate-400 hover:text-rose-500"
                    title="Xóa mục tiêu"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="h-2 rounded-full bg-white overflow-hidden">
                <div className={`h-full rounded-full ${cs.bar} transition-all`} style={{ width: `${barPct}%` }} />
              </div>

              {isOpen ? (
                <div className="pt-1 flex flex-wrap gap-2 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    value={contribAmount}
                    onChange={(e) => setContribAmount(e.target.value)}
                    placeholder="Số tiền nạp..."
                    className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 tabular-nums"
                  />
                  <select
                    value={contribWallet}
                    onChange={(e) => setContribWallet(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-white border border-slate-200"
                  >
                    {data.funds.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleContribute(g.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white font-semibold"
                  >
                    Nạp
                  </button>
                  <button
                    type="button"
                    onClick={() => setContributingId(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-white text-slate-500"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span className="text-slate-500 tabular-nums">
                    Còn thiếu: {formatPlainVND(Math.max(0, g.target - g.current), hideBalance)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setContributingId(g.id);
                      setContribWallet(data.funds[0]?.name ?? 'Tài khoản Timo');
                    }}
                    className={`font-semibold ${cs.text} hover:underline`}
                  >
                    + Nạp thêm
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
