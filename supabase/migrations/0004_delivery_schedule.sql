-- 0004_delivery_schedule.sql
-- Phase 1, session 1.5: closed days, subscription start dates and the daily delivery list.
-- Rules (docs/04-policy-decisions.md P1, P3, P6; docs/05-data-model.md):
--   * no deliveries on Sundays or closed days
--   * a delivery needs the subscription to be active, started, and paid before the cutoff
--     (8 PM, a setting per outlet) on the evening before
--   * one delivery per subscription per day; making the same list twice creates nothing new
--   * nobody is scheduled for more servings than they have left
--   * scheduling or skipping a delivery never touches the ledger
--
-- Not here yet: prepared, dispatched, delivered and failed steps with their history (1.6), pause dates (1.7).
-- Dates are Indian dates.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------

-- Orders and pauses for a delivery day close at this time on the evening before.
alter table public.outlets add column daily_cutoff time not null default '20:00';

-- The first day the customer asked for. Deliveries start later if the payment comes later.
-- (There are no subscriptions yet, so no existing row needs a value.)
alter table public.subscriptions add column start_date date not null;

create table public.holidays (
  id            uuid primary key default gen_random_uuid(),
  outlet_id     uuid references public.outlets (id),  -- null = every outlet
  holiday_date  date not null,
  reason        text not null check (btrim(reason) <> ''),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint holidays_once_per_outlet unique nulls not distinct (outlet_id, holiday_date)
);

create index holidays_date_idx on public.holidays (holiday_date);

create table public.deliveries (
  id               uuid primary key default gen_random_uuid(),
  subscription_id  uuid not null references public.subscriptions (id),
  outlet_id        uuid not null references public.outlets (id),
  scheduled_date   date not null,
  menu_item_id     uuid references public.menu_items (id),  -- empty until the weekly choice is built
  status           text not null default 'scheduled' check (status in (
                     'scheduled', 'prepared', 'dispatched', 'delivered', 'failed', 'skipped', 'rescheduled')),
  status_reason    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint one_delivery_per_day unique (subscription_id, scheduled_date),
  constraint deliveries_id_subscription_unique unique (id, subscription_id)  -- target of the ledger link
);

create index deliveries_outlet_date_idx on public.deliveries (outlet_id, scheduled_date);
create index deliveries_menu_item_idx on public.deliveries (menu_item_id);

-- A serving can only be used by a real delivery of the same subscription.
alter table public.subscription_ledger
  add constraint ledger_delivery_matches_subscription
  foreign key (delivery_id, subscription_id) references public.deliveries (id, subscription_id);

create trigger holidays_set_updated_at
  before update on public.holidays
  for each row execute function public.set_updated_at();

create trigger deliveries_set_updated_at
  before update on public.deliveries
  for each row execute function public.set_updated_at();

create trigger deliveries_no_delete
  before delete on public.deliveries
  for each row execute function public.block_modification();

create trigger deliveries_no_truncate
  before truncate on public.deliveries
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Functions (server only)
-- ---------------------------------------------------------------------------

