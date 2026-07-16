-- ============================================================================
-- MR. KAMOTE CHIPS — Supabase mirror schema
-- ----------------------------------------------------------------------------
-- Run this once in the Supabase SQL editor (Dashboard → SQL → New query).
-- The desktop app pushes rows here with its service key; the future investor
-- website reads through the views at the bottom.
--
-- Conventions mirrored from the desktop SQLite schema:
--   • id: client-generated UUID (text)
--   • created_at / updated_at: ISO-8601 text timestamps (LWW by updated_at)
--   • deleted: soft-delete tombstone (0/1)
--   • money: bigint centavos; shares: int basis points
-- ============================================================================

-- ---------------------------------------------------------------- tables

create table if not exists app_settings (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  key text not null unique,
  value text not null
);

create table if not exists products (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  base text not null,
  flavor text not null,
  pack_size text not null,
  barcode text,
  cost_centavos bigint not null default 0,
  price_centavos bigint not null default 0,
  active integer not null default 1,
  image_path text
);

create table if not exists raw_materials (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  category text not null,
  unit text not null,
  stock_qty double precision not null default 0,
  unit_cost_centavos bigint not null default 0,
  reorder_level double precision not null default 0
);

create table if not exists production_batches (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  batch_no text not null,
  product_id text not null,
  qty_produced integer not null,
  qty_remaining integer not null,
  production_date text not null,
  expiry_date text,
  batch_cost_centavos bigint not null default 0,
  cost_per_unit_centavos bigint not null default 0,
  notes text
);

create table if not exists batch_materials (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  batch_id text not null,
  raw_material_id text not null,
  qty_used double precision not null,
  unit_cost_centavos bigint not null default 0,
  line_cost_centavos bigint not null default 0
);

create table if not exists stock_movements (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  type text not null,
  item_type text not null,
  product_id text,
  raw_material_id text,
  batch_id text,
  qty double precision not null,
  direction integer not null,
  unit_cost_centavos bigint,
  reason text,
  ref_type text,
  ref_id text,
  movement_date text not null,
  "user" text not null default 'owner'
);

create table if not exists clients (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  contact text,
  address text,
  notes text
);

create table if not exists orders (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  order_no text not null,
  client_id text not null,
  status text not null default 'draft',
  order_date text not null,
  notes text
);

create table if not exists order_items (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  order_id text not null,
  product_id text not null,
  qty integer not null,
  unit_price_centavos bigint not null,
  line_total_centavos bigint not null
);

create table if not exists deliveries (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  delivery_no text not null,
  client_id text not null,
  order_id text,
  sale_id text,
  delivery_date text not null,
  status text not null default 'pending',
  notes text
);

create table if not exists delivery_items (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  delivery_id text not null,
  product_id text not null,
  qty integer not null,
  unit_price_centavos bigint not null,
  line_total_centavos bigint not null
);

create table if not exists sales (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  sale_no text not null,
  channel text not null,
  client_id text,
  delivery_id text,
  sale_date text not null,
  total_centavos bigint not null default 0,
  cogs_centavos bigint not null default 0,
  payment_status text not null default 'paid',
  notes text
);

create table if not exists sale_items (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  sale_id text not null,
  product_id text not null,
  qty integer not null,
  unit_price_centavos bigint not null,
  line_total_centavos bigint not null,
  cogs_centavos bigint not null default 0
);

create table if not exists payments (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  client_id text,
  sale_id text,
  amount_centavos bigint not null,
  method text not null default 'cash',
  payment_date text not null,
  notes text
);

create table if not exists expense_categories (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  grp text not null,
  is_cogs integer not null default 0,
  sort_order integer not null default 0
);

create table if not exists expenses (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  category_id text not null,
  description text not null,
  expense_date text not null,
  amount_centavos bigint not null,
  vendor text,
  notes text
);

create table if not exists investor_tiers (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  tier_no integer not null,
  name text not null,
  min_investment_centavos bigint not null,
  equity_bps integer not null,
  term_months integer,
  perks text,
  description text
);

create table if not exists investors (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  contact text,
  tier_id text not null,
  equity_bps integer not null,
  join_date text not null,
  term_start text not null,
  term_end text,
  status text not null default 'active',
  notes text,
  image_path text,
  -- Set by you in Supabase when an investor gets a website login:
  auth_user_id uuid
);

create table if not exists investments (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  investor_id text not null,
  amount_centavos bigint not null,
  invest_date text not null,
  notes text
);

create table if not exists distribution_runs (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  month text not null,
  net_profit_centavos bigint not null,
  mangyan_bps integer not null default 500,
  reserve_bps integer not null default 500,
  status text not null default 'draft',
  notes text
);

create table if not exists profit_distributions (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  run_id text not null,
  party_type text not null,
  investor_id text,
  share_bps integer not null,
  amount_centavos bigint not null,
  paid integer not null default 0,
  paid_date text,
  notes text
);

create table if not exists workers (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  name text not null,
  role text,
  rate_centavos bigint not null default 0,
  rate_type text not null default 'daily',        -- daily | monthly
  employment_type text not null default 'fulltime', -- fulltime | parttime
  active integer not null default 1,
  image_path text
);

