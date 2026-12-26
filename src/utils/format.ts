import { ColorKey, Transaction } from '../types/finance';

export const COLOR_STYLES: Record<
  ColorKey,
  { dot: string; bar: string; bgSoft: string; text: string; border: string }
> = {
  emerald: {
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
    bgSoft: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
  rose: {
    dot: 'bg-rose-400',
    bar: 'bg-rose-400',
    bgSoft: 'bg-rose-50',
    text: 'text-rose-600',
    border: 'border-rose-200',
  },
  sky: {
    dot: 'bg-sky-500',
    bar: 'bg-sky-500',
    bgSoft: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
  },
  amber: {
    dot: 'bg-amber-400',
    bar: 'bg-amber-400',
    bgSoft: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  indigo: {
    dot: 'bg-indigo-500',
    bar: 'bg-indigo-500',
    bgSoft: 'bg-indigo-50',
    text: 'text-indigo-700',
    border: 'border-indigo-200',
  },
  teal: {
    dot: 'bg-teal-500',
    bar: 'bg-teal-500',
    bgSoft: 'bg-teal-50',
    text: 'text-teal-700',
    border: 'border-teal-200',
  },
};

export const COLOR_KEYS = Object.keys(COLOR_STYLES) as ColorKey[];

export function formatVND(num: number, hidden = false): string {
  if (hidden) return '•••••• ₫';
  const abs = Math.abs(Math.round(num)).toLocaleString('vi-VN');
  const sign = num < 0 ? '-' : num > 0 ? '+' : '';
  return `${sign}${abs} ₫`;
}

export function formatPlainVND(num: number, hidden = false): string {
  if (hidden) return '•••••• ₫';
  return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
}

export function formatCompactVND(num: number, hidden = false): string {
  if (hidden) return '•••';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} tỷ`;
  }
  if (abs >= 1_000_000) {
    const digits = abs % 100_000 === 0 ? 1 : 2;
    return `${sign}${(abs / 1_000_000).toFixed(digits).replace(/\.?0+$/, '').replace('.', ',')} tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}k`;
  }
  return `${sign}${Math.round(abs)} ₫`;
}

function escapeCSV(val: string | number | boolean | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTransactionsToCSV(transactions: Transaction[], filename?: string): void {
  const headers = [
    'Ngày',
    'Loại giao dịch',
    'Chiều đầu tư',
    'Nội dung',
    'Danh mục',
    'Số tiền (VNĐ)',
    'Người thực hiện',
    'Ví nguồn',
    'Ví đích',
    'Chi hộ',
    'Đã hoàn',
  ];

  const typeLabel: Record<Transaction['type'], string> = {
    income: 'Thu nhập',
    expense: 'Chi tiêu',
    invest: 'Đầu tư',
    transfer: 'Chuyển quỹ',
  };

  const rows = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => [
      tx.date,
      typeLabel[tx.type],
      tx.type === 'invest' ? (tx.investDirection === 'out' ? 'Rút vốn / Chốt lời' : 'Mua vào') : '',
      tx.title,
      tx.category,
      tx.amount,
      tx.who,
      tx.wallet,
      tx.toWallet ?? '',
      tx.reimburse ? 'Có' : 'Không',
      tx.reimburse ? (tx.reimbursed ? 'Đã hoàn' : 'Chờ hoàn') : '',
    ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCSV).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename ?? `chi-tieu-gia-dinh-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