-- The same rule as isDeliveryDay() in src/lib/schedule/calendar.ts.
create function public.is_delivery_day(p_outlet_id uuid, p_date date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select extract(isodow from p_date) <> 7 and not exists (
    select 1 from public.holidays h
    where h.holiday_date = p_date and (h.outlet_id is null or h.outlet_id = p_outlet_id)
  );
$$;

-- Makes one outlet's delivery list for one day. Returns how many deliveries were added, so a repeat
-- returns 0. Refuses to run before the cutoff, because late orders and pauses would be missed.
-- p_now exists only so that tests can choose the time.
create function public.generate_deliveries(p_outlet_id uuid, p_date date, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz;
  v_created integer;
begin
  -- The lock keeps this from running at the same time as close_day() or another list for this outlet.
  select ((p_date - 1) + o.daily_cutoff) at time zone 'Asia/Kolkata' into v_cutoff
  from public.outlets o where o.id = p_outlet_id for no key update;
  if not found then
    raise exception 'Outlet not found';
  end if;
  if p_date < (p_now at time zone 'Asia/Kolkata')::date then
    raise exception 'Cannot make a delivery list for a past day';
  end if;
  if p_now < v_cutoff then
    raise exception 'Too early: the list for % can be made after the cutoff the evening before', p_date;
  end if;
  if not public.is_delivery_day(p_outlet_id, p_date) then
    return 0;
  end if;

  -- Lock first, so that servings used at this moment are counted below.
  perform 1 from public.subscriptions s
  where s.outlet_id = p_outlet_id and s.status = 'active'
  order by s.id for update;

  insert into public.deliveries (subscription_id, outlet_id, scheduled_date)
  select s.id, s.outlet_id, p_date
  from public.subscriptions s
  where s.outlet_id = p_outlet_id
    and s.status = 'active'
    and s.start_date <= p_date
    and s.activated_at < v_cutoff
    and public.subscription_balance(s.id) > (
      select count(*) from public.deliveries d
      where d.subscription_id = s.id and d.status in ('scheduled', 'prepared', 'dispatched')
    )
  on conflict (subscription_id, scheduled_date) do nothing;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

-- Marks a day as closed for one outlet, or for all when p_outlet_id is null. Deliveries already on the
-- list that have not left the outlet are skipped, and no serving is used. Returns how many were skipped.
create function public.close_day(p_outlet_id uuid, p_date date, p_reason text, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_skipped integer;
begin
  if p_date < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Cannot close a past day';
  end if;
  perform 1 from public.outlets o
  where p_outlet_id is null or o.id = p_outlet_id
  order by o.id for no key update;

  insert into public.holidays (outlet_id, holiday_date, reason)
  values (p_outlet_id, p_date, p_reason)
  on conflict on constraint holidays_once_per_outlet do nothing;

  update public.deliveries set status = 'skipped', status_reason = 'Closed: ' || p_reason
  where scheduled_date = p_date and status in ('scheduled', 'prepared')
    and (p_outlet_id is null or outlet_id = p_outlet_id);
  get diagnostics v_skipped = row_count;

  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
  values (p_actor, 'day_closed', 'outlets', p_outlet_id,
          jsonb_build_object('date', p_date, 'reason', p_reason, 'deliveries_skipped', v_skipped));
  return v_skipped;
end;
$$;

-- ---------------------------------------------------------------------------
-- Deny by default, then grant only what is needed
-- ---------------------------------------------------------------------------

revoke all on public.holidays, public.deliveries from public, anon, authenticated, service_role;
grant select on public.holidays, public.deliveries to authenticated, service_role;

revoke all on function
  public.is_delivery_day(uuid, date), public.generate_deliveries(uuid, date, timestamptz),
  public.close_day(uuid, date, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.generate_deliveries(uuid, date, timestamptz), public.close_day(uuid, date, text, uuid)
  to service_role;

alter table public.holidays    enable row level security;
alter table public.deliveries  enable row level security;

-- Closed days of any outlet the person can see (outlets_read decides that).
create policy holidays_read on public.holidays
  for select to authenticated
  using (outlet_id is null or exists (select 1 from public.outlets o where o.id = outlet_id));

-- Visible only with the subscription: the customer's own, the staff member's outlet, or everything for the owner.
create policy deliveries_read on public.deliveries
  for select to authenticated
  using (exists (select 1 from public.subscriptions s where s.id = subscription_id));

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the tables and ALL their data):
--   alter table public.subscription_ledger drop constraint if exists ledger_delivery_matches_subscription;
--   drop function if exists public.generate_deliveries(uuid, date, timestamptz),
--     public.close_day(uuid, date, text, uuid), public.is_delivery_day(uuid, date);
--   drop table if exists public.deliveries, public.holidays;
--   alter table public.subscriptions drop column if exists start_date;
--   alter table public.outlets drop column if exists daily_cutoff;
-- ---------------------------------------------------------------------------
