import { PeriodMode } from '../types/finance';

export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentYearMonth(): string {
  return getTodayISO().slice(0, 7);
}

export function parseYearMonth(ym: string): { y: number; m: number } {
  const [yRaw, mRaw] = (ym || getCurrentYearMonth()).split('-').map(Number);
  return {
    y: Number.isFinite(yRaw) && yRaw > 1900 ? yRaw : new Date().getFullYear(),
    m: Number.isFinite(mRaw) && mRaw >= 1 && mRaw <= 12 ? mRaw : new Date().getMonth() + 1,
  };
}

export function addMonthsYM(ym: string, delta: number): string {
  const { y, m } = parseYearMonth(ym);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getPeriodLabel(refYM: string, mode: PeriodMode): string {
  const { y, m } = parseYearMonth(refYM);
  if (mode === 'year') return `Năm ${y}`;
  if (mode === 'quarter') return `Quý ${Math.floor((m - 1) / 3) + 1}, ${y}`;
  return `Tháng ${m}, ${y}`;
}

export function getPrevPeriodRef(refYM: string, mode: PeriodMode): string {
  const step = mode === 'year' ? -12 : mode === 'quarter' ? -3 : -1;
  return addMonthsYM(refYM, step);
}

export function getPrevShortLabel(refYM: string, mode: PeriodMode): string {
  const prevRef = getPrevPeriodRef(refYM, mode);
  const { y, m } = parseYearMonth(prevRef);
  if (mode === 'year') return `${y}`;
  if (mode === 'quarter') return `Q${Math.floor((m - 1) / 3) + 1}`;
  return `T${m}`;
}

export function isDateInPeriod(dateStr: string, refYM: string, mode: PeriodMode): boolean {
  if (!dateStr) return false;
  const [dy, dm] = dateStr.split('-').map(Number);
  const { y, m } = parseYearMonth(refYM);
  if (mode === 'year') return dy === y;
  if (mode === 'quarter') {
    return dy === y && Math.floor((dm - 1) / 3) === Math.floor((m - 1) / 3);
  }
  return dy === y && dm === m;
}

export function calcPctDelta(
  current: number,
  previous: number
): { pct: number; label: string } | null {
  if (!previous || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  const sign = pct > 0 ? '+' : '';
  return { pct, label: `${sign}${pct}%` };
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return 'Hôm nay';
  const today = getTodayISO();
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;

  if (dateStr === today) return 'Hôm nay';
  if (dateStr === yesterday) return 'Hôm qua';
  const parts = dateStr.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return dateStr;
}

export function formatDayGroupHeader(dateStr: string): string {
  if (!dateStr) return 'Không rõ ngày';
  const today = getTodayISO();
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  if (dateStr === today) return `Hôm nay (${parts[2]}/${parts[1]})`;
  if (dateStr === yesterday) return `Hôm qua (${parts[2]}/${parts[1]})`;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
