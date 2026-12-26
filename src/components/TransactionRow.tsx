import { Transaction } from '../types/finance';
import { formatPlainVND, formatVND } from '../utils/format';
import { formatDateShort } from '../utils/period';

interface TransactionRowProps {
  tx: Transaction;
  hideBalance: boolean;
  onEdit: (tx: Transaction) => void;
}

export function TransactionRow({ tx, hideBalance, onEdit }: TransactionRowProps) {
  const isTransfer = tx.type === 'transfer';
  const isInvest = tx.type === 'invest';

  const amountClass =
    tx.type === 'income'
      ? 'text-emerald-600'
      : tx.type === 'transfer'
        ? 'text-indigo-600'
        : tx.type === 'invest'
          ? tx.investDirection === 'out'
            ? 'text-teal-600'
            : 'text-sky-600'
          : 'text-slate-800';

  const amountText = isTransfer
    ? formatPlainVND(Math.abs(tx.amount), hideBalance)
    : formatVND(tx.amount, hideBalance);

  return (
    <button
      type="button"
      onClick={() => onEdit(tx)}
      className="w-full py-3 -mx-2 px-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
      title="Chạm để sửa hoặc xóa"
    >
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-800 truncate">{tx.title}</div>
        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-slate-500">
          <span
            className={`px-1.5 py-0.5 rounded-md font-medium ${
              tx.who === 'Vợ' ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'
            }`}
          >
            {tx.who}
          </span>
          {isTransfer && (
            <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-medium">
              Chuyển quỹ
            </span>
          )}
          {isInvest && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-medium ${
                tx.investDirection === 'out'
                  ? 'bg-teal-50 text-teal-700'
                  : 'bg-sky-50 text-sky-700'
              }`}
            >
              {tx.investDirection === 'out' ? 'Rút / Chốt lời' : 'Mua vào'}
            </span>
          )}
          <span className="truncate">
            {isTransfer ? `${tx.wallet} → ${tx.toWallet ?? ''}` : tx.wallet}
          </span>
          {tx.reimburse && (
            <span
              className={`px-1.5 py-0.5 rounded-md font-medium ${
                tx.reimbursed
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {tx.reimbursed ? 'Đã hoàn' : 'Chi hộ'}
            </span>
          )}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className={`text-sm font-bold tabular-nums ${amountClass}`}>{amountText}</div>
        <div className="text-xs text-slate-400 mt-0.5">{formatDateShort(tx.date)}</div>
      </div>
    </button>
  );
}
