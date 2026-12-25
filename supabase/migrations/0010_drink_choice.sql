-- 0010_drink_choice.sql
-- Phase 1, session 1.11b: which drink each customer gets on each day.
-- Rules (docs/04-policy-decisions.md P7):
--   * drinks are chosen per subscription for Monday to Saturday; the week closes at 8 PM on the Sunday
--     before it (day and time are settings per outlet)
--   * no choice = the last choice for the same weekday is repeated
--   * nothing to repeat (first week, mid-week start), or the drink is no longer covered = Fruit Lab chooses,
--     also after the week has closed, and may correct that choice until the list is made
--   * a plan covers the active menu items of its subscription group up to the plan's price limit
--   * the daily list copies the drink onto the delivery; after that only the owner can swap it, with a
--     reason, until it is prepared. A swap is for that day only and is not repeated the week after
--   * choosing never touches servings, payments or who is on the list
-- For now only the owner chooses. Customers get their own way in with the customer page.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Settings and table
-- ---------------------------------------------------------------------------

-- When the choice for a week closes: this weekday (1 = Monday, 7 = Sunday) and time, in the week before.
alter table public.outlets
  add column choice_closes_weekday smallint not null default 7 check (choice_closes_weekday between 1 and 7),
  add column choice_closes_time time not null default '20:00';

create table public.drink_choices (
  id               uuid primary key default gen_random_uuid(),
  subscription_id  uuid not null references public.subscriptions (id),
  choice_date      date not null check (extract(isodow from choice_date) <> 7),
  menu_item_id     uuid not null references public.menu_items (id),
  chosen_by        uuid not null,
  chosen_at        timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint one_choice_per_day unique (subscription_id, choice_date)
);

create index drink_choices_menu_item_idx on public.drink_choices (menu_item_id);

create trigger drink_choices_set_updated_at
  before update on public.drink_choices
  for each row execute function public.set_updated_at();

create trigger drink_choices_no_delete
  before delete on public.drink_choices
  for each row execute function public.block_modification();

create trigger drink_choices_no_truncate
  before truncate on public.drink_choices
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Helpers (used only by the functions below)
-- ---------------------------------------------------------------------------

-- The single rule for what a plan covers.
create function public.plan_covers(p_plan_id uuid, p_menu_item_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.plans p
    join public.subscription_type_items t on t.subscription_type_id = p.subscription_type_id
    join public.menu_items i on i.id = t.menu_item_id
    where p.id = p_plan_id and i.id = p_menu_item_id and i.active
      and (p.max_item_price_paise is null or i.price_paise <= p.max_item_price_paise)
  );
$$;

-- The moment the choice closes for the week that contains p_date.
create function public.choice_closes_at(p_outlet_id uuid, p_date date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_date - extract(isodow from p_date)::integer + 1 - 8 + o.choice_closes_weekday + o.choice_closes_time)
         at time zone 'Asia/Kolkata'
  from public.outlets o where o.id = p_outlet_id;
$$;

-- The single rule for the drink of one day: menu_item_id is null when Fruit Lab must choose, chosen is
-- false when it is repeated, and locked is true when it can no longer be changed in the weekly choice.
create function public.drink_on(
  p_subscription_id uuid, p_date date, p_now timestamptz,
  out menu_item_id uuid, out chosen boolean, out locked boolean)
language sql
stable
set search_path = ''
as $$
  select i.id,
         coalesce(c.choice_date = p_date, false),
         i.id is not null and p_now >= w.closes_at
           -- chosen by Fruit Lab after the week closed: may still be corrected
           and not (c.choice_date = p_date and c.chosen_at >= w.closes_at)
  from public.subscriptions s
  cross join lateral (select public.choice_closes_at(s.outlet_id, p_date) as closes_at) w
  left join lateral (
    select x.choice_date, x.menu_item_id, x.chosen_at
    from public.drink_choices x
    where x.subscription_id = s.id and x.choice_date <= p_date
      and extract(isodow from x.choice_date) = extract(isodow from p_date)
    order by x.choice_date desc
    limit 1
  ) c on true
  left join public.menu_items i on i.id = c.menu_item_id and public.plan_covers(s.plan_id, i.id)
  where s.id = p_subscription_id;
