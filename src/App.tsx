import { useEffect, useState } from 'react';
import {
  Clock,
  Home,
  ListOrdered,
  Plus,
  Tags,
  Users,
} from 'lucide-react';
import {
  AppTab,
  CategoryGroup,
  PeriodMode,
  Transaction,
} from './types/finance';
import { useFinanceStore } from './store/useFinanceStore';
import { useCloudSync } from './hooks/useCloudSync';
import { useBotSync } from './hooks/useBotSync';
import { addMonthsYM, getCurrentYearMonth } from './utils/period';
import { OverviewView } from './components/OverviewView';
import { HistoryView } from './components/HistoryView';
import { PlanView } from './components/PlanView';
import { FamilyView } from './components/FamilyView';
import { CategoriesView } from './components/CategoriesView';
import { TransactionModal } from './components/TransactionModal';
import { AccountDetailModal } from './components/AccountDetailModal';

const NAV_ITEMS: { key: AppTab; label: string; icon: typeof Home }[] = [
  { key: 'overview', label: 'Tổng quan', icon: Home },
  { key: 'history', label: 'Sổ ghi', icon: ListOrdered },
  { key: 'plan', label: 'Kế hoạch', icon: Clock },
  { key: 'family', label: 'Nhà mình', icon: Users },
];

