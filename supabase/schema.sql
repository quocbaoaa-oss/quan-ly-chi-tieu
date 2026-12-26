-- ============================================================================
-- Nhà Gấu & Mèo — Supabase Schema (Quản lý chi tiêu gia đình 2 vợ chồng)
-- Chạy toàn bộ file này 1 lần trong Supabase SQL Editor.
-- Bao gồm: Tables, Indexes, RLS (hỗ trợ ví/giao dịch riêng tư), RPC & Realtime.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. BẢNG DỮ LIỆU CHÍNH
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('Chồng', 'Vợ')),
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table if not exists public.funds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  owner text not null check (owner in ('shared', 'husband', 'wife')),
  owner_user_id uuid references auth.users(id) on delete set null,
  is_private boolean not null default false,
  balance bigint not null default 0,
  created_at timestamptz not null default now(),
  unique (household_id, name)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  group_type text not null check (group_type in ('income', 'expense', 'invest')),
  name text not null,
  scope text not null default 'Chung' check (scope in ('Chung', 'Riêng')),
  color text not null default 'rose',
  budget bigint not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (household_id, group_type, name)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  type text not null check (type in ('expense', 'income', 'invest', 'transfer')),
  invest_direction text check (invest_direction in ('in', 'out')),
  title text not null,
  category text not null,
  amount bigint not null,
  who text not null check (who in ('Chồng', 'Vợ')),
  wallet text not null,
  to_wallet text,
  tx_date date not null default current_date,
  reimburse boolean not null default false,
  reimbursed boolean not null default false,
  is_private boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.saving_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  icon text not null default '🎯',
  current_amount bigint not null default 0,
  target_amount bigint not null check (target_amount > 0),
  color text not null default 'emerald',
  created_at timestamptz not null default now()
);

-- 2. INDEXES TỐI ƯU TRUY VẤN
create index if not exists idx_tx_household_date on public.transactions (household_id, tx_date desc, created_at desc);
create index if not exists idx_funds_household on public.funds (household_id);
create index if not exists idx_categories_household on public.categories (household_id, group_type);
create index if not exists idx_goals_household on public.saving_goals (household_id);
create index if not exists idx_members_user on public.household_members (user_id);

-- 3. HÀM KIỂM TRA THÀNH VIÊN NHÀ CHUNG (DÙNG TRONG RLS)
create or replace function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members m
    where m.household_id = hid
      and m.user_id = auth.uid()
  );
$$;

-- 4. BẬT ROW LEVEL SECURITY (RLS)
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.funds enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.saving_goals enable row level security;

-- households
drop policy if exists "households_select_member" on public.households;
create policy "households_select_member" on public.households
  for select using (public.is_household_member(id));

drop policy if exists "households_update_member" on public.households;
create policy "households_update_member" on public.households
  for update using (public.is_household_member(id));

-- household_members
drop policy if exists "members_select_same_household" on public.household_members;
create policy "members_select_same_household" on public.household_members
  for select using (public.is_household_member(household_id));

drop policy if exists "members_update_self" on public.household_members;
create policy "members_update_self" on public.household_members
  for update using (user_id = auth.uid());

-- funds (hỗ trợ is_private)
drop policy if exists "funds_select" on public.funds;
create policy "funds_select" on public.funds
  for select using (
    public.is_household_member(household_id)
    and (not is_private or owner_user_id = auth.uid())
  );

drop policy if exists "funds_write" on public.funds;
create policy "funds_write" on public.funds
  for all using (
    public.is_household_member(household_id)
    and (not is_private or owner_user_id = auth.uid())
  ) with check (
    public.is_household_member(household_id)
    and (not is_private or owner_user_id = auth.uid())
  );

-- categories
drop policy if exists "categories_all_member" on public.categories;
create policy "categories_all_member" on public.categories
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- transactions (hỗ trợ is_private)
drop policy if exists "transactions_select" on public.transactions;
create policy "transactions_select" on public.transactions
  for select using (
    public.is_household_member(household_id)
    and (not is_private or created_by = auth.uid())
  );

drop policy if exists "transactions_write" on public.transactions;
create policy "transactions_write" on public.transactions
  for all using (
    public.is_household_member(household_id)
    and (not is_private or created_by = auth.uid())
  ) with check (
    public.is_household_member(household_id)
    and (not is_private or created_by = auth.uid())
  );