$$;

create function public.check_drink_chooser(p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.staff_users u where u.auth_user_id = p_actor and u.active and u.role = 'owner'
  ) then
    raise exception 'Only the owner can choose drinks' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Choosing and swapping (server only, safe to repeat)
-- p_now exists only so that tests can choose the time.
-- ---------------------------------------------------------------------------

-- p_choices is {"2026-12-28": "<menu item id>", …}. Saves all days or none. Returns how many days changed.
create function public.choose_drinks(
  p_subscription_id uuid, p_choices jsonb, p_actor uuid, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
  v record;
  v_drink record;
  v_before jsonb := '{}';
  v_after jsonb := '{}';
  v_changed integer := 0;
begin
  perform public.check_drink_chooser(p_actor);
  -- The daily list locks the same row, so a choice and the list cannot miss each other.
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if s.status <> 'active' then
    raise exception 'Drinks can be chosen only for a running subscription';
  end if;

  for v in select c.key::date as day, c.value::uuid as item from jsonb_each_text(p_choices) c order by 1 loop
    select * into v_drink from public.drink_on(s.id, v.day, p_now);
    if v_drink.menu_item_id = v.item and (v_drink.chosen or v_drink.locked) then
      continue;  -- nothing new, such as a second tap
    end if;
    if extract(isodow from v.day) = 7 then
      raise exception 'There are no deliveries on Sundays';
    end if;
    if v.day < (p_now at time zone 'Asia/Kolkata')::date then
      raise exception 'Too late: % has passed', v.day;
    end if;
    if exists (select 1 from public.deliveries d where d.subscription_id = s.id and d.scheduled_date = v.day) then
      raise exception 'The delivery list for % has been made. Change the drink on the Deliveries page', v.day;
    end if;
    if v_drink.locked then
      raise exception 'Too late: the choice for the week of % has closed', v.day;
    end if;
    if not public.plan_covers(s.plan_id, v.item) then
      raise exception 'This plan does not include that drink';
    end if;

    insert into public.drink_choices (subscription_id, choice_date, menu_item_id, chosen_by, chosen_at)
    values (s.id, v.day, v.item, p_actor, p_now)
    on conflict on constraint one_choice_per_day do update
      set menu_item_id = excluded.menu_item_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at;
    v_before := v_before || jsonb_build_object(v.day::text, v_drink.menu_item_id);
    v_after := v_after || jsonb_build_object(v.day::text, v.item);
    v_changed := v_changed + 1;
  end loop;

  if v_changed > 0 then
    insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
    values (p_actor, 'drinks_chosen', 'subscriptions', s.id, v_before, v_after);
  end if;
  return v_changed;
end;
$$;

-- The drink of a delivery that is already on a list. The first drink needs no reason and counts as the
-- week's choice; replacing one needs a reason. Returns false if it already had this drink.
create function public.set_delivery_drink(
  p_delivery_id uuid, p_menu_item_id uuid, p_reason text, p_actor uuid, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deliveries;
  v_plan_id uuid;
  v_note text;
begin
  perform public.check_drink_chooser(p_actor);
  -- Lock the subscription before the delivery, in the same order everywhere.
  select s.plan_id into v_plan_id from public.subscriptions s
  where s.id = (select x.subscription_id from public.deliveries x where x.id = p_delivery_id) for update;
  select * into d from public.deliveries where id = p_delivery_id for update;
  if not found then
    raise exception 'Delivery not found';
  end if;
  if d.menu_item_id = p_menu_item_id then
    return false;
  end if;
  if d.status <> 'scheduled' then
    raise exception 'Too late: this drink is no longer waiting to be prepared';
  end if;
  if not public.plan_covers(v_plan_id, p_menu_item_id) then
    raise exception 'This plan does not include that drink';
  end if;

  if d.menu_item_id is null then
    insert into public.drink_choices (subscription_id, choice_date, menu_item_id, chosen_by, chosen_at)
    values (d.subscription_id, d.scheduled_date, p_menu_item_id, p_actor, p_now)
    on conflict on constraint one_choice_per_day do update
      set menu_item_id = excluded.menu_item_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at;
    v_note := 'Drink chosen: ' || (select i.name from public.menu_items i where i.id = p_menu_item_id);
  else
    if btrim(coalesce(p_reason, '')) = '' then
      raise exception 'Write why the drink is changed';
    end if;
    v_note := 'Drink changed from ' || (select i.name from public.menu_items i where i.id = d.menu_item_id)
           || ' to ' || (select i.name from public.menu_items i where i.id = p_menu_item_id)
           || ': ' || btrim(p_reason);
  end if;

  update public.deliveries set menu_item_id = p_menu_item_id where id = d.id;
  -- The same status twice in the history means that only the drink changed.
  insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
  values (d.id, d.status, d.status, v_note, p_actor);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the screens show (server only)
-- ---------------------------------------------------------------------------

-- Every plan with the drinks it covers: {"<plan id>": [{"id", "category", "name"}, …]}
create function public.covered_items()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.plan_id, x.items), '{}') from (
    select p.id as plan_id,
           jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name)
                     order by i.category, i.name) as items
    from public.plans p join public.menu_items i on public.plan_covers(p.id, i.id)
    group by p.id
  ) x;