export default function App() {
  const store = useFinanceStore();
  const cloud = useCloudSync({
    data: store.data,
    onReplaceData: store.replaceAllData,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showGlobalToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3500);
  };

  const bot = useBotSync({
    isDemoData: store.data.isDemoData,
    clearedAt: store.clearedAt,
    onRemoteReset: (ts) => {
      store.startBlankLedger(ts);
      showGlobalToast('Sổ đã được xóa trắng đồng bộ từ thiết bị khác / Bot.');
    },
    onMerge: store.mergeFromBot,
    onNewData: (count) => {
      showGlobalToast(`Đã đồng bộ ${count} giao dịch từ Bot Ví Đôi!`);
    },
  });

  // Tự động đẩy thay đổi cục bộ sang Bot Ví Đôi (không echo gói tin nhận từ Bot)
  useEffect(() => {
    if (store.localMutationVersion === 0 || !bot.config.enabled) return;
    const timer = setTimeout(() => {
      void bot.pushToBot(store.data, store.deletedTxIds);
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.localMutationVersion]);
  const [tab, setTab] = useState<AppTab>('overview');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentYearMonth);
  const [hideBalance, setHideBalance] = useState(false);
  const [catInitialGroup, setCatInitialGroup] = useState<CategoryGroup>('expense');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | null>(null);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [updateReg, setUpdateReg] = useState<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const reg = (e as CustomEvent<ServiceWorkerRegistration>).detail;
      if (reg?.waiting) setUpdateReg(reg);
    };
    window.addEventListener('pwa-update-available', onUpdate);
    return () => window.removeEventListener('pwa-update-available', onUpdate);
  }, []);

  const handleShiftPeriod = (delta: number) => {
    const step = periodMode === 'year' ? delta * 12 : periodMode === 'quarter' ? delta * 3 : delta;
    setSelectedMonth((prev) => addMonthsYM(prev, step));
  };

  const openNewTx = (defaultDate?: string) => {
    setEditingTx(null);
    setModalDefaultDate(defaultDate ?? null);
    setModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setModalDefaultDate(null);
    setModalOpen(true);
  };

  const openCategories = (group: CategoryGroup = 'expense') => {
    setCatInitialGroup(group);
    setTab('categories');
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col w-64 shrink-0 bg-white border-r border-slate-200/80 p-5 justify-between sticky top-0 h-dvh">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <img src="./icon.svg" alt="Logo" className="w-10 h-10 rounded-2xl shadow-sm" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-800 truncate">{store.data.familyName}</p>
              <p className="text-xs text-emerald-600 font-medium">Quản lý chi tiêu PWA</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openNewTx()}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-semibold shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.99] transition-all"
          >
            <Plus className="w-4 h-4" />
            Ghi giao dịch mới
          </button>

          <nav className="space-y-1">
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-3 transition-colors ${
                    active
                      ? 'bg-emerald-50 text-emerald-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => openCategories('expense')}
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-3 transition-colors ${
                tab === 'categories'
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Tags className="w-4 h-4" />
              Danh mục
            </button>
          </nav>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Đang dùng:</span>
            <button
              type="button"
              onClick={() =>
                store.setCurrentUser(store.data.currentUser === 'Chồng' ? 'Vợ' : 'Chồng')
              }
              className={`px-2 py-0.5 rounded-md font-semibold ${
                store.data.currentUser === 'Vợ'
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-sky-100 text-sky-700'
              }`}
            >
              {store.data.currentUser}
            </button>
          </div>
          <p className="text-slate-400">Tự động lưu trên thiết bị · Hỗ trợ cài đặt PWA.</p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 pt-4 pb-28 md:p-8">
        <div className="max-w-2xl mx-auto">
          {toastMsg && (
            <div className="mb-3 px-3.5 py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-semibold shadow-md flex items-center justify-between gap-2">
              <span>{toastMsg}</span>
              <button
                type="button"
                onClick={() => setToastMsg(null)}
                className="text-white/80 hover:text-white"
                aria-label="Đóng thông báo"
              >
                ✕
              </button>
            </div>
          )}
          {updateReg && (
            <div className="mb-3 p-3 rounded-2xl bg-emerald-600 text-white text-xs shadow-md flex items-center justify-between gap-3">
              <span className="font-medium">Đã có phiên bản WebApp mới!</span>
              <button
                type="button"
                onClick={() => updateReg.waiting?.postMessage({ type: 'SKIP_WAITING' })}
                className="px-3 py-1.5 rounded-xl bg-white text-emerald-700 font-bold shrink-0"
              >
                Cập nhật ngay
              </button>
            </div>
          )}
          {tab === 'overview' && (
            <OverviewView
              data={store.data}
              selectedAccountId={selectedAccountId}
              periodMode={periodMode}
              selectedMonth={selectedMonth}
              hideBalance={hideBalance}
              botStatus={bot.status}
              onQuickSyncBot={() => {
                if (!bot.config.enabled) {
                  setTab('family');
                  return;
                }
                void bot.pullFromBot('24h').then((r) => showGlobalToast(r.message));
              }}
              onSelectAccount={setSelectedAccountId}
              onOpenAccountDetail={setDetailAccountId}
              onShiftPeriod={handleShiftPeriod}
              onPeriodModeChange={setPeriodMode}
              onToggleHideBalance={() => setHideBalance((v) => !v)}
              onSwitchUser={store.setCurrentUser}
              onEditTx={openEditTx}
              onGoHistory={() => setTab('history')}
            />
          )}

          {tab === 'history' && (
            <HistoryView
              transactions={store.data.transactions}
              selectedMonth={selectedMonth}
              periodMode={periodMode}
              hideBalance={hideBalance}
              onShiftPeriod={handleShiftPeriod}
              onPeriodModeChange={setPeriodMode}
              onChangeMonth={setSelectedMonth}
              onAddTxForDate={(dateISO) => openNewTx(dateISO)}
              onEditTx={openEditTx}
            />
          )}

          {tab === 'plan' && (
            <PlanView
              data={store.data}
              selectedMonth={selectedMonth}
              hideBalance={hideBalance}
              onChangeMonth={setSelectedMonth}
              onEditBudgets={() => openCategories('expense')}
              onAddGoal={store.addGoal}
              onContributeGoal={store.contributeGoal}
              onDeleteGoal={store.deleteGoal}
            />
          )}

          {tab === 'family' && (
            <FamilyView
              data={store.data}
              selectedMonth={selectedMonth}
              hideBalance={hideBalance}
              botSyncProps={{
                config: bot.config,
                topic: bot.topic,
                status: bot.status,
                lastSyncedAt: bot.lastSyncedAt,
                lastError: bot.lastError,
                syncedCount: bot.syncedCount,
                isDemoData: store.data.isDemoData,
                onConnect: bot.connect,
                onDisconnect: bot.disconnect,
                onPull: () => bot.pullFromBot('24h'),
                onPush: () => bot.pushToBot(store.data, store.deletedTxIds),
              }}
              cloudSyncProps={{
                isConfigured: cloud.isSupabaseConfigured,
                user: cloud.user,
                household: cloud.household,
                syncStatus: cloud.syncStatus,
                lastError: cloud.lastError,
                lastSyncedAt: cloud.lastSyncedAt,
                onSignIn: cloud.signIn,
                onSignUp: cloud.signUp,
                onSignOut: cloud.signOut,
                onCreateHousehold: cloud.createHousehold,
                onJoinHousehold: cloud.joinHousehold,
                onPull: () => cloud.pullCloudData(),
                onPush: cloud.pushLocalToCloud,
              }}
              onSettle={store.settleReimbursements}
              onOpenCategories={() => openCategories('expense')}
              onAddFund={store.addFund}
              onOpenAccountDetail={setDetailAccountId}
              onSetFamilyName={store.setFamilyName}
              onExportJSON={store.exportJSON}
              onImportJSON={store.importJSON}
              onStartBlank={() => {
                const ts = store.startBlankLedger();
                void bot.pushResetToBot(ts).then((res) => showGlobalToast(res.message));
              }}
              onResetDemo={store.resetDemoData}
              onDeduplicate={store.deduplicateTransactions}
              onVerifyBothPins={store.verifyBothPins}
              onUpdateSpousePin={store.updateSpousePin}
            />
          )}

          {tab === 'categories' && (
            <CategoriesView
              initialGroup={catInitialGroup}
              categories={store.data.categories}
              onBack={() => setTab('family')}
              onAdd={store.addCategory}
              onUpdate={store.updateCategory}
              onToggle={store.toggleCategory}
              onDelete={store.deleteCategory}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 pt-2 safe-pb grid grid-cols-5 items-center text-xs">
        {NAV_ITEMS.slice(0, 2).map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex flex-col items-center gap-1 py-1 ${
                active ? 'text-emerald-600 font-semibold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}

        <div className="flex justify-center -mt-6">
          <button
            type="button"
            onClick={() => openNewTx()}
            aria-label="Ghi giao dịch mới"
            className="w-13 h-13 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white shadow-lg shadow-emerald-500/30 flex items-center justify-center active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6" strokeWidth={2.5} />
          </button>
        </div>

        {NAV_ITEMS.slice(2).map(({ key, label, icon: Icon }) => {
          const active = tab === key || (key === 'family' && tab === 'categories');
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex flex-col items-center gap-1 py-1 ${
                active ? 'text-emerald-600 font-semibold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Detail Full Ledger Modal (Double-click / Double-tap) */}
      <AccountDetailModal
        fund={store.data.funds.find((f) => f.id === detailAccountId) ?? null}
        transactions={store.data.transactions}
        funds={store.data.funds}
        selectedMonth={selectedMonth}
        periodMode={periodMode}
        hideBalance={hideBalance}
        onClose={() => setDetailAccountId(null)}
        onEditTx={openEditTx}
      />

      {/* Quick Add / Edit Modal */}
      <TransactionModal
        open={modalOpen}
        editingTx={editingTx}
        defaultDate={modalDefaultDate}
        currentUser={store.data.currentUser}
        funds={store.data.funds}
        categories={store.data.categories}
        onClose={() => setModalOpen(false)}
        onSave={store.saveTransaction}
        onDelete={store.deleteTransaction}
        onOpenCategories={openCategories}
      />
    </div>
  );
}
