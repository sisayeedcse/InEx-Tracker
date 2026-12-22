-- ============================================================================
-- InEx Tracker — Production Multi-Tenant PostgreSQL Schema for Supabase
-- Features:
--   * Strict Row Level Security (RLS) with (select auth.uid()) optimization
--   * Atomic, deadlock-free SECURITY INVOKER RPCs with FOR UPDATE locks
--   * Exact NUMERIC(14,2) monetary precision (no floating-point drift)
--   * Linked transfers (never inflate income/expense analytics)
--   * Per-user currencies, categories, planned cost conversions
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Helper trigger for updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Profiles (per-user preferences & exchange rates)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  base_currency text not null default 'BDT'
    check (base_currency in ('BDT', 'USD', 'EUR', 'GBP', 'INR')),
  usd_to_bdt_rate numeric(12, 4) not null default 120.0000
    check (usd_to_bdt_rate > 0),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile whenever a user signs up via Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Accounts (Wallets: Bank, MFS, Card, Cash, Freelance USD, etc.)
--    Balances are stored in the user's base currency (BDT) for exact net worth.
--    Accounts tagged with currency = 'USD' also display live USD conversions.
-- ----------------------------------------------------------------------------
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null
    check (char_length(trim(name)) between 1 and 100),
  account_type text not null default 'bank'
    check (account_type in ('cash', 'mobile_wallet', 'bank', 'card', 'freelance', 'savings', 'other')),
  currency text not null default 'BDT'
    check (currency in ('BDT', 'USD', 'EUR', 'GBP', 'INR')),
  balance numeric(14, 2) not null default 0.00
    check (balance >= 0),
  color text not null default '#4f46e5',
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists accounts_user_id_idx
  on public.accounts (user_id);

create unique index if not exists accounts_user_lower_name_uidx
  on public.accounts (user_id, lower(trim(name)))
  where not is_archived;

drop trigger if exists accounts_set_updated_at on public.accounts;
create trigger accounts_set_updated_at
  before update on public.accounts
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Transactions (Income, Expense, and Linked Transfers)
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  kind text not null
    check (kind in ('income', 'expense', 'transfer')),
  direction text not null
    check (direction in ('in', 'out')),
  amount numeric(14, 2) not null
    check (amount > 0),
  original_amount numeric(14, 2)
    check (original_amount is null or original_amount > 0),
  original_currency text
    check (original_currency is null or original_currency in ('BDT', 'USD', 'EUR', 'GBP', 'INR')),
  category text not null default 'General'
    check (char_length(trim(category)) between 1 and 60),
  note text,
  transfer_group_id uuid,
  counterparty_account_id uuid references public.accounts (id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_kind_direction_check check (
    (kind = 'income' and direction = 'in') or
    (kind = 'expense' and direction = 'out') or
    (kind = 'transfer')
  )
);

create index if not exists transactions_user_occurred_idx
  on public.transactions (user_id, occurred_at desc);

create index if not exists transactions_user_account_occurred_idx
  on public.transactions (user_id, account_id, occurred_at desc);

create index if not exists transactions_account_id_idx
  on public.transactions (account_id);

create index if not exists transactions_counterparty_account_id_idx
  on public.transactions (counterparty_account_id)
  where counterparty_account_id is not null;

create index if not exists transactions_transfer_group_idx
  on public.transactions (transfer_group_id)
  where transfer_group_id is not null;

create index if not exists transactions_user_kind_occurred_idx
  on public.transactions (user_id, kind, occurred_at desc);

drop trigger if exists transactions_set_updated_at on public.transactions;
create trigger transactions_set_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Cost Estimations (Planned / Upcoming Expenses)
--    account_id = NULL means "Overall / All Accounts" (replaces virtual Main row)
-- ----------------------------------------------------------------------------
create table if not exists public.cost_estimations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid references public.accounts (id) on delete set null,
  amount numeric(14, 2) not null
    check (amount > 0),
  category text not null default 'Planned'
    check (char_length(trim(category)) between 1 and 60),
  description text not null
    check (char_length(trim(description)) between 1 and 500),
  status text not null default 'planned'
    check (status in ('planned', 'paid')),
  paid_transaction_id uuid references public.transactions (id) on delete set null,
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cost_estimations_user_status_idx
  on public.cost_estimations (user_id, status, created_at desc);

create index if not exists cost_estimations_account_id_idx
  on public.cost_estimations (account_id)
  where account_id is not null;

create index if not exists cost_estimations_paid_tx_idx
  on public.cost_estimations (paid_transaction_id)
  where paid_transaction_id is not null;

drop trigger if exists cost_estimations_set_updated_at on public.cost_estimations;
create trigger cost_estimations_set_updated_at
  before update on public.cost_estimations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Explicit Least-Privilege Grants & Row Level Security (RLS)
