-- 0002_plans_prices_offers.sql
-- Phase 1, session 1.3: subscription types, menu items, plans, prices and offers, all as data.
-- Principles (AGENTS.md rules 5, 7 and 12; docs/04-policy-decisions.md P7, P8):
--   * money is whole paise (integers)
--   * prices are never changed or deleted: a new price is a new row with a later start
--   * deny by default: signed-in users may read what is on sale; only the owner sees unpublished
--     prices, inactive rows and offers; all writes go through server code (service role)
--   * these tables are shared by all outlets, so they carry no outlet_id
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- What a customer subscribes to, for example "Drink" or "Fruit bowl".
create table public.subscription_types (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  description  text,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- The menu. price_paise is the walk-in price; a plan's price ceiling is compared with it.
-- ingredients is only what the public menu already shows, never recipe quantities.
create table public.menu_items (
  id           uuid primary key default gen_random_uuid(),
  category     text not null,
  name         text not null,
  ingredients  text,
  price_paise  integer not null check (price_paise > 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint menu_items_name_unique unique (category, name)
);

-- Which menu items belong to which subscription type.
create table public.subscription_type_items (
  subscription_type_id  uuid not null references public.subscription_types (id),
  menu_item_id          uuid not null references public.menu_items (id),
  created_at            timestamptz not null default now(),
  primary key (subscription_type_id, menu_item_id)
);

create index subscription_type_items_item_idx on public.subscription_type_items (menu_item_id);

-- A plan = subscription type + length + optional price ceiling for the items it covers.
create table public.plans (
  id                    uuid primary key default gen_random_uuid(),
  subscription_type_id  uuid not null references public.subscription_types (id),
  name                  text not null unique,
  duration_code         text not null check (duration_code in ('weekly', 'half_monthly', 'monthly')),
  servings              integer not null check (servings > 0),
  max_item_price_paise  integer check (max_item_price_paise > 0),  -- null = no ceiling
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index plans_type_idx on public.plans (subscription_type_id);

-- Price history. The price in force is the row with the latest valid_from that has started.
-- There is no end date, so two prices can never overlap. To stop selling, set plans.active = false.
create table public.plan_prices (
  id           uuid primary key default gen_random_uuid(),
  plan_id      uuid not null references public.plans (id),
  price_paise  integer not null check (price_paise > 0),
  valid_from   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  constraint plan_prices_one_per_start unique (plan_id, valid_from)
);

-- Offers. Dates and month days are Indian dates, and both ends are included.
create table public.offers (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null unique,
  valid_from          date not null,
  valid_to            date,               -- null = no end date
  month_day_from      smallint check (month_day_from between 1 and 31),
  month_day_to        smallint check (month_day_to between 1 and 31),  -- 26 to 5 wraps into the next month
  new_customers_only  boolean not null default false,
  combinable          boolean not null default false,  -- two offers add up only if both are combinable
  active              boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint offer_dates_in_order check (valid_to is null or valid_to >= valid_from),
  constraint offer_month_days_together check ((month_day_from is null) = (month_day_to is null))
);

-- The discount an offer gives on each plan. No row = the offer does not apply to that plan.
create table public.offer_plans (
  offer_id          uuid not null references public.offers (id),
  plan_id           uuid not null references public.plans (id),
  discount_paise    integer check (discount_paise > 0),
  discount_percent  smallint check (discount_percent between 1 and 99),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (offer_id, plan_id),
  constraint one_kind_of_discount check (num_nonnulls(discount_paise, discount_percent) = 1)
);

create index offer_plans_plan_idx on public.offer_plans (plan_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger subscription_types_set_updated_at
  before update on public.subscription_types
  for each row execute function public.set_updated_at();

create trigger menu_items_set_updated_at
  before update on public.menu_items
  for each row execute function public.set_updated_at();

create trigger plans_set_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

create trigger offers_set_updated_at
  before update on public.offers
  for each row execute function public.set_updated_at();

create trigger offer_plans_set_updated_at
  before update on public.offer_plans
  for each row execute function public.set_updated_at();

create trigger plan_prices_no_change
  before update or delete on public.plan_prices
  for each row execute function public.block_modification();

create trigger plan_prices_no_truncate
  before truncate on public.plan_prices
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Deny by default, then grant only what is needed
-- ---------------------------------------------------------------------------

revoke all on
  public.subscription_types, public.menu_items, public.subscription_type_items,
  public.plans, public.plan_prices, public.offers, public.offer_plans
  from public, anon, authenticated, service_role;

grant select on
  public.subscription_types, public.menu_items, public.subscription_type_items,
  public.plans, public.plan_prices, public.offers, public.offer_plans
  to authenticated;

-- Server code. Price history gets no update or delete, even for the server.
grant select, insert, update on
  public.subscription_types, public.menu_items, public.plans, public.offers
  to service_role;
grant select, insert, update, delete on
  public.subscription_type_items, public.offer_plans
  to service_role;
grant select, insert on public.plan_prices to service_role;

alter table public.subscription_types       enable row level security;
alter table public.menu_items               enable row level security;
alter table public.subscription_type_items  enable row level security;
alter table public.plans                    enable row level security;
alter table public.plan_prices              enable row level security;
alter table public.offers                   enable row level security;
alter table public.offer_plans              enable row level security;

-- Signed-in users see what is on sale; the owner sees everything.
create policy subscription_types_read on public.subscription_types
  for select to authenticated
  using (active or public.is_owner());

create policy menu_items_read on public.menu_items
  for select to authenticated
  using (active or public.is_owner());

-- The rules below look up the parent row. That lookup obeys the parent's own rule,
-- so a hidden type, item or plan also hides the rows that depend on it.
create policy subscription_type_items_read on public.subscription_type_items
  for select to authenticated
  using (
    exists (select 1 from public.subscription_types t where t.id = subscription_type_id)
    and exists (select 1 from public.menu_items m where m.id = menu_item_id)
  );

create policy plans_read on public.plans
  for select to authenticated
  using (
    public.is_owner()
    or (active and exists (select 1 from public.subscription_types t where t.id = subscription_type_id))
  );

create policy plan_prices_read on public.plan_prices
  for select to authenticated
  using (
    public.is_owner()
    or (valid_from <= now() and exists (select 1 from public.plans p where p.id = plan_id))
  );

-- Offers are applied by the server, so only the owner needs to read them directly.
create policy offers_owner_read on public.offers
  for select to authenticated
  using (public.is_owner());

create policy offer_plans_owner_read on public.offer_plans
  for select to authenticated
  using (public.is_owner());

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the tables and ALL their data):
--   drop table if exists public.offer_plans, public.offers, public.plan_prices, public.plans,
--     public.subscription_type_items, public.menu_items, public.subscription_types;
-- ---------------------------------------------------------------------------
