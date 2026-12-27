import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, getSupabaseClient } from '../lib/supabase';
import {
  CategoryGroup,
  CategoryItem,
  ColorKey,
  FinanceData,
  FundItem,
  FundOwner,
  MemberRole,
  SavingGoal,
  Transaction,
} from '../types/finance';

export type SyncStatus = 'offline' | 'idle' | 'syncing' | 'connected' | 'error';

export interface HouseholdInfo {
  id: string;
  name: string;
  invite_code: string;
  role: MemberRole;
}

interface CloudActionResult {
  ok: boolean;
  message: string;
}

interface UseCloudSyncOptions {
  data: FinanceData;
  onReplaceData: (next: FinanceData) => void;
}

const VALID_COLORS: ColorKey[] = ['emerald', 'rose', 'sky', 'amber', 'indigo', 'teal'];

function safeColor(raw: unknown, fallback: ColorKey): ColorKey {
  return VALID_COLORS.includes(raw as ColorKey) ? (raw as ColorKey) : fallback;
}

export function useCloudSync({ data, onReplaceData }: UseCloudSyncOptions) {
  const [user, setUser] = useState<User | null>(null);
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'idle' : 'offline'
  );
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const fetchHouseholdForUser = useCallback(async (uid: string) => {
    const supabase = await getSupabaseClient();
    if (!supabase) return null;
    const { data: memberRow, error } = await supabase
      .from('household_members')
      .select('role, households(id, name, invite_code)')
      .eq('user_id', uid)
      .limit(1)
      .maybeSingle();

    if (error || !memberRow) return null;

    const hRaw = Array.isArray(memberRow.households)
      ? memberRow.households[0]
      : memberRow.households;

    if (!hRaw) return null;

    const info: HouseholdInfo = {
      id: String(hRaw.id),
      name: String(hRaw.name),
      invite_code: String(hRaw.invite_code),
      role: memberRow.role === 'Vợ' ? 'Vợ' : 'Chồng',
    };
    return info;
  }, []);

  const pullCloudData = useCallback(
    async (targetHousehold?: HouseholdInfo | null): Promise<CloudActionResult> => {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        return { ok: false, message: 'Chưa cấu hình biến môi trường Supabase.' };
      }
      const h = targetHousehold ?? household;
      if (!h) {
        return { ok: false, message: 'Chưa kết nối Nhà chung.' };
      }

      setSyncStatus('syncing');
      setLastError(null);

      try {
        const [fundsRes, catsRes, txRes, goalsRes] = await Promise.all([
          supabase.from('funds').select('*').eq('household_id', h.id).order('created_at'),
          supabase.from('categories').select('*').eq('household_id', h.id).order('created_at'),
          supabase
            .from('transactions')
            .select('*')
            .eq('household_id', h.id)
            .order('tx_date', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase.from('saving_goals').select('*').eq('household_id', h.id).order('created_at'),
        ]);

        const firstErr = fundsRes.error || catsRes.error || txRes.error || goalsRes.error;
        if (firstErr) throw firstErr;

        const funds: FundItem[] = (fundsRes.data ?? []).map((f) => ({
          id: String(f.id),
          name: String(f.name),
          owner: (f.owner === 'wife' || f.owner === 'husband' ? f.owner : 'shared') as FundOwner,
          balance: Number(f.balance ?? 0),
        }));

        const categories: Record<CategoryGroup, CategoryItem[]> = {
          income: [],
          expense: [],
          invest: [],
        };
        (catsRes.data ?? []).forEach((c) => {
          const g = c.group_type as CategoryGroup;
          if (!categories[g]) return;
          const fallback: ColorKey = g === 'income' ? 'emerald' : g === 'invest' ? 'sky' : 'rose';
          categories[g].push({
            id: String(c.id),
            name: String(c.name),
            scope: c.scope === 'Riêng' ? 'Riêng' : 'Chung',
            color: safeColor(c.color, fallback),
            budget: g === 'expense' ? Number(c.budget ?? 0) : undefined,
            active: Boolean(c.active ?? true),
          });
        });

        const transactions: Transaction[] = (txRes.data ?? []).map((t) => ({
          id: String(t.id),
          type: t.type as Transaction['type'],
          investDirection:
            t.type === 'invest'
              ? t.invest_direction === 'out'
                ? 'out'
                : 'in'
              : undefined,
          title: String(t.title),
          category: String(t.category),
          amount: Number(t.amount ?? 0),
          who: t.who === 'Vợ' ? 'Vợ' : 'Chồng',
          wallet: String(t.wallet),
          toWallet: t.to_wallet ? String(t.to_wallet) : undefined,
          date: String(t.tx_date),
          reimburse: Boolean(t.reimburse),
          reimbursed: Boolean(t.reimbursed),
        }));

        const goals: SavingGoal[] = (goalsRes.data ?? []).map((g) => ({
          id: String(g.id),
          name: String(g.name),
          icon: String(g.icon || '🎯'),
          current: Number(g.current_amount ?? 0),
          target: Number(g.target_amount ?? 1),
          color: safeColor(g.color, 'emerald'),
        }));

        onReplaceData({
          familyName: h.name,
          currentUser: h.role,
          funds,
          categories,
          transactions,
          goals,
        });

        setSyncStatus('connected');
        setLastSyncedAt(
          new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        );
        return { ok: true, message: 'Đã tải dữ liệu mới nhất từ Cloud.' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi tải dữ liệu từ Cloud.';
        setSyncStatus('error');
        setLastError(msg);
        return { ok: false, message: msg };
      }
    },
    [household, onReplaceData]
  );

  const pushLocalToCloud = useCallback(async (): Promise<CloudActionResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase || !household || !user) {
      return { ok: false, message: 'Chưa đăng nhập hoặc chưa vào Nhà chung.' };
    }

    setSyncStatus('syncing');
    setLastError(null);

    try {
      // Đồng bộ tên nhà
      await supabase
        .from('households')
        .update({ name: data.familyName })
        .eq('id', household.id);

      // Xóa & ghi lại snapshot hiện tại của Nhà chung
      const [delTx, delGoals, delCats, delFunds] = await Promise.all([
        supabase.from('transactions').delete().eq('household_id', household.id),
        supabase.from('saving_goals').delete().eq('household_id', household.id),
        supabase.from('categories').delete().eq('household_id', household.id),
        supabase.from('funds').delete().eq('household_id', household.id),
      ]);
      const delErr = delTx.error || delGoals.error || delCats.error || delFunds.error;
      if (delErr) throw delErr;

      if (data.funds.length) {
        const { error } = await supabase.from('funds').insert(
          data.funds.map((f) => ({
            household_id: household.id,
            name: f.name,
            owner: f.owner,
            owner_user_id:
              (f.owner === 'wife' && household.role === 'Vợ') ||
              (f.owner === 'husband' && household.role === 'Chồng')
                ? user.id
                : null,
            is_private: false,
            balance: Math.round(f.balance),
          }))
        );
        if (error) throw error;
      }

      const catRows = (['income', 'expense', 'invest'] as CategoryGroup[]).flatMap((g) =>
        data.categories[g].map((c) => ({
          household_id: household.id,
          group_type: g,
          name: c.name,
          scope: c.scope,
          color: c.color,
          budget: g === 'expense' ? Math.round(c.budget ?? 0) : 0,
          active: c.active,
        }))
      );
      if (catRows.length) {
        const { error } = await supabase.from('categories').insert(catRows);
        if (error) throw error;
      }

      if (data.transactions.length) {
        const { error } = await supabase.from('transactions').insert(
          data.transactions.map((t) => ({
            household_id: household.id,
            type: t.type,
            invest_direction: t.type === 'invest' ? t.investDirection ?? 'in' : null,
            title: t.title,
            category: t.category,
            amount: Math.round(t.amount),
            who: t.who,
            wallet: t.wallet,
            to_wallet: t.type === 'transfer' ? t.toWallet ?? null : null,
            tx_date: t.date,
            reimburse: Boolean(t.reimburse),
            reimbursed: Boolean(t.reimbursed),
            is_private: false,
            created_by: user.id,
          }))
        );
        if (error) throw error;
      }

      if (data.goals.length) {
        const { error } = await supabase.from('saving_goals').insert(
          data.goals.map((g) => ({
            household_id: household.id,
            name: g.name,
            icon: g.icon,
            current_amount: Math.round(g.current),
            target_amount: Math.max(1, Math.round(g.target)),
            color: g.color,
          }))
        );
        if (error) throw error;
      }

      setSyncStatus('connected');
      setLastSyncedAt(
        new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      );
      return { ok: true, message: 'Đã đẩy toàn bộ dữ liệu trên máy lên Cloud!' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đẩy dữ liệu lên Cloud.';
      setSyncStatus('error');
      setLastError(msg);
      return { ok: false, message: msg };
    }
  }, [data, household, user]);

  // Khởi tạo phiên đăng nhập & lắng nghe thay đổi auth
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    let unsubscribe: (() => void) | null = null;

    const init = async () => {
      const supabase = await getSupabaseClient();
      if (!supabase || !active) return;
      const { data: sessionData } = await supabase.auth.getSession();
      const nextUser = sessionData.session?.user ?? null;
      if (!active) return;
      setUser(nextUser);
      if (nextUser) {
        const info = await fetchHouseholdForUser(nextUser.id);
        if (!active) return;
        setHousehold(info);
        if (info) setSyncStatus('connected');
      }

      const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
        const u = session?.user ?? null;
        setUser(u);
        if (u) {
          const info = await fetchHouseholdForUser(u.id);
          setHousehold(info);
          setSyncStatus(info ? 'connected' : 'idle');
        } else {
          setHousehold(null);
          setSyncStatus('idle');
        }
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    };
    void init();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [fetchHouseholdForUser]);

  // Đăng ký Supabase Realtime khi đã kết nối Nhà chung
  useEffect(() => {
    if (!isSupabaseConfigured || !household) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;

    const subscribe = async () => {
      const supabase = await getSupabaseClient();
      if (!supabase || cancelled) return;

      const channel = supabase
        .channel(`household-sync-${household.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'transactions', filter: `household_id=eq.${household.id}` },
          () => {
            void pullCloudData(household);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'funds', filter: `household_id=eq.${household.id}` },
          () => {
            void pullCloudData(household);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'categories', filter: `household_id=eq.${household.id}` },
          () => {
            void pullCloudData(household);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'saving_goals', filter: `household_id=eq.${household.id}` },
          () => {
            void pullCloudData(household);
          }
        )
        .subscribe();

      cleanup = () => {
        void supabase.removeChannel(channel);
      };
    };
    void subscribe();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [household, pullCloudData]);

  const signIn = useCallback(async (email: string, password: string): Promise<CloudActionResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase) return { ok: false, message: 'Chưa cấu hình Supabase.' };
    setLastError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setLastError(error.message);
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Đăng nhập thành công!' };
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<CloudActionResult> => {
    const supabase = await getSupabaseClient();
    if (!supabase) return { ok: false, message: 'Chưa cấu hình Supabase.' };
    setLastError(null);
    const { error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) {
      setLastError(error.message);
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      message: 'Đăng ký thành công! Kiểm tra email nếu Supabase bật xác nhận.',
    };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = await getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setHousehold(null);
    setSyncStatus('idle');
    setLastSyncedAt(null);
  }, []);

  const createHousehold = useCallback(
    async (name: string, role: MemberRole): Promise<CloudActionResult> => {
      const supabase = await getSupabaseClient();
      if (!supabase) return { ok: false, message: 'Chưa cấu hình Supabase.' };
      setLastError(null);
      const { data: hData, error } = await supabase.rpc('create_household_with_seed', {
        p_name: name.trim() || data.familyName,
        p_role: role,
      });
      if (error || !hData) {
        const msg = error?.message || 'Không thể tạo Nhà chung.';
        setLastError(msg);
        return { ok: false, message: msg };
      }
      const info: HouseholdInfo = {
        id: String(hData.id),
        name: String(hData.name),
        invite_code: String(hData.invite_code),
        role,
      };
      setHousehold(info);
      setSyncStatus('connected');
      return { ok: true, message: `Đã tạo Nhà chung! Mã mời: ${info.invite_code}` };
    },
    [data.familyName]
  );

  const joinHousehold = useCallback(
    async (code: string, role: MemberRole): Promise<CloudActionResult> => {
      const supabase = await getSupabaseClient();
      if (!supabase) return { ok: false, message: 'Chưa cấu hình Supabase.' };
      setLastError(null);
      const { data: hData, error } = await supabase.rpc('join_household_by_code', {
        p_code: code.trim().toUpperCase(),
        p_role: role,
      });
      if (error || !hData) {
        const msg = error?.message || 'Mã mời không hợp lệ.';
        setLastError(msg);
        return { ok: false, message: msg };
      }
      const info: HouseholdInfo = {
        id: String(hData.id),
        name: String(hData.name),
        invite_code: String(hData.invite_code),
        role,
      };
      setHousehold(info);
      await pullCloudData(info);
      return { ok: true, message: `Đã tham gia "${info.name}" và tải dữ liệu chung!` };
    },
    [pullCloudData]
  );

  return {
    isSupabaseConfigured,
    user,
    household,
    syncStatus,
    lastError,
    lastSyncedAt,
    signIn,
    signUp,
    signOut,
    createHousehold,
    joinHousehold,
    pullCloudData,
    pushLocalToCloud,
  };
}