-- saving_goals
drop policy if exists "goals_all_member" on public.saving_goals;
create policy "goals_all_member" on public.saving_goals
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- 5. RPC: TẠO NHÀ CHUNG + MÃ MỜI 6 KÝ TỰ + SEED DỮ LIỆU MẶC ĐỊNH
create or replace function public.create_household_with_seed(
  p_name text,
  p_role text default 'Chồng'
)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text := case when p_role = 'Vợ' then 'Vợ' else 'Chồng' end;
  v_code text;
  v_household public.households;
begin
  if v_user_id is null then
    raise exception 'Chưa đăng nhập';
  end if;

  -- Sinh mã mời 6 ký tự in hoa không trùng
  loop
    v_code := upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
    exit when not exists (select 1 from public.households where invite_code = v_code);
  end loop;

  insert into public.households (name, invite_code, created_by)
  values (coalesce(nullif(trim(p_name), ''), 'Nhà của mình'), v_code, v_user_id)
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_user_id, v_role);

  -- Seed 4 quỹ mặc định
  insert into public.funds (household_id, name, owner, owner_user_id, is_private, balance)
  values
    (v_household.id, 'Quỹ chung', 'shared', null, false, 0),
    (v_household.id, 'Ví riêng Chồng', 'husband', case when v_role = 'Chồng' then v_user_id else null end, false, 0),
    (v_household.id, 'Ví riêng Vợ', 'wife', case when v_role = 'Vợ' then v_user_id else null end, false, 0),
    (v_household.id, 'Quỹ dự phòng', 'shared', null, false, 0);

  -- Seed danh mục Thu / Chi / Đầu tư
  insert into public.categories (household_id, group_type, name, scope, color, budget, active)
  values
    (v_household.id, 'income', 'Lương Chồng', 'Chung', 'emerald', 0, true),
    (v_household.id, 'income', 'Lương Vợ', 'Chung', 'teal', 0, true),
    (v_household.id, 'income', 'Thưởng', 'Riêng', 'amber', 0, true),
    (v_household.id, 'income', 'Thu nhập thụ động', 'Chung', 'sky', 0, true),
    (v_household.id, 'income', 'Thu khác', 'Chung', 'indigo', 0, true),
    (v_household.id, 'expense', 'Ăn uống', 'Chung', 'amber', 3000000, true),
    (v_household.id, 'expense', 'Đi chợ', 'Chung', 'emerald', 5000000, true),
    (v_household.id, 'expense', 'Hóa đơn', 'Chung', 'rose', 10000000, true),
    (v_household.id, 'expense', 'Di chuyển', 'Chung', 'sky', 2000000, true),
    (v_household.id, 'expense', 'Con cái', 'Chung', 'indigo', 4000000, true),
    (v_household.id, 'expense', 'Cá nhân', 'Riêng', 'teal', 1500000, true),
    (v_household.id, 'invest', 'Tiết kiệm có kỳ hạn', 'Chung', 'sky', 0, true),
    (v_household.id, 'invest', 'Chứng khoán / ETF', 'Chung', 'indigo', 0, true),
    (v_household.id, 'invest', 'Vàng tích lũy', 'Chung', 'amber', 0, true),
    (v_household.id, 'invest', 'Quỹ mở', 'Riêng', 'teal', 0, true);

  return v_household;
end;
$$;

-- 6. RPC: THAM GIA NHÀ CHUNG BẰNG MÃ MỜI 6 KÝ TỰ
create or replace function public.join_household_by_code(
  p_code text,
  p_role text default 'Vợ'
)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text := case when p_role = 'Chồng' then 'Chồng' else 'Vợ' end;
  v_household public.households;
begin
  if v_user_id is null then
    raise exception 'Chưa đăng nhập';
  end if;

  select * into v_household
  from public.households
  where invite_code = upper(trim(p_code))
  limit 1;

  if v_household.id is null then
    raise exception 'Mã mời không tồn tại hoặc đã sai';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_user_id, v_role)
  on conflict (household_id, user_id) do update set role = excluded.role;

  -- Gán owner_user_id cho ví riêng tương ứng nếu chưa gán
  update public.funds
  set owner_user_id = v_user_id
  where household_id = v_household.id
    and owner = (case when v_role = 'Vợ' then 'wife' else 'husband' end)
    and owner_user_id is null;

  return v_household;
end;
$$;

-- 7. BẬT REALTIME CHO CÁC BẢNG ĐỒNG BỘ 2 MÁY
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'transactions'
  ) then
    alter publication supabase_realtime add table public.transactions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'funds'
  ) then
    alter publication supabase_realtime add table public.funds;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'categories'
  ) then
    alter publication supabase_realtime add table public.categories;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'saving_goals'
  ) then
    alter publication supabase_realtime add table public.saving_goals;
  end if;
end $$;