create table if not exists payroll_entries (
  id text primary key,
  created_at text not null,
  updated_at text not null,
  deleted integer not null default 0,
  worker_id text not null,
  pay_date text not null,
  period_label text,
  amount_centavos bigint not null,
  expense_id text,
  notes text
);

create index if not exists idx_sales_date on sales (sale_date);
create index if not exists idx_expenses_date on expenses (expense_date);
create index if not exists idx_pd_run on profit_distributions (run_id);
create index if not exists idx_pd_investor on profit_distributions (investor_id);

-- ---------------------------------------------------------------- RLS
-- The desktop app syncs with the service_role key (bypasses RLS).
-- Anonymous/website users can ONLY read through the views below, plus the
-- per-investor policies for logged-in investors.

alter table app_settings enable row level security;
alter table products enable row level security;
alter table raw_materials enable row level security;
alter table production_batches enable row level security;
alter table batch_materials enable row level security;
alter table stock_movements enable row level security;
alter table clients enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table deliveries enable row level security;
alter table delivery_items enable row level security;
alter table sales enable row level security;
alter table sale_items enable row level security;
alter table payments enable row level security;
alter table expense_categories enable row level security;
alter table expenses enable row level security;
alter table investor_tiers enable row level security;
alter table investors enable row level security;
alter table investments enable row level security;
alter table distribution_runs enable row level security;
alter table profit_distributions enable row level security;
alter table workers enable row level security;
alter table payroll_entries enable row level security;

-- Logged-in investors can see ONLY their own rows.
create policy "investor reads own profile" on investors
  for select to authenticated
  using (auth_user_id = auth.uid() and deleted = 0);

create policy "investor reads own investments" on investments
  for select to authenticated
  using (
    deleted = 0 and exists (
      select 1 from investors i
      where i.id = investments.investor_id and i.auth_user_id = auth.uid() and i.deleted = 0
    )
  );

create policy "investor reads own distributions" on profit_distributions
  for select to authenticated
  using (
    deleted = 0 and exists (
      select 1 from investors i
      where i.id = profit_distributions.investor_id and i.auth_user_id = auth.uid() and i.deleted = 0
    )
  );

create policy "authenticated read finalized runs" on distribution_runs
  for select to authenticated
  using (deleted = 0 and status = 'final');

create policy "anyone reads tiers" on investor_tiers
  for select to anon, authenticated
  using (deleted = 0);

-- ---------------------------------------------------------------- views
-- Public, aggregate-only "transparent data" for the website. These are
-- SECURITY DEFINER (the default for views made by the table owner), so they
-- can read the tables while anon users cannot — expose ONLY aggregates here.

create or replace view v_public_business_performance as
with sales_m as (
  select
    substr(sale_date, 1, 7)  as month,
    sum(total_centavos)      as revenue_centavos,
    sum(cogs_centavos)       as cogs_centavos
  from sales
  where deleted = 0
  group by substr(sale_date, 1, 7)
),
opex_m as (
  select
    substr(e.expense_date, 1, 7)          as month,
    coalesce(sum(e.amount_centavos), 0)   as opex_centavos
  from expenses e
  join expense_categories c on c.id = e.category_id
  where e.deleted = 0 and c.is_cogs = 0
  group by substr(e.expense_date, 1, 7)
)
select
  s.month,
  s.revenue_centavos,
  s.cogs_centavos,
  s.revenue_centavos - s.cogs_centavos                                  as gross_profit_centavos,
  coalesce(o.opex_centavos, 0)                                          as opex_centavos,
  s.revenue_centavos - s.cogs_centavos - coalesce(o.opex_centavos, 0)   as net_profit_centavos
from sales_m s
left join opex_m o on o.month = s.month
order by s.month;

create or replace view v_public_investment_tiers as
select tier_no, name, min_investment_centavos, equity_bps, term_months, perks, description
from investor_tiers
where deleted = 0
order by tier_no;

create or replace view v_public_mangyan_fund as
select
  r.month,
  pd.amount_centavos                                             as month_centavos,
  sum(pd.amount_centavos) over (order by r.month)                as cumulative_centavos
from profit_distributions pd
join distribution_runs r on r.id = pd.run_id
where pd.deleted = 0 and r.deleted = 0 and pd.party_type = 'mangyan_fund'
order by r.month;

-- Per-investor view for the logged-in investor (RLS applies via security_invoker).
create or replace view v_my_holdings
with (security_invoker = true) as
select
  i.id                                       as investor_id,
  i.name,
  t.name                                     as tier_name,
  i.equity_bps,
  i.term_start,
  i.term_end,
  i.status,
  (select coalesce(sum(v.amount_centavos), 0) from investments v
    where v.investor_id = i.id and v.deleted = 0)                 as invested_centavos,
  (select coalesce(sum(pd.amount_centavos), 0) from profit_distributions pd
    where pd.investor_id = i.id and pd.deleted = 0)               as distributed_centavos
from investors i
join investor_tiers t on t.id = i.tier_id
where i.deleted = 0;

grant select on v_public_business_performance to anon, authenticated;
grant select on v_public_investment_tiers to anon, authenticated;
grant select on v_public_mangyan_fund to anon, authenticated;
grant select on v_my_holdings to authenticated;
