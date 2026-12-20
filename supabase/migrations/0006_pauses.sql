-- 0006_pauses.sql
-- Phase 1, session 1.7: pausing a subscription for chosen dates.
-- Rules (docs/04-policy-decisions.md P1 and the session 1.7 rows):
--   * a pause runs from start_date up to, but not including, resume_date; no resume_date = until changed
--   * a day can be paused, or un-paused, only before its cutoff (8 PM the evening before)
--   * no limit on the number or length of pauses, and no approval
--   * only the customer (their own subscription) or the owner can pause; each subscription separately
--   * pausing never touches the ledger; paused days are only left off the delivery list
--   * after the cutoff only the owner can skip a delivery (outlet staff no longer can)
--   * every pause, change and cancellation is written to the audit log
-- The subscription's own status stays 'active' during a pause: the dates decide, so a pause can be
-- planned ahead. Nothing sets the status 'paused'.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.subscription_pauses (
  id                       uuid primary key default gen_random_uuid(),
  subscription_id          uuid not null references public.subscriptions (id),
  start_date               date not null,
  resume_date              date check (resume_date > start_date),  -- first day delivered again
  reason                   text,
  requested_by             uuid not null,
  cancelled_at             timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index subscription_pauses_subscription_idx on public.subscription_pauses (subscription_id, start_date);

create trigger subscription_pauses_set_updated_at
  before update on public.subscription_pauses
  for each row execute function public.set_updated_at();

create trigger subscription_pauses_no_delete
  before delete on public.subscription_pauses
  for each row execute function public.block_modification();

create trigger subscription_pauses_no_truncate
  before truncate on public.subscription_pauses
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Helpers (used only by the functions below)
-- ---------------------------------------------------------------------------

-- Locks the subscription, checks the person, and returns the first day that has not closed yet.
create function public.lock_for_pause(p_subscription_id uuid, p_actor uuid, p_now timestamptz)
returns date
language plpgsql
set search_path = ''
as $$
declare
  s public.subscriptions;
  v_cutoff time;
  v_local timestamp := p_now at time zone 'Asia/Kolkata';
begin
  -- The daily list locks the same row, so a pause and the list cannot miss each other.
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if not exists (
    select 1 from public.customers c where c.id = s.customer_id and c.auth_user_id = p_actor
  ) and not exists (
    select 1 from public.staff_users u where u.auth_user_id = p_actor and u.active and u.role = 'owner'
  ) then
    raise exception 'Not allowed to pause this subscription' using errcode = 'insufficient_privilege';
  end if;
  if s.status <> 'active' then
    raise exception 'Only an active subscription can be paused';
  end if;
  select o.daily_cutoff into v_cutoff from public.outlets o where o.id = s.outlet_id;
  return v_local::date + case when v_local::time < v_cutoff then 1 else 2 end;
end;
$$;

-- Refuses days that another pause covers or that are already on a delivery list.
create function public.check_pause_days(p_subscription_id uuid, p_from date, p_to date, p_except uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.subscription_pauses p
    where p.subscription_id = p_subscription_id and p.cancelled_at is null and p.id is distinct from p_except
      and daterange(p.start_date, p.resume_date) && daterange(p_from, p_to)
  ) then
    raise exception 'These dates overlap another pause';
  end if;
  if exists (
    select 1 from public.deliveries d
    where d.subscription_id = p_subscription_id and d.scheduled_date <@ daterange(p_from, p_to)
      and d.status in ('scheduled', 'prepared', 'dispatched')
  ) then
    raise exception 'The delivery list for one of these days has already been made';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The only ways to pause, change or cancel (server only, all safe to repeat)
-- p_now exists only so that tests can choose the time.
-- ---------------------------------------------------------------------------

-- Returns the pause. Sending the same dates again returns the same pause.
create function public.pause_subscription(
  p_subscription_id uuid, p_start date, p_resume date, p_reason text, p_actor uuid,
  p_now timestamptz default now())
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first_open date := public.lock_for_pause(p_subscription_id, p_actor, p_now);
  v_pause public.subscription_pauses;
begin
  select * into v_pause from public.subscription_pauses p
  where p.subscription_id = p_subscription_id and p.cancelled_at is null
    and p.start_date = p_start and p.resume_date is not distinct from p_resume;
  if found then
    return v_pause.id;
  end if;

  if p_start is null or p_resume <= p_start then
    raise exception 'The return date must be after the pause starts';
  end if;
  if p_start < v_first_open then
    raise exception 'Too late: the first day that can still be paused is %', v_first_open;
  end if;
  perform public.check_pause_days(p_subscription_id, p_start, p_resume, null);

  insert into public.subscription_pauses (subscription_id, start_date, resume_date, reason, requested_by)
  values (p_subscription_id, p_start, p_resume, p_reason, p_actor)
  returning * into v_pause;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
  values (p_actor, 'pause_created', 'subscription_pauses', v_pause.id,
          jsonb_build_object('start_date', p_start, 'resume_date', p_resume));
  return v_pause.id;
end;
$$;

-- Moves the return date, earlier or later; null means until changed. Returns false if nothing changed.
create function public.change_pause(p_pause_id uuid, p_resume date, p_actor uuid, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pause public.subscription_pauses;
  v_first_open date;
begin
  select * into v_pause from public.subscription_pauses where id = p_pause_id;
  if not found then
    raise exception 'Pause not found';
  end if;
  v_first_open := public.lock_for_pause(v_pause.subscription_id, p_actor, p_now);
  select * into v_pause from public.subscription_pauses where id = p_pause_id;  -- read again, now locked

  if v_pause.cancelled_at is not null then
    raise exception 'This pause was cancelled';
  end if;
  if v_pause.resume_date is not distinct from p_resume then
    return false;
  end if;
  if p_resume <= v_pause.start_date then
    raise exception 'The return date must be after the pause starts';
  end if;
  -- Every day that changes, from the earlier of the two return dates, must still be open.
  if least(v_pause.resume_date, p_resume) < v_first_open then
    raise exception 'Too late: the first day that can still be changed is %', v_first_open;
  end if;
  if p_resume is null or p_resume > v_pause.resume_date then
    perform public.check_pause_days(v_pause.subscription_id, v_pause.resume_date, p_resume, v_pause.id);
  end if;

  update public.subscription_pauses set resume_date = p_resume where id = v_pause.id;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'pause_changed', 'subscription_pauses', v_pause.id,
          jsonb_build_object('resume_date', v_pause.resume_date), jsonb_build_object('resume_date', p_resume));
  return true;
end;
$$;

-- Cancels a pause that has not started. Returns false if it was already cancelled.
create function public.cancel_pause(p_pause_id uuid, p_actor uuid, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pause public.subscription_pauses;
  v_first_open date;
begin
  select * into v_pause from public.subscription_pauses where id = p_pause_id;
  if not found then
    raise exception 'Pause not found';
  end if;
  v_first_open := public.lock_for_pause(v_pause.subscription_id, p_actor, p_now);
  select * into v_pause from public.subscription_pauses where id = p_pause_id;  -- read again, now locked

  if v_pause.cancelled_at is not null then
    return false;
  end if;
  if v_pause.start_date < v_first_open then
    raise exception 'Too late to cancel this pause; choose a return date instead';
  end if;
  update public.subscription_pauses set cancelled_at = now() where id = v_pause.id;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data)
  values (p_actor, 'pause_cancelled', 'subscription_pauses', v_pause.id,
          jsonb_build_object('start_date', v_pause.start_date, 'resume_date', v_pause.resume_date));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Changed functions
-- ---------------------------------------------------------------------------

-- Only change from 0004: paused subscriptions are left off the list.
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

  -- Lock first, so that servings used and pauses made at this moment are counted below.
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

-- Only change from 0005: skipping a delivery is for the owner only.
create or replace function public.update_delivery(
  p_delivery_id uuid, p_to text, p_reason_code text, p_note text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deliveries;
  v_role text;
begin
  -- Lock the subscription before the delivery, in the same order everywhere.
  perform 1 from public.subscriptions s
  where s.id = (select x.subscription_id from public.deliveries x where x.id = p_delivery_id) for update;
  select * into d from public.deliveries where id = p_delivery_id for update;
  if not found then
    raise exception 'Delivery not found';
  end if;
  select u.role into v_role from public.staff_users u
  where u.auth_user_id = p_actor and u.active and (u.role = 'owner' or u.outlet_id = d.outlet_id);
  if not found then
    raise exception 'Not allowed to change this delivery' using errcode = 'insufficient_privilege';
  end if;
  if p_to = 'skipped' and v_role <> 'owner' then
    raise exception 'Only the owner can skip a delivery' using errcode = 'insufficient_privilege';
  end if;

  if d.status = p_to then
    return false;
  end if;
  if not (case d.status
    when 'scheduled'  then p_to in ('prepared', 'dispatched', 'delivered', 'failed', 'skipped')
    when 'prepared'   then p_to in ('dispatched', 'delivered', 'failed', 'skipped')
    when 'dispatched' then p_to in ('delivered', 'failed')
    else false
  end) then
    raise exception 'Illegal delivery step: % to %', d.status, p_to;
  end if;
  if p_to in ('delivered', 'failed') and d.scheduled_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'This delivery is for a later day';
  end if;

  if p_to = 'delivered' and public.consume_delivery(d.subscription_id, d.id, p_actor) <> 'consumed' then
    raise exception 'No servings left on this subscription';
  end if;
  update public.deliveries
  set status = p_to, reason_code = p_reason_code, status_reason = p_note,
      delivered_at = case when p_to = 'delivered' then now() end
  where id = d.id;
  insert into public.delivery_status_history
    (delivery_id, from_status, to_status, reason_code, note, actor_auth_user_id)
  values (d.id, d.status, p_to, p_reason_code, p_note, p_actor);

  if p_to = 'delivered' and public.subscription_balance(d.subscription_id) = 0 then
    perform public.change_subscription_status(d.subscription_id, 'completed', 'Last serving delivered', p_actor);
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

revoke all on public.subscription_pauses from public, anon, authenticated, service_role;
grant select on public.subscription_pauses to service_role;
-- Who asked for the pause is internal, so the browser cannot read that column.
grant select (id, subscription_id, start_date, resume_date, reason, cancelled_at, created_at, updated_at)
  on public.subscription_pauses to authenticated;

revoke all on function
  public.lock_for_pause(uuid, uuid, timestamptz), public.check_pause_days(uuid, date, date, uuid),
  public.pause_subscription(uuid, date, date, text, uuid, timestamptz),
  public.change_pause(uuid, date, uuid, timestamptz), public.cancel_pause(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function
  public.pause_subscription(uuid, date, date, text, uuid, timestamptz),
  public.change_pause(uuid, date, uuid, timestamptz), public.cancel_pause(uuid, uuid, timestamptz)
  to service_role;

alter table public.subscription_pauses enable row level security;

-- Visible only with the subscription: the customer's own, the staff member's outlet, or everything for the owner.
create policy subscription_pauses_read on public.subscription_pauses
  for select to authenticated
  using (exists (select 1 from public.subscriptions s where s.id = subscription_id));

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the pauses):
--   run the create function statements for generate_deliveries from 0004 and update_delivery from 0005
--   again, as "create or replace"; then
--   drop function if exists public.pause_subscription(uuid, date, date, text, uuid, timestamptz),
--     public.change_pause(uuid, date, uuid, timestamptz), public.cancel_pause(uuid, uuid, timestamptz),
--     public.check_pause_days(uuid, date, date, uuid), public.lock_for_pause(uuid, uuid, timestamptz);
--   drop table if exists public.subscription_pauses;
-- ---------------------------------------------------------------------------
