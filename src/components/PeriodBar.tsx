import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PeriodMode } from '../types/finance';
import { getPeriodLabel } from '../utils/period';

interface PeriodBarProps {
  selectedMonth: string;
  periodMode: PeriodMode;
  onShift: (delta: number) => void;
  onModeChange: (mode: PeriodMode) => void;
}

const MODES: { key: PeriodMode; label: string }[] = [
  { key: 'month', label: 'Tháng' },
  { key: 'quarter', label: 'Quý' },
  { key: 'year', label: 'Năm' },
];

export function PeriodBar({ selectedMonth, periodMode, onShift, onModeChange }: PeriodBarProps) {
  return (
    <div className="p-2 rounded-2xl bg-white border border-slate-100 shadow-sm flex items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-0.5 min-w-0">
        <button
          type="button"
          onClick={() => onShift(-1)}
          className="w-7 h-7 rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 transition-colors"
          aria-label="Kỳ trước"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="font-bold text-slate-800 whitespace-nowrap px-1">
          {getPeriodLabel(selectedMonth, periodMode)}
        </span>
        <button
          type="button"
          onClick={() => onShift(1)}
          className="w-7 h-7 rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 transition-colors"
          aria-label="Kỳ sau"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      <div className="flex items-center bg-slate-100 p-0.5 rounded-xl shrink-0">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => onModeChange(m.key)}
            className={`px-2 py-1 rounded-lg transition-all ${
              periodMode === m.key
                ? 'bg-white text-emerald-600 font-semibold shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
