import { useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Copy,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { MemberRole } from '../types/finance';
import { HouseholdInfo, SyncStatus } from '../hooks/useCloudSync';

export interface CloudSyncCardProps {
  isConfigured: boolean;
  user: User | null;
  household: HouseholdInfo | null;
  syncStatus: SyncStatus;
  lastError: string | null;
  lastSyncedAt: string | null;
  defaultFamilyName: string;
  onSignIn: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  onSignUp: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  onSignOut: () => Promise<void>;
  onCreateHousehold: (
    name: string,
    role: MemberRole
  ) => Promise<{ ok: boolean; message: string }>;
  onJoinHousehold: (
    code: string,
    role: MemberRole
  ) => Promise<{ ok: boolean; message: string }>;
  onPull: () => Promise<{ ok: boolean; message: string }>;
  onPush: () => Promise<{ ok: boolean; message: string }>;
  onToast: (msg: string) => void;
}

export function CloudSyncCard({
  isConfigured,
  user,
  household,
  syncStatus,
  lastError,
  lastSyncedAt,
  defaultFamilyName,
  onSignIn,
  onSignUp,
  onSignOut,
  onCreateHousehold,
  onJoinHousehold,
  onPull,
  onPush,
  onToast,
}: CloudSyncCardProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const [pairTab, setPairTab] = useState<'create' | 'join'>('create');
  const [houseName, setHouseName] = useState(defaultFamilyName);
  const [inviteCode, setInviteCode] = useState('');
  const [role, setRole] = useState<MemberRole>('Chồng');

  // Trạng thái 1: Chưa cấu hình .env Supabase
  if (!isConfigured) {
    return (
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <CloudOff className="w-4 h-4 text-slate-400" />
            Đồng bộ Real-time 2 máy
          </div>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-xs font-medium">
            Chế độ Offline
          </span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Ứng dụng đang lưu cục bộ trên thiết bị này. Để 2 vợ chồng dùng chung dữ liệu real-time
          trên 2 điện thoại, hãy chạy file{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
            supabase/schema.sql
          </code>{' '}
          và điền{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">.env</code> theo hướng
          dẫn trong{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
            supabase/SETUP_GUIDE.md
          </code>
          .
        </p>
      </div>
    );
  }

  // Trạng thái 2: Đã cấu hình nhưng chưa đăng nhập
  if (!user) {
    const handleAuth = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!email.trim() || !password) return;
      setBusy(true);
      const res =
        authMode === 'login' ? await onSignIn(email, password) : await onSignUp(email, password);
      setBusy(false);
      onToast(res.message);
    };

    return (
      <div className="p-4 rounded-2xl bg-white border border-sky-100 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Cloud className="w-4 h-4 text-sky-500" />
            Đăng nhập đồng bộ Cloud
          </div>
          <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`px-2 py-0.5 rounded-md ${
                authMode === 'login' ? 'bg-white text-sky-600 font-semibold shadow-sm' : 'text-slate-500'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className={`px-2 py-0.5 rounded-md ${
                authMode === 'signup' ? 'bg-white text-sky-600 font-semibold shadow-sm' : 'text-slate-500'
              }`}
            >
              Đăng ký
            </button>
          </div>
        </div>

        <form onSubmit={handleAuth} className="space-y-2 text-xs">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-sky-400"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mật khẩu (tối thiểu 6 ký tự)..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:border-sky-400"
          />
          {lastError && <p className="text-rose-500">{lastError}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 text-white font-semibold disabled:opacity-50"
          >
            {busy ? 'Đang xử lý...' : authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </form>
      </div>
    );
  }

  // Trạng thái 3: Đã đăng nhập nhưng chưa ghép đôi Nhà chung
  if (!household) {
    const handlePair = async () => {
      setBusy(true);
      const res =
        pairTab === 'create'
          ? await onCreateHousehold(houseName, role)
          : await onJoinHousehold(inviteCode, role);
      setBusy(false);
      onToast(res.message);
    };

    return (
      <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-sm space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-800">Ghép đôi 2 vợ chồng</p>
            <p className="text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="p-2 rounded-lg text-slate-400 hover:text-rose-500"
            title="Đăng xuất"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 p-0.5 rounded-xl bg-slate-100">
          <button
            type="button"
            onClick={() => setPairTab('create')}
            className={`py-1.5 rounded-lg ${
              pairTab === 'create'
                ? 'bg-white text-emerald-600 font-semibold shadow-sm'
                : 'text-slate-500'
            }`}
          >
            Tạo Nhà chung
          </button>
          <button
            type="button"
            onClick={() => setPairTab('join')}
            className={`py-1.5 rounded-lg ${
              pairTab === 'join'
                ? 'bg-white text-emerald-600 font-semibold shadow-sm'
                : 'text-slate-500'
            }`}
          >
            Nhập mã mời
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['Chồng', 'Vợ'] as MemberRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`py-2 rounded-xl border font-semibold ${
                role === r
                  ? r === 'Vợ'
                    ? 'bg-rose-50 border-rose-300 text-rose-600'
                    : 'bg-sky-50 border-sky-300 text-sky-600'
                  : 'bg-white border-slate-200 text-slate-500'
              }`}
            >
              Vai trò: {r}
            </button>
          ))}
        </div>

        {pairTab === 'create' ? (
          <input
            type="text"
            value={houseName}
            onChange={(e) => setHouseName(e.target.value)}
            placeholder="Tên Nhà chung (vd: Nhà Bảo & Oanh)"
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
          />
        ) : (
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="Nhập mã mời 6 ký tự..."
            maxLength={6}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 uppercase tracking-widest font-semibold text-center"
          />
        )}

        {lastError && <p className="text-rose-500">{lastError}</p>}

        <button
          type="button"
          disabled={busy || (pairTab === 'join' && inviteCode.trim().length < 4)}
          onClick={() => void handlePair()}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold disabled:opacity-50"
        >
          {busy ? 'Đang kết nối...' : pairTab === 'create' ? 'Tạo Nhà chung' : 'Tham gia ngay'}
        </button>
      </div>
    );
  }

  // Trạng thái 4: Đã kết nối Real-time
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(household.invite_code);
      onToast(`Đã copy mã mời: ${household.invite_code}`);
    } catch {
      onToast(`Mã mời của bạn: ${household.invite_code}`);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50 to-sky-50 border border-emerald-200 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
            <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">{household.name}</span>
          </div>
          <p className="text-slate-500 mt-0.5 truncate">
            {user.email} · {household.role}
            {lastSyncedAt ? ` · Cập nhật ${lastSyncedAt}` : ''}
          </p>
        </div>
        <span
          className={`px-2 py-0.5 rounded-full font-semibold shrink-0 flex items-center gap-1 ${
            syncStatus === 'syncing'
              ? 'bg-amber-100 text-amber-700'
              : syncStatus === 'error'
                ? 'bg-rose-100 text-rose-600'
                : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          {syncStatus === 'syncing' && <RefreshCw className="w-3 h-3 animate-spin" />}
          {syncStatus === 'syncing'
            ? 'Đang đồng bộ'
            : syncStatus === 'error'
              ? 'Lỗi'
              : 'Real-time'}
        </span>
      </div>

      <div className="p-2.5 rounded-xl bg-white/80 border border-emerald-100 flex items-center justify-between gap-2">
        <div>
          <p className="text-slate-400">Mã mời Vợ/Chồng</p>
          <p className="text-base font-bold tracking-widest text-emerald-700 tabular-nums">
            {household.invite_code}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void copyInvite()}
          className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold flex items-center gap-1.5"
        >
          <Copy className="w-3.5 h-3.5" />
          Copy
        </button>
      </div>

      {lastError && <p className="text-rose-500">{lastError}</p>}

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={syncStatus === 'syncing'}
          onClick={() => void onPull().then((r) => onToast(r.message))}
          className="py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
        >
          <CloudDownload className="w-3.5 h-3.5 text-emerald-600" />
          Tải về
        </button>
        <button
          type="button"
          disabled={syncStatus === 'syncing'}
          onClick={() => void onPush().then((r) => onToast(r.message))}
          className="py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
        >
          <CloudUpload className="w-3.5 h-3.5 text-sky-600" />
          Đẩy lên
        </button>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="py-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 font-semibold flex items-center justify-center gap-1"
        >
          <LogOut className="w-3.5 h-3.5" />
          Thoát
        </button>
      </div>
    </div>
  );
}