-- ----------------------------------------------------------------------------
revoke all on public.profiles, public.accounts, public.transactions, public.cost_estimations from public, anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.cost_estimations to authenticated;

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.cost_estimations enable row level security;

-- Profiles policies
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Accounts policies
drop policy if exists "accounts_select_own" on public.accounts;
create policy "accounts_select_own" on public.accounts
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "accounts_insert_own" on public.accounts;
create policy "accounts_insert_own" on public.accounts
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "accounts_update_own" on public.accounts;
create policy "accounts_update_own" on public.accounts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "accounts_delete_own" on public.accounts;
create policy "accounts_delete_own" on public.accounts
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Transactions policies
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Cost Estimations policies
drop policy if exists "cost_estimations_select_own" on public.cost_estimations;
create policy "cost_estimations_select_own" on public.cost_estimations
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "cost_estimations_insert_own" on public.cost_estimations;
create policy "cost_estimations_insert_own" on public.cost_estimations
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "cost_estimations_update_own" on public.cost_estimations;
create policy "cost_estimations_update_own" on public.cost_estimations
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "cost_estimations_delete_own" on public.cost_estimations;
create policy "cost_estimations_delete_own" on public.cost_estimations
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 7. Atomic SECURITY INVOKER RPC Functions (Strictly obey RLS + Row Locks)
-- ----------------------------------------------------------------------------

-- 7a. Record Income or Expense atomically
create or replace function public.record_transaction(
  p_account_id uuid,
  p_kind text,
  p_amount numeric,
  p_category text default 'General',
  p_note text default null,
  p_occurred_at timestamptz default now(),
  p_original_amount numeric default null,
  p_original_currency text default null
)
returns public.transactions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_account public.accounts;
  v_tx public.transactions;
  v_direction text;
  v_rounded numeric(14, 2) := round(p_amount, 2);
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_kind not in ('income', 'expense') then
    raise exception 'Invalid transaction kind: %', p_kind;
  end if;

  if v_rounded is null or v_rounded <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  select * into v_account
  from public.accounts
  where id = p_account_id and user_id = v_uid and not is_archived
  for update;

  if not found then
    raise exception 'Account not found';
  end if;

  if p_kind = 'expense' and v_account.balance < v_rounded then
    raise exception 'Insufficient balance in % (available: %, required: %)',
      v_account.name, v_account.balance, v_rounded;
  end if;

  v_direction := case when p_kind = 'income' then 'in' else 'out' end;

  update public.accounts
  set balance = case
      when p_kind = 'income' then balance + v_rounded
      else balance - v_rounded
    end
  where id = v_account.id;

  insert into public.transactions (
    user_id, account_id, kind, direction, amount,
    original_amount, original_currency, category, note, occurred_at
  )
  values (
    v_uid,
    v_account.id,
    p_kind,
    v_direction,
    v_rounded,
    p_original_amount,
    p_original_currency,
    coalesce(nullif(trim(p_category), ''), 'General'),
    nullif(trim(p_note), ''),
    coalesce(p_occurred_at, now())
  )
  returning * into v_tx;

  return v_tx;
end;
$$;

