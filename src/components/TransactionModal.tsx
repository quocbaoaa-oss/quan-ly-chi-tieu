import { useEffect, useState } from 'react';
import { Delete, Trash2, X } from 'lucide-react';
import {
  CategoryGroup,
  CategoryItem,
  FundItem,
  InvestDirection,
  MemberRole,
  Transaction,
  TransactionPayload,
  TxType,
} from '../types/finance';
import { getTodayISO } from '../utils/period';

interface TransactionModalProps {
  open: boolean;
  editingTx: Transaction | null;
  defaultDate?: string | null;
  currentUser: MemberRole;
  funds: FundItem[];
  categories: Record<CategoryGroup, CategoryItem[]>;
  onClose: () => void;
  onSave: (payload: TransactionPayload, editingId?: string | null) => void;
  onDelete: (id: string) => void;
  onOpenCategories: (group: CategoryGroup) => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'] as const;

export function TransactionModal({
  open,
  editingTx,
  defaultDate,
  currentUser,
  funds,
  categories,
  onClose,
  onSave,
  onDelete,
  onOpenCategories,
}: TransactionModalProps) {
  const [type, setType] = useState<TxType>('expense');
  const [investDirection, setInvestDirection] = useState<InvestDirection>('in');
  const [amountStr, setAmountStr] = useState('0');
  const [category, setCategory] = useState('');
  const sharedFundName = funds.find((f) => f.owner === 'shared')?.name ?? funds[0]?.name ?? 'Tài khoản Timo';
  const [wallet, setWallet] = useState(sharedFundName);
  const [toWallet, setToWallet] = useState(funds.find((f) => f.name !== sharedFundName)?.name ?? 'MB Chồng (*9999)');
  const [who, setWho] = useState<MemberRole>(currentUser);
  const [date, setDate] = useState(getTodayISO());
  const [reimburse, setReimburse] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTx) {
      setType(editingTx.type);
      setInvestDirection(editingTx.investDirection ?? 'in');
      setAmountStr(String(Math.abs(Math.round(editingTx.amount))));
      setCategory(editingTx.category);
      setWallet(editingTx.wallet);
      setToWallet(
        editingTx.toWallet ??
          funds.find((f) => f.name !== editingTx.wallet)?.name ??
          funds[0]?.name ??
          ''
      );
      setWho(editingTx.who);
      setDate(editingTx.date || getTodayISO());
      setReimburse(editingTx.reimburse);
      setNote(editingTx.title);
    } else {
      const activeExp = categories.expense.filter((c) => c.active);
      setType('expense');
      setInvestDirection('in');
      setAmountStr('0');
      setCategory(activeExp[0]?.name ?? 'Khác');
      setWallet(funds[0]?.name ?? 'Tài khoản Timo');
      setToWallet(funds.find((f) => f.name !== funds[0]?.name)?.name ?? 'MB Chồng (*9999)');
      setWho(currentUser);
      setDate(defaultDate || getTodayISO());
      setReimburse(false);
      setNote('');
    }
  }, [open, editingTx, defaultDate, currentUser, funds, categories]);

  if (!open) return null;

  const activeCats = type !== 'transfer' ? categories[type].filter((c) => c.active) : [];
  const fundNames = funds.map((f) => f.name);
  const sameWallet = type === 'transfer' && wallet === toWallet;
  const amountNum = parseInt(amountStr || '0', 10);
  const canSave = amountNum > 0 && !sameWallet;

  const handleTypeChange = (next: TxType) => {
    setType(next);
    if (next === 'transfer') {
      setCategory('Chuyển quỹ');
      setReimburse(false);
      if (wallet === toWallet) {
        const other = funds.find((f) => f.name !== wallet);
        if (other) setToWallet(other.name);
      }
    } else {
      const nextActive = categories[next].filter((c) => c.active);
      setCategory(nextActive[0]?.name ?? 'Khác');
    }
  };

  const pressKey = (k: string) => {
    setAmountStr((prev) => {
      let next = prev;
      if (k === 'back') next = prev.length > 1 ? prev.slice(0, -1) : '0';
      else if (k === '000') next = prev === '0' ? '0' : prev + '000';
      else next = prev === '0' ? k : prev + k;
      return next.length <= 12 ? next : prev;
    });
  };

  const isSharedWallet = funds.find((f) => f.name === wallet)?.owner === 'shared';
  const handleSubmit = () => {
    if (!canSave) return;
    onSave(
      {
        type,
        investDirection: type === 'invest' ? investDirection : undefined,
        title: note,
        category: type === 'transfer' ? 'Chuyển quỹ' : category,
        amount: amountNum,
        who,
        wallet,
        toWallet: type === 'transfer' ? toWallet : undefined,
        date,
        reimburse: type === 'expense' && !isSharedWallet && reimburse,
      },
      editingTx?.id ?? null
    );
    onClose();
  };

  const accentBtn =
    type === 'income'
      ? 'from-emerald-500 to-teal-500 shadow-emerald-500/25'
      : type === 'invest'
        ? investDirection === 'out'
          ? 'from-teal-500 to-emerald-500 shadow-teal-500/25'
          : 'from-sky-500 to-indigo-500 shadow-sky-500/25'
        : type === 'transfer'
          ? 'from-indigo-500 to-violet-500 shadow-indigo-500/25'
          : 'from-rose-500 to-orange-400 shadow-rose-500/25';

  const amountColor =
    type === 'income'
      ? 'text-emerald-600'
      : type === 'invest'
        ? investDirection === 'out'
          ? 'text-teal-600'
          : 'text-sky-600'
        : type === 'transfer'
          ? 'text-indigo-600'
          : 'text-rose-500';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-md max-h-[92dvh] overflow-y-auto bg-slate-50 rounded-t-3xl md:rounded-3xl shadow-2xl p-4 sm:p-5 space-y-3.5 safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800">
            {editingTx ? 'Sửa giao dịch' : 'Ghi giao dịch mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Type Tabs */}
        <div className="grid grid-cols-4 p-1 rounded-2xl bg-slate-200/70 text-xs gap-0.5">
          {(
            [
              ['expense', 'Chi', 'text-rose-500'],
              ['income', 'Thu', 'text-emerald-600'],
              ['invest', 'Đầu tư', 'text-sky-600'],
              ['transfer', 'Chuyển quỹ', 'text-indigo-600'],
            ] as [TxType, string, string][]
          ).map(([k, label, activeText]) => (
            <button
              key={k}
              type="button"
              onClick={() => handleTypeChange(k)}
              className={`py-1.5 rounded-xl transition-all ${
                type === k ? `bg-white ${activeText} font-semibold shadow-sm` : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Invest 2-way toggle */}
        {type === 'invest' && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setInvestDirection('in')}
              className={`py-2 rounded-xl border transition-all ${
                investDirection === 'in'
                  ? 'bg-sky-50 border-sky-400 text-sky-700 font-semibold'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              ↓ Góp vốn / Mua vào
            </button>
            <button
              type="button"
              onClick={() => setInvestDirection('out')}
              className={`py-2 rounded-xl border transition-all ${
                investDirection === 'out'
                  ? 'bg-teal-50 border-teal-400 text-teal-700 font-semibold'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              ↑ Rút vốn / Chốt lời
            </button>
          </div>
        )}

        {/* Amount Display */}
        <div className="p-3.5 rounded-2xl bg-white border border-slate-100 shadow-sm text-center">
          <p className="text-xs text-slate-400">
            Số tiền{type === 'transfer' ? ' chuyển nội bộ (không tính Thu/Chi)' : ''}
          </p>
          <p className={`text-3xl font-bold tracking-tight tabular-nums mt-1 ${amountColor}`}>
            {amountNum.toLocaleString('vi-VN')} ₫
          </p>
        </div>

        {/* Member & Date */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="grid grid-cols-2 p-0.5 rounded-xl bg-white border border-slate-200">
            <button
              type="button"
              onClick={() => setWho('Chồng')}
              className={`py-1.5 rounded-lg transition-all ${
                who === 'Chồng' ? 'bg-sky-100 text-sky-700 font-semibold' : 'text-slate-500'
              }`}
            >
              Chồng
            </button>
            <button
              type="button"
              onClick={() => setWho('Vợ')}
              className={`py-1.5 rounded-lg transition-all ${
                who === 'Vợ' ? 'bg-rose-100 text-rose-700 font-semibold' : 'text-slate-500'
              }`}
            >
              Vợ
            </button>
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-medium focus:outline-none focus:border-emerald-400 tabular-nums"
          />
        </div>

        {type === 'transfer' ? (
          <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-2.5 text-xs">
            <div className="space-y-1">
              <label className="text-indigo-700 font-medium">Từ ví</label>
              <select
                value={wallet}
                onChange={(e) => setWallet(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-slate-800 font-medium focus:outline-none focus:border-indigo-400"
              >
                {fundNames.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-indigo-700 font-medium">Đến ví</label>
              <select
                value={toWallet}
                onChange={(e) => setToWallet(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-slate-800 font-medium focus:outline-none focus:border-indigo-400"
              >
                {fundNames.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            {sameWallet && (
              <p className="text-rose-500 font-medium">Vui lòng chọn ví đích khác ví nguồn.</p>
            )}
          </div>
        ) : (
          <>
            {/* Categories */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <label className="text-xs font-medium text-slate-500">Danh mục</label>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCategories(type);
                  }}
                  className="text-xs font-semibold text-emerald-600"
                >
                  Sửa danh mục
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {activeCats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.name)}
                    className={`py-2 px-2 rounded-xl border truncate transition-all ${
                      category === c.name
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-700 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-200'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Wallet & Reimburse */}
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {fundNames.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWallet(w)}
                    className={`py-2 px-2 rounded-xl border truncate transition-all ${
                      wallet === w
                        ? 'bg-teal-50 border-teal-400 text-teal-700 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-teal-200'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              {type === 'expense' && !isSharedWallet && (
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 cursor-pointer">
                  <span className="font-medium">Đánh dấu &ldquo;Chi hộ ví chung ({sharedFundName})&rdquo;</span>
                  <input
                    type="checkbox"
                    checked={reimburse}
                    onChange={(e) => setReimburse(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                </label>
              )}
            </div>
          </>
        )}

        {/* Note */}
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú ngắn (không bắt buộc)..."
          className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-white border border-slate-200 text-slate-800 focus:outline-none focus:border-emerald-400"
        />

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-1.5 text-sm font-semibold tabular-nums">
          {KEYPAD.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => pressKey(k)}
              className="py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-95 transition-transform shadow-sm flex items-center justify-center"
            >
              {k === 'back' ? <Delete className="w-4 h-4" /> : k}
            </button>
          ))}
        </div>

        {/* Actions */}
        {editingTx ? (
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onDelete(editingTx.id);
                onClose();
              }}
              className="py-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.99] transition-transform"
            >
              <Trash2 className="w-4 h-4" />
              Xóa
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={handleSubmit}
              className={`col-span-2 py-3 rounded-2xl bg-gradient-to-r ${accentBtn} text-white text-sm font-semibold shadow-lg active:scale-[0.99] transition-transform disabled:opacity-50`}
            >
              Cập nhật
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canSave}
            onClick={handleSubmit}
            className={`w-full py-3 rounded-2xl bg-gradient-to-r ${accentBtn} text-white text-sm font-semibold shadow-lg active:scale-[0.99] transition-transform disabled:opacity-50`}
          >
            Lưu giao dịch
          </button>
        )}
      </div>
    </div>
  );
}
