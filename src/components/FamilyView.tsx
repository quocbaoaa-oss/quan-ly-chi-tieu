import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Download,
  FilePlus2,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldAlert,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { FinanceData, FundOwner, MemberRole } from '../types/finance';
import { exportTransactionsToCSV, formatPlainVND } from '../utils/format';
import {
  computePendingReimbursements,
  computeSharedContributions,
} from '../utils/calculations';
import { getPeriodLabel } from '../utils/period';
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
  onOpenAccountDetail: (accountId: string) => void;
  onSetFamilyName: (name: string) => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => Promise<{ ok: boolean; message: string }>;
  onStartBlank: () => void;
  onResetDemo: () => void;
  onDeduplicate: () => number;
  onVerifyBothPins: (husbandPin: string, wifePin: string) => { ok: boolean; error?: string };
  onUpdateSpousePin: (
    role: MemberRole,
    oldPin: string,
    newPin: string
  ) => { ok: boolean; message: string };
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
  onOpenAccountDetail,
  onSetFamilyName,
  onExportJSON,
  onImportJSON,
  onStartBlank,
  onResetDemo,
  onDeduplicate,
  onVerifyBothPins,
  onUpdateSpousePin,
}: FamilyViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const lastFundTapRef = useRef<{ id: string; ts: number }>({ id: '', ts: 0 });
  const handleFundTap = (fundId: string) => {
    const now = Date.now();
    if (lastFundTapRef.current.id === fundId && now - lastFundTapRef.current.ts <= 350) {
      lastFundTapRef.current = { id: '', ts: 0 };
      onOpenAccountDetail(fundId);
      return;
    }
    lastFundTapRef.current = { id: fundId, ts: now };
  };
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showAddFund, setShowAddFund] = useState(false);
  const [fundName, setFundName] = useState('');
  const [fundOwner, setFundOwner] = useState<FundOwner>('shared');
  const [fundBalance, setFundBalance] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [familyNameDraft, setFamilyNameDraft] = useState(data.familyName);

  // Modal xác nhận 2 mã PIN vợ chồng khi xóa trắng sổ
  const [blankModalOpen, setBlankModalOpen] = useState(false);
  const [husbandPinInput, setHusbandPinInput] = useState('');
  const [wifePinInput, setWifePinInput] = useState('');
  const [blankError, setBlankError] = useState<string | null>(null);

  // Đổi mã xác nhận từng người
  const [showPinManager, setShowPinManager] = useState(false);
  const [pinRole, setPinRole] = useState<MemberRole>('Chồng');
  const [oldPinInput, setOldPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const sharedFundName =
    data.funds.find((f) => f.owner === 'shared')?.name ?? 'Tài khoản Timo';
  const wifePersonalFundName =
    data.funds.find((f) => f.owner === 'wife')?.name ?? 'Ví riêng Vợ';
  const husbandPersonalFundName =
    data.funds.find((f) => f.owner === 'husband')?.name ?? 'Ví riêng Chồng';

  // Thống kê đóng góp vào Ví chung trong tháng đang chọn
  const { husbandContrib, wifeContrib, totalContrib, husbandPct, wifePct } =
    computeSharedContributions(data.transactions, sharedFundName, selectedMonth);

  // Các khoản chi hộ chưa hoàn (tất cả thời gian để không bị bỏ sót)
  const {
    husband: pendingHusband,
    wife: pendingWife,
    sumHusband,
    sumWife,
  } = computePendingReimbursements(data.transactions);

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
            {totalContrib > 0 ? `${husbandPct}% / ${wifePct}%` : 'Chưa có đóng góp'}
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
              <p className="text-sm font-semibold text-slate-800">Hoàn về {wifePersonalFundName}</p>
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
              <p className="text-sm font-semibold text-slate-800">Hoàn về {husbandPersonalFundName}</p>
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
            <button
              key={f.id}
              type="button"
              onClick={() => handleFundTap(f.id)}
              title="Nháy đúp để xem toàn bộ thu chi của ví"
              className="w-full py-2.5 px-1.5 -mx-1.5 rounded-xl hover:bg-slate-50 flex items-center justify-between text-xs text-left transition-colors touch-manipulation"
            >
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
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">Nháy đúp vào ví để xem sổ thu chi chi tiết.</p>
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
          <button
            type="button"
            onClick={() => {
              const removed = onDeduplicate();
              showToast(
                removed > 0
                  ? `Đã phát hiện & xóa ${removed} giao dịch trùng lặp, đã tính lại số dư!`
                  : 'Không phát hiện giao dịch trùng lặp nào.'
              );
            }}
            className="col-span-2 py-2.5 px-3 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Quét &amp; xóa giao dịch trùng lặp
          </button>
          <button
            type="button"
            onClick={() => {
              setHusbandPinInput('');
              setWifePinInput('');
              setBlankError(null);
              setBlankModalOpen(true);
            }}
            className="col-span-2 py-2.5 px-3 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 font-semibold flex items-center justify-center gap-1.5"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Sổ trắng (0 ₫) — Cần mã 2 vợ chồng
          </button>
        </div>

        {/* Collapsible Spouse PIN Manager */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setShowPinManager((v) => !v);
              setPinMsg(null);
            }}
            className="w-full py-1.5 text-xs font-semibold text-slate-600 hover:text-emerald-600 flex items-center justify-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {showPinManager ? 'Ẩn cài đặt mã xác nhận' : 'Đổi mã xác nhận Quốc Bảo / Hoàng Oanh'}
          </button>
          {showPinManager && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(['Chồng', 'Vợ'] as MemberRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setPinRole(r);
                      setPinMsg(null);
                    }}
                    className={`py-1.5 rounded-lg border font-semibold ${
                      pinRole === r
                        ? r === 'Vợ'
                          ? 'bg-rose-50 border-rose-300 text-rose-600'
                          : 'bg-sky-50 border-sky-300 text-sky-600'
                        : 'bg-white border-slate-200 text-slate-500'
                    }`}
                  >
                    {r === 'Vợ' ? 'Hoàng Oanh (Vợ)' : 'Quốc Bảo (Chồng)'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={oldPinInput}
                  onChange={(e) => setOldPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Mã hiện tại..."
                  className="px-3 py-2 rounded-lg bg-white border border-slate-200 tabular-nums"
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Mã mới (4-6 số)"
                  className="px-3 py-2 rounded-lg bg-white border border-slate-200 tabular-nums"
                />
              </div>
              {pinMsg && (
                <p className={pinMsg.ok ? 'text-emerald-600 font-medium' : 'text-rose-500 font-medium'}>
                  {pinMsg.text}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  const res = onUpdateSpousePin(pinRole, oldPinInput, newPinInput);
                  setPinMsg({ ok: res.ok, text: res.message });
                  if (res.ok) {
                    setOldPinInput('');
                    setNewPinInput('');
                  }
                }}
                className="w-full py-2 rounded-lg bg-slate-800 text-white font-semibold"
              >
                Lưu mã mới
              </button>
              <p className="text-slate-400">
                Mã mặc định ban đầu: Quốc Bảo <code>2611</code> · Hoàng Oanh <code>8686</code>.
              </p>
            </div>
          )}
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          className="hidden"
        />
      </div>

      {/* Modal xác nhận 2 mã PIN vợ chồng trước khi xóa trắng sổ */}
      {blankModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setBlankModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800">
                    Xác nhận xóa trắng sổ (0 ₫)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Cần đồng ý bằng mã PIN của cả 2 vợ chồng
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-sky-700 block mb-1">
                  Mã xác nhận Quốc Bảo (Chồng)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={husbandPinInput}
                  onChange={(e) => {
                    setHusbandPinInput(e.target.value.replace(/\D/g, ''));
                    setBlankError(null);
                  }}
                  placeholder="Nhập mã của Quốc Bảo..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-sky-50/50 border border-sky-200 text-slate-800 tracking-widest font-bold tabular-nums focus:outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="font-semibold text-rose-700 block mb-1">
                  Mã xác nhận Hoàng Oanh (Vợ)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={wifePinInput}
                  onChange={(e) => {
                    setWifePinInput(e.target.value.replace(/\D/g, ''));
                    setBlankError(null);
                  }}
                  placeholder="Nhập mã của Hoàng Oanh..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-rose-50/50 border border-rose-200 text-slate-800 tracking-widest font-bold tabular-nums focus:outline-none focus:border-rose-400"
                />
              </div>
              {blankError && (
                <p className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 font-medium">
                  {blankError}
                </p>
              )}
              <p className="text-slate-400">
                Mặc định: Quốc Bảo <code>2611</code> · Hoàng Oanh <code>8686</code>. Thao tác này sẽ
                xóa toàn bộ giao dịch hiện tại trên thiết bị và đặt số dư 4 tài khoản về 0 ₫.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="py-2.5 rounded-xl bg-slate-100 text-slate-600 font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = onVerifyBothPins(husbandPinInput, wifePinInput);
                  if (!res.ok) {
                    setBlankError(res.error ?? 'Mã xác nhận chưa đúng.');
                    return;
                  }
                  onStartBlank();
                  setBlankModalOpen(false);
                  showToast('Đã xác nhận 2 vợ chồng & xóa trắng sổ (0 ₫)!');
                }}
                className="py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 text-white font-semibold shadow-sm"
              >
                Xác nhận xóa trắng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