-- 7b. Update an existing Income or Expense atomically (recomputes balance delta)
create or replace function public.update_transaction_atomic(
  p_transaction_id uuid,
  p_account_id uuid,
  p_kind text,
  p_amount numeric,
  p_category text default 'General',
  p_note text default null,
  p_occurred_at timestamptz default null
)
returns public.transactions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.transactions;
  v_old_acc public.accounts;
  v_new_acc public.accounts;
  v_updated public.transactions;
  v_rounded numeric(14, 2) := round(p_amount, 2);
  v_direction text;
  v_reverted_balance numeric(14, 2);
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_kind not in ('income', 'expense') then
    raise exception 'Only income or expense transactions can be edited directly';
  end if;

  if v_rounded is null or v_rounded <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  select * into v_old
  from public.transactions
  where id = p_transaction_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_old.kind = 'transfer' then
    raise exception 'Transfers cannot be edited in place; delete and re-create the transfer instead';
  end if;

  -- Lock accounts in deterministic UUID order to avoid deadlocks
  if v_old.account_id = p_account_id then
    select * into v_old_acc
    from public.accounts
    where id = v_old.account_id and user_id = v_uid
    for update;

    if not found then
      raise exception 'Account not found';
    end if;

    v_reverted_balance := case
      when v_old.kind = 'income' then v_old_acc.balance - v_old.amount
      else v_old_acc.balance + v_old.amount
    end;

    if p_kind = 'expense' and v_reverted_balance < v_rounded then
      raise exception 'Insufficient balance in % for updated amount', v_old_acc.name;
    end if;

    if p_kind = 'income' and v_reverted_balance + v_rounded < 0 then
      raise exception 'Balance cannot become negative';
    end if;

    update public.accounts
    set balance = case
        when p_kind = 'income' then v_reverted_balance + v_rounded
        else v_reverted_balance - v_rounded
      end
    where id = v_old_acc.id;
  else
    -- Lock both accounts in deterministic UUID order
    if v_old.account_id < p_account_id then
      select * into v_old_acc from public.accounts where id = v_old.account_id and user_id = v_uid for update;
      select * into v_new_acc from public.accounts where id = p_account_id and user_id = v_uid and not is_archived for update;
    else
      select * into v_new_acc from public.accounts where id = p_account_id and user_id = v_uid and not is_archived for update;
      select * into v_old_acc from public.accounts where id = v_old.account_id and user_id = v_uid for update;
    end if;

    if v_old_acc.id is null or v_new_acc.id is null then
      raise exception 'Source or destination account not found';
    end if;

    v_reverted_balance := case
      when v_old.kind = 'income' then v_old_acc.balance - v_old.amount
      else v_old_acc.balance + v_old.amount
    end;

    if v_reverted_balance < 0 then
      raise exception 'Cannot move income from % because balance would become negative', v_old_acc.name;
    end if;

    if p_kind = 'expense' and v_new_acc.balance < v_rounded then
      raise exception 'Insufficient balance in %', v_new_acc.name;
    end if;

    update public.accounts set balance = v_reverted_balance where id = v_old_acc.id;
    update public.accounts
    set balance = case
        when p_kind = 'income' then balance + v_rounded
        else balance - v_rounded
      end
    where id = v_new_acc.id;
  end if;

  v_direction := case when p_kind = 'income' then 'in' else 'out' end;

  update public.transactions
  set
    account_id = p_account_id,
    kind = p_kind,
    direction = v_direction,
    amount = v_rounded,
    category = coalesce(nullif(trim(p_category), ''), v_old.category),
    note = nullif(trim(p_note), ''),
    occurred_at = coalesce(p_occurred_at, v_old.occurred_at)
  where id = v_old.id
  returning * into v_updated;

  return v_updated;
end;
$$;