$$;

-- The drinks of one week, for every running subscription of an outlet or for one subscription.
-- The state of a day: listed (on a delivery list), off (nothing will be delivered: closed, paused, not
-- started, passed or no servings left), chosen, repeat, or missing (Fruit Lab must choose).
-- Which later days are "off" for lack of servings is a forecast: a missed delivery moves the end.
create function public.drink_week(
  p_outlet_id uuid, p_subscription_id uuid, p_monday date, p_now timestamptz default now())
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (
    select (p_now at time zone 'Asia/Kolkata')::date as day
  ), subs as (
    select s.*, o.daily_cutoff,
           public.subscription_balance(s.id) - (
             select count(*) from public.deliveries d
             where d.subscription_id = s.id and d.status in ('scheduled', 'prepared', 'dispatched')
           ) as to_plan
    from public.subscriptions s join public.outlets o on o.id = s.outlet_id
    where s.status = 'active' and (s.outlet_id = p_outlet_id or s.id = p_subscription_id)
  ), days as (
    select s.id as subscription_id, s.to_plan, c.day, d.id as delivery_id, d.status, d.menu_item_id as listed_item,
           d.id is null and c.day >= today.day and s.start_date <= c.day
             and s.activated_at < (c.day - 1 + s.daily_cutoff) at time zone 'Asia/Kolkata'
             and public.is_delivery_day(s.outlet_id, c.day)
             and not exists (
               select 1 from public.subscription_pauses p
               where p.subscription_id = s.id and p.cancelled_at is null
                 and c.day <@ daterange(p.start_date, p.resume_date)
             ) as due
    from subs s
    cross join today
    -- from today, so that the servings needed before this week are counted too
    cross join lateral (
      select least(today.day, p_monday) + n as day
      from generate_series(0, p_monday + 5 - least(today.day, p_monday)) n
    ) c
    left join public.deliveries d on d.subscription_id = s.id and d.scheduled_date = c.day
  ), counted as (
    select days.*,
           due and count(*) filter (where due) over (partition by subscription_id order by day) <= to_plan as needed
    from days
  ), week as (
    select x.subscription_id, jsonb_agg(jsonb_build_object(
             'date', x.day,
             'state', case when x.delivery_id is not null then 'listed'
                           when not x.needed then 'off'
                           when k.menu_item_id is null then 'missing'
                           when k.chosen then 'chosen'
                           else 'repeat' end,
             'status', x.status,
             'item_id', i.id,
             'item', i.name,
             'can_change', x.needed and not k.locked
           ) order by x.day) as days
    from counted x
    cross join lateral public.drink_on(x.subscription_id, x.day, p_now) k
    left join public.menu_items i on i.id = case
      when x.delivery_id is not null then x.listed_item
      when x.needed then k.menu_item_id end
    where x.day >= p_monday
    group by x.subscription_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'subscription_id', s.id, 'plan_id', s.plan_id, 'plan', p.name,
           'customer_id', c.id, 'customer', c.full_name,
           'closes_at', public.choice_closes_at(s.outlet_id, p_monday),
           'days', w.days) order by c.full_name, s.id), '[]')
  from subs s
  join week w on w.subscription_id = s.id
  join public.plans p on p.id = s.plan_id
  join public.customers c on c.id = s.customer_id;
