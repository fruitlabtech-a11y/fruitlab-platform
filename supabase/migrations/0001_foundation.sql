-- 0001_foundation.sql
-- Phase 1, session 1.2: outlets, staff, customers, audit log.
-- Principles (docs/01-development-charter.md, docs/05-data-model.md):
--   * deny by default: no access is granted unless a rule below allows it
--   * browser-side access is read-mostly; writes go through server code using the service role
--   * customers have their OWN id; the login identity (auth_user_id) is one nullable link
--   * mobile numbers are stored in one normalised format with a unique constraint
--   * the audit log is append-only
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.block_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'This table is append-only: % is not allowed', tg_op;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create type public.staff_role as enum ('owner', 'outlet_staff');

create table public.outlets (
  id               uuid primary key default gen_random_uuid(),
  name             text not null unique,
  location         text,
  contact_phone    text,
  operating_hours  text,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.staff_users (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid not null unique references auth.users (id) on delete cascade,
  role          public.staff_role not null,
  outlet_id     uuid references public.outlets (id),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint outlet_staff_needs_outlet check (role = 'owner' or outlet_id is not null)
);

create table public.customers (
  id             uuid primary key default gen_random_uuid(),
  auth_user_id   uuid unique references auth.users (id) on delete set null,
  full_name      text not null,
  mobile         text not null unique,
  whatsapp       text,
  email          text,
  address_line   text,
  area           text,
  landmark       text,
  pincode        text,
  outlet_id      uuid references public.outlets (id),
  status         text not null default 'active' check (status in ('active', 'inactive', 'blocked')),
  source         text not null default 'app' check (source in ('app', 'admin', 'imported')),
  registered_at  timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint mobile_format check (mobile ~ '^\+91[6-9][0-9]{9}$')
);

create index customers_outlet_idx on public.customers (outlet_id);
create index staff_users_outlet_idx on public.staff_users (outlet_id);

create table public.audit_logs (
  id                  uuid primary key default gen_random_uuid(),
  actor_auth_user_id  uuid,
  action              text not null,
  entity              text not null,
  entity_id           uuid,
  before_data         jsonb,  -- never store OTPs, full payment details or secrets here
  after_data          jsonb,
  created_at          timestamptz not null default now()
);

create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create trigger outlets_set_updated_at
  before update on public.outlets
  for each row execute function public.set_updated_at();

create trigger staff_users_set_updated_at
  before update on public.staff_users
  for each row execute function public.set_updated_at();

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

create trigger audit_logs_no_change
  before update or delete on public.audit_logs
  for each row execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Access helper functions (used by the rules below)
-- ---------------------------------------------------------------------------

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_users s
    where s.auth_user_id = auth.uid() and s.role = 'owner' and s.active
  );
$$;

create or replace function public.staff_outlet_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.outlet_id from public.staff_users s
  where s.auth_user_id = auth.uid() and s.role = 'outlet_staff' and s.active
  limit 1;
$$;

revoke all on function public.is_owner() from public, anon;
revoke all on function public.staff_outlet_id() from public, anon;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.staff_outlet_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Deny by default: remove all browser-role privileges, then grant only what is needed
-- ---------------------------------------------------------------------------

revoke all on public.outlets, public.staff_users, public.customers, public.audit_logs from anon, authenticated;

grant select on public.outlets, public.staff_users, public.customers, public.audit_logs to authenticated;
-- A customer may edit only their own contact details, nothing else (column-level grant).
grant update (full_name, whatsapp, email, address_line, area, landmark, pincode)
  on public.customers to authenticated;

alter table public.outlets      enable row level security;
alter table public.staff_users  enable row level security;
alter table public.customers    enable row level security;
alter table public.audit_logs   enable row level security;

-- outlets: any signed-in user can see active outlets (to choose one); the owner sees all
create policy outlets_read on public.outlets
  for select to authenticated
  using (active or public.is_owner());

-- staff_users: the owner sees all staff; a staff member sees only their own row
create policy staff_users_read on public.staff_users
  for select to authenticated
  using (public.is_owner() or auth_user_id = auth.uid());

-- customers: own row; owner sees all; outlet staff see their own outlet's customers
create policy customers_read on public.customers
  for select to authenticated
  using (
    auth_user_id = auth.uid()
    or public.is_owner()
    or outlet_id = public.staff_outlet_id()
  );

create policy customers_update_own on public.customers
  for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- audit_logs: owner can read; nobody changes rows from the browser (server inserts with the service role)
create policy audit_logs_owner_read on public.audit_logs
  for select to authenticated
  using (public.is_owner());

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the tables and ALL their data):
--   drop table if exists public.audit_logs, public.customers, public.staff_users, public.outlets cascade;
--   drop function if exists public.is_owner(), public.staff_outlet_id(),
--     public.set_updated_at(), public.block_modification();
--   drop type if exists public.staff_role;
-- ---------------------------------------------------------------------------
