import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Download,
  FilePlus2,
  Plus,
  RotateCcw,
  Upload,
  Wallet,
} from 'lucide-react';
import { FinanceData, FundOwner, MemberRole } from '../types/finance';
import { exportTransactionsToCSV, formatPlainVND } from '../utils/format';
import { getPeriodLabel, isDateInPeriod } from '../utils/period';
import { CloudSyncCard, CloudSyncCardProps } from './CloudSyncCard';
import { BotSyncCard, BotSyncCardProps } from './BotSyncCard';

interface FamilyViewProps {
  data: FinanceData;
  selectedMonth: string;
  hideBalance: boolean;
  botSyncProps: Omit<BotSyncCardProps, 'onToast'>;
  cloudSyncProps: Omit<CloudSyncCardProps, 'defaultFamilyName' | 'onToast'>;
  onSettle: (who: MemberRole) => void;
  onOpenCategories: () => void;
  onAddFund: (payload: { name: string; owner: FundOwner; balance: number }) => void;
  onSetFamilyName: (name: string) => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => Promise<{ ok: boolean; message: string }>;
  onStartBlank: () => void;
  onResetDemo: () => void;
}

export function FamilyView({
  data,
  selectedMonth,
  hideBalance,
  botSyncProps,
  cloudSyncProps,
  onSettle,
  onOpenCategories,
  onAddFund,
  onSetFamilyName,
  onExportJSON,
  onImportJSON,
  onStartBlank,
  onResetDemo,
}: FamilyViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showAddFund, setShowAddFund] = useState(false);
  const [fundName, setFundName] = useState('');
  const [fundOwner, setFundOwner] = useState<FundOwner>('shared');
  const [fundBalance, setFundBalance] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [familyNameDraft, setFamilyNameDraft] = useState(data.familyName);

  const sharedFundName =
    data.funds.find((f) => f.owner === 'shared')?.name ?? 'Tài khoản Timo';

  // Thống kê đóng góp vào Ví chung (Tài khoản Timo) trong tháng đang chọn
  const sharedIncome = (who: MemberRole) =>
    data.transactions
      .filter(
        (t) =>
          isDateInPeriod(t.date, selectedMonth, 'month') &&
          t.who === who &&
          ((t.type === 'income' && t.wallet === sharedFundName) ||
            (t.type === 'transfer' && t.toWallet === sharedFundName))
      )
      .reduce((s, t) => s + Math.abs(t.amount), 0);

  const husbandContrib = sharedIncome('Chồng');
  const wifeContrib = sharedIncome('Vợ');
  const totalContrib = husbandContrib + wifeContrib;
  const husbandPct = totalContrib > 0 ? Math.round((husbandContrib / totalContrib) * 100) : 50;
  const wifePct = totalContrib > 0 ? 100 - husbandPct : 50;

  // Các khoản chi hộ chưa hoàn (tất cả thời gian để không bị bỏ sót)
  const pendingByRole = (who: MemberRole) =>
    data.transactions.filter(
      (t) => t.type === 'expense' && t.reimburse && !t.reimbursed && t.who === who
    );

  const pendingHusband = pendingByRole('Chồng');
  const pendingWife = pendingByRole('Vợ');
  const sumHusband = pendingHusband.reduce((s, t) => s + Math.abs(t.amount), 0);
  const sumWife = pendingWife.reduce((s, t) => s + Math.abs(t.amount), 0);

  const showToast = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const handleCreateFund = () => {
    if (!fundName.trim()) return;
    onAddFund({
      name: fundName,
      owner: fundOwner,
      balance: parseInt(fundBalance.replace(/[^\d-]/g, ''), 10) || 0,
    });
    setFundName('');
    setFundBalance('');
    setShowAddFund(false);
    showToast('Đã thêm quỹ/ví mới.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await onImportJSON(file);
    showToast(res.message);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-0.5">
        <div>
          <h1 className="text-lg font-bold text-slate-800">Nhà mình &amp; Đối soát</h1>
          {editingName ? (
            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="text"
                value={familyNameDraft}
                onChange={(e) => setFamilyNameDraft(e.target.value)}
                className="px-2 py-1 text-xs rounded-lg bg-white border border-emerald-300"
              />
              <button
                type="button"
                onClick={() => {
                  onSetFamilyName(familyNameDraft);
                  setEditingName(false);
                }}
                className="px-2 py-1 text-xs rounded-lg bg-emerald-500 text-white font-semibold"
              >
                Lưu
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFamilyNameDraft(data.familyName);
                setEditingName(true);
              }}
              className="text-xs text-slate-500 hover:text-emerald-600"
            >
              {data.familyName} · Đổi tên
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {/* Telegram Bot Ví Đôi (Bảo & Oanh) — 2-way E2EE Sync */}
      <BotSyncCard {...botSyncProps} onToast={showToast} />

      {/* Cloud Sync (Supabase Real-time / Offline Fallback) */}
      <CloudSyncCard
        {...cloudSyncProps}
        defaultFamilyName={data.familyName}
        onToast={showToast}
      />

      {/* Contribution Summary */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="font-medium">
            Đóng góp {sharedFundName} ({getPeriodLabel(selectedMonth, 'month')})
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 font-semibold">
            {husbandPct}% / {wifePct}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-100">
            <div className="text-xs text-sky-700 font-medium">Chồng đã góp</div>
            <div className="text-sm font-bold text-slate-800 tabular-nums mt-1">
              {formatPlainVND(husbandContrib, hideBalance)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
            <div className="text-xs text-rose-700 font-medium">Vợ đã góp</div>
            <div className="text-sm font-bold text-slate-800 tabular-nums mt-1">
              {formatPlainVND(wifeContrib, hideBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* Closed-loop Reimbursement Settlement (2-way) */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">
          Đối soát hoàn tiền chi hộ (2 chiều)
        </p>

        {/* Vợ */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800">Hoàn về MB Vợ (*9999)</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {pendingWife.length
                  ? `${pendingWife.length} khoản: ${pendingWife.map((t) => t.title).join(', ')}`
                  : 'Không có khoản chi hộ chờ hoàn'}
              </p>
            </div>
            <p className="text-sm font-bold tabular-nums text-slate-800 shrink-0">
              {formatPlainVND(sumWife, hideBalance)}
            </p>
          </div>
          {sumWife > 0 && (
            <button
              type="button"
              onClick={() => {
                onSettle('Vợ');
                showToast(`Đã tạo giao dịch chuyển ${formatPlainVND(sumWife)} hoàn cho Vợ.`);
              }}
              className="w-full py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-semibold shadow-sm"
            >
              Xác nhận hoàn {formatPlainVND(sumWife)} từ {sharedFundName}
            </button>
          )}
        </div>

        {/* Chồng */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800">Hoàn về MB Chồng (*9999)</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {pendingHusband.length
                  ? `${pendingHusband.length} khoản: ${pendingHusband.map((t) => t.title).join(', ')}`
                  : 'Không có khoản chi hộ chờ hoàn'}
              </p>
            </div>
            <p className="text-sm font-bold tabular-nums text-slate-800 shrink-0">
              {formatPlainVND(sumHusband, hideBalance)}
            </p>
          </div>
          {sumHusband > 0 && (
            <button
              type="button"
              onClick={() => {
                onSettle('Chồng');
                showToast(`Đã tạo giao dịch chuyển ${formatPlainVND(sumHusband)} hoàn cho Chồng.`);
              }}
              className="w-full py-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 text-white text-xs font-semibold shadow-sm"
            >
              Xác nhận hoàn {formatPlainVND(sumHusband)} từ {sharedFundName}
            </button>
          )}
        </div>
      </div>

      {/* Category Management Shortcut */}
      <button
        type="button"
        onClick={onOpenCategories}
        className="w-full p-4 rounded-2xl bg-white border border-slate-100 shadow-sm hover:border-emerald-300 transition-colors flex items-center justify-between text-left"
      >
        <div>
          <p className="text-sm font-bold text-slate-800">Quản lý Danh mục</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Danh mục Thu · Danh mục Chi (kèm hạn mức) · Đầu tư
          </p>
        </div>
        <span className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
          <ChevronRight className="w-4 h-4" />
        </span>
      </button>

      {/* Wallets / Funds */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Wallet className="w-4 h-4 text-emerald-600" />
            Quản lý Quỹ &amp; Ví
          </div>
          <button
            type="button"
            onClick={() => setShowAddFund((v) => !v)}
            className="text-xs font-semibold text-emerald-600 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm ví
          </button>
        </div>

        {showAddFund && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <input
              type="text"
              value={fundName}
              onChange={(e) => setFundName(e.target.value)}
              placeholder="Tên ví/quỹ mới (vd: Thẻ tín dụng, Tiền mặt...)"
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={fundOwner}
                onChange={(e) => setFundOwner(e.target.value as FundOwner)}
                className="px-2.5 py-2 rounded-lg bg-white border border-slate-200"
              >
                <option value="shared">Quỹ chung</option>
                <option value="husband">Ví Chồng</option>
                <option value="wife">Ví Vợ</option>
              </select>
              <input
                type="number"
                value={fundBalance}
                onChange={(e) => setFundBalance(e.target.value)}
                placeholder="Số dư đầu kỳ"
                className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateFund}
              className="w-full py-2 rounded-lg bg-emerald-500 text-white font-semibold"
            >
              Lưu ví mới
            </button>
          </div>
        )}

        <div className="divide-y divide-slate-100">
          {data.funds.map((f) => (
            <div key={f.id} className="py-2.5 flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-slate-800">{f.name}</p>
                <p className="text-slate-400">
                  {f.owner === 'shared'
                    ? 'Quỹ chung'
                    : f.owner === 'wife'
                      ? 'Riêng Vợ'
                      : 'Riêng Chồng'}
                </p>
              </div>
              <span className="font-bold tabular-nums text-slate-700">
                {formatPlainVND(f.balance, hideBalance)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Data Tools (Export / Backup / Reset) */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Dữ liệu &amp; Sao lưu (Lưu offline trên thiết bị)
        </p>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              exportTransactionsToCSV(data.transactions);
              showToast('Đã xuất file CSV mở được bằng Excel.');
            }}
            className="py-2.5 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel (CSV)
          </button>
          <button
            type="button"
            onClick={onExportJSON}
            className="py-2.5 px-3 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Sao lưu JSON
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="py-2.5 px-3 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Khôi phục JSON
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Tạo sổ trắng (số dư 0 ₫, xóa toàn bộ giao dịch mẫu hiện tại)?')) {
                onStartBlank();
                showToast('Đã tạo sổ trắng (0 ₫) — sẵn sàng nhập liệu thật!');
              }
            }}
            className="col-span-2 py-2.5 px-3 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Sổ trắng (0 ₫)
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Đặt lại toàn bộ dữ liệu về dữ liệu mẫu ban đầu?')) {
                onResetDemo();
                showToast('Đã đặt lại dữ liệu mẫu.');
              }
            }}
            className="py-2.5 px-3 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Dữ liệu mẫu
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          className="hidden"
        />
      </div>
    </div>
  );
}