$$;

-- ---------------------------------------------------------------------------
-- Changed function
-- ---------------------------------------------------------------------------

-- Only change from 0006: the drink of the day is copied onto each new delivery.
create or replace function public.generate_deliveries(p_outlet_id uuid, p_date date, p_now timestamptz default now())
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

  -- Lock first, so that servings used, pauses and drinks chosen at this moment are counted below.
  perform 1 from public.subscriptions s
  where s.outlet_id = p_outlet_id and s.status = 'active'
  order by s.id for update;

  insert into public.deliveries (subscription_id, outlet_id, scheduled_date, menu_item_id)
  select s.id, s.outlet_id, p_date, (select k.menu_item_id from public.drink_on(s.id, p_date, p_now) k)
  from public.subscriptions s
  where s.outlet_id = p_outlet_id
    and s.status = 'active'
    and s.start_date <= p_date
    and s.activated_at < v_cutoff
    and not exists (
      select 1 from public.subscription_pauses p
      where p.subscription_id = s.id and p.cancelled_at is null
        and p_date <@ daterange(p.start_date, p.resume_date)
    )
    and public.subscription_balance(s.id) > (
      select count(*) from public.deliveries d
      where d.subscription_id = s.id and d.status in ('scheduled', 'prepared', 'dispatched')
    )
  on conflict (subscription_id, scheduled_date) do nothing;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

revoke all on public.drink_choices from public, anon, authenticated, service_role;
grant select on public.drink_choices to service_role;
-- Who chose it is internal, so the browser cannot read that column.
grant select (id, subscription_id, choice_date, menu_item_id, chosen_at, created_at, updated_at)
  on public.drink_choices to authenticated;

revoke all on function
  public.plan_covers(uuid, uuid), public.choice_closes_at(uuid, date),
  public.drink_on(uuid, date, timestamptz), public.check_drink_chooser(uuid),
  public.choose_drinks(uuid, jsonb, uuid, timestamptz),
  public.set_delivery_drink(uuid, uuid, text, uuid, timestamptz),
  public.covered_items(), public.drink_week(uuid, uuid, date, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function
  public.choose_drinks(uuid, jsonb, uuid, timestamptz),
  public.set_delivery_drink(uuid, uuid, text, uuid, timestamptz),
  public.covered_items(), public.drink_week(uuid, uuid, date, timestamptz)
  to service_role;

alter table public.drink_choices enable row level security;

-- Visible only with the subscription: the customer's own, the staff member's outlet, or everything for the owner.
create policy drink_choices_read on public.drink_choices
  for select to authenticated
  using (exists (select 1 from public.subscriptions s where s.id = subscription_id));

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the choices):
--   run the create function statement for generate_deliveries from 0006 again; then
--   drop function if exists public.drink_week(uuid, uuid, date, timestamptz), public.covered_items(),
--     public.set_delivery_drink(uuid, uuid, text, uuid, timestamptz),
--     public.choose_drinks(uuid, jsonb, uuid, timestamptz), public.check_drink_chooser(uuid),
--     public.drink_on(uuid, date, timestamptz), public.choice_closes_at(uuid, date),
--     public.plan_covers(uuid, uuid);
--   drop table if exists public.drink_choices;
--   alter table public.outlets drop column if exists choice_closes_weekday, drop column if exists choice_closes_time;
-- ---------------------------------------------------------------------------