-- 7c. Record Linked Transfer atomically (deadlock-free lock order)
create or replace function public.record_transfer(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_note text default null,
  p_occurred_at timestamptz default now()
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_from public.accounts;
  v_to public.accounts;
  v_rounded numeric(14, 2) := round(p_amount, 2);
  v_group_id uuid := gen_random_uuid();
  v_ts timestamptz := coalesce(p_occurred_at, now());
  v_clean_note text := nullif(trim(p_note), '');
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_from_account_id = p_to_account_id then
    raise exception 'Cannot transfer to the same account';
  end if;

  if v_rounded is null or v_rounded <= 0 then
    raise exception 'Transfer amount must be greater than zero';
  end if;

  if p_from_account_id < p_to_account_id then
    select * into v_from from public.accounts where id = p_from_account_id and user_id = v_uid and not is_archived for update;
    select * into v_to from public.accounts where id = p_to_account_id and user_id = v_uid and not is_archived for update;
  else
    select * into v_to from public.accounts where id = p_to_account_id and user_id = v_uid and not is_archived for update;
    select * into v_from from public.accounts where id = p_from_account_id and user_id = v_uid and not is_archived for update;
  end if;

  if v_from.id is null or v_to.id is null then
    raise exception 'One or both accounts were not found';
  end if;

  if v_from.balance < v_rounded then
    raise exception 'Insufficient balance in % (available: %, required: %)',
      v_from.name, v_from.balance, v_rounded;
  end if;

  update public.accounts set balance = balance - v_rounded where id = v_from.id;
  update public.accounts set balance = balance + v_rounded where id = v_to.id;

  insert into public.transactions (
    user_id, account_id, kind, direction, amount, category,
    note, transfer_group_id, counterparty_account_id, occurred_at
  )
  values
    (
      v_uid, v_from.id, 'transfer', 'out', v_rounded, 'Transfer',
      coalesce(v_clean_note, 'Transfer to ' || v_to.name),
      v_group_id, v_to.id, v_ts
    ),
    (
      v_uid, v_to.id, 'transfer', 'in', v_rounded, 'Transfer',
      coalesce(v_clean_note, 'Transfer from ' || v_from.name),
      v_group_id, v_from.id, v_ts
    );

  return v_group_id;
end;
$$;

-- 7d. Delete Transaction (or both legs of a Linked Transfer) atomically
create or replace function public.delete_transaction_atomic(
  p_transaction_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tx public.transactions;
  v_leg record;
  v_acc public.accounts;
  v_next_balance numeric(14, 2);
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_tx
  from public.transactions
  where id = p_transaction_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Transaction not found';
  end if;

  if v_tx.kind = 'transfer' and v_tx.transfer_group_id is not null then
    -- Reverse all legs in deterministic account_id order
    for v_leg in
      select *
      from public.transactions
      where transfer_group_id = v_tx.transfer_group_id and user_id = v_uid
      order by account_id
      for update
    loop
      select * into v_acc
      from public.accounts
      where id = v_leg.account_id and user_id = v_uid
      for update;

      if found then
        v_next_balance := case
          when v_leg.direction = 'in' then v_acc.balance - v_leg.amount
          else v_acc.balance + v_leg.amount
        end;

        if v_next_balance < 0 then
          raise exception 'Cannot reverse transfer: balance in % would become negative', v_acc.name;
        end if;

        update public.accounts set balance = v_next_balance where id = v_acc.id;
      end if;
    end loop;

    delete from public.transactions
    where transfer_group_id = v_tx.transfer_group_id and user_id = v_uid;
  else
    select * into v_acc
    from public.accounts
    where id = v_tx.account_id and user_id = v_uid
    for update;

    if found then
      v_next_balance := case
        when v_tx.direction = 'in' then v_acc.balance - v_tx.amount
        else v_acc.balance + v_tx.amount
      end;

      if v_next_balance < 0 then
        raise exception 'Cannot delete income: balance in % would become negative', v_acc.name;
      end if;

      update public.accounts set balance = v_next_balance where id = v_acc.id;
    end if;

    delete from public.transactions where id = v_tx.id and user_id = v_uid;
  end if;
end;
$$;

-- 7e. Convert a Planned Cost Estimation into a real Paid Expense atomically
create or replace function public.convert_estimation_to_transaction(
  p_estimation_id uuid,
  p_account_id uuid
)
returns public.transactions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_est public.cost_estimations;
  v_tx public.transactions;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_est
  from public.cost_estimations
  where id = p_estimation_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Cost estimation not found';
  end if;

  if v_est.status = 'paid' then
    raise exception 'This cost estimation has already been marked as paid';
  end if;

  select * into v_tx
  from public.record_transaction(
    p_account_id,
    'expense',
    v_est.amount,
    v_est.category,
    v_est.description,
    now(),
    null,
    null
  );

  update public.cost_estimations
  set
    status = 'paid',
    account_id = p_account_id,
    paid_transaction_id = v_tx.id
  where id = v_est.id;

  return v_tx;
end;
$$;

-- 7f. Single-query monthly cashflow series (excludes internal transfers!)
create or replace function public.get_monthly_cashflow(
  p_months integer default 6
)
returns table (
  month_start date,
  month_label text,
  income numeric,
  expense numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select generate_series(
      date_trunc('month', now()) - ((greatest(p_months, 1) - 1) || ' months')::interval,
      date_trunc('month', now()),
      interval '1 month'
    )::date as m_start
  ),
  agg as (
    select
      date_trunc('month', t.occurred_at)::date as m_start,
      coalesce(sum(case when t.kind = 'income' then t.amount else 0 end), 0)::numeric(14,2) as inc,
      coalesce(sum(case when t.kind = 'expense' then t.amount else 0 end), 0)::numeric(14,2) as exp
    from public.transactions t
    where t.user_id = (select auth.uid())
      and t.kind in ('income', 'expense')
      and t.occurred_at >= date_trunc('month', now()) - ((greatest(p_months, 1) - 1) || ' months')::interval
    group by 1
  )
  select
    m.m_start as month_start,
    to_char(m.m_start, 'Mon YY') as month_label,
    coalesce(a.inc, 0)::numeric(14,2) as income,
    coalesce(a.exp, 0)::numeric(14,2) as expense
  from months m
  left join agg a on a.m_start = m.m_start
  order by m.m_start asc;
$$;

revoke execute on function
  public.record_transaction(uuid, text, numeric, text, text, timestamptz, numeric, text),
  public.update_transaction_atomic(uuid, uuid, text, numeric, text, text, timestamptz),
  public.record_transfer(uuid, uuid, numeric, text, timestamptz),
  public.delete_transaction_atomic(uuid),
  public.convert_estimation_to_transaction(uuid, uuid),
  public.get_monthly_cashflow(integer)
from public, anon;

grant execute on function
  public.record_transaction(uuid, text, numeric, text, text, timestamptz, numeric, text),
  public.update_transaction_atomic(uuid, uuid, text, numeric, text, text, timestamptz),
  public.record_transfer(uuid, uuid, numeric, text, timestamptz),
  public.delete_transaction_atomic(uuid),
  public.convert_estimation_to_transaction(uuid, uuid),
  public.get_monthly_cashflow(integer)
to authenticated;
