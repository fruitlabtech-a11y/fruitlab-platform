-- 0005_delivery_workflow.sql
-- Phase 1, session 1.6: delivery steps, failures and corrections.
-- Rules (AGENTS.md rules 2 to 4; docs/04-policy-decisions.md P4):
--   * only "delivered" uses a serving, and both are saved together or not at all
--   * repeating a step changes nothing
--   * a failure is Fruit Lab's fault, needs a reason and uses no serving
--   * a customer who was not available counts as delivered, recorded with that reason
--   * outlet staff act only for their own outlet; only the owner can undo a delivery
--   * using the last serving completes the subscription; undoing it opens it again
--   * every step is recorded with the person and the time
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------

alter table public.deliveries
  add column reason_code text,
  add column delivered_at timestamptz,
  add constraint reason_fits_status check (
    case status
      when 'failed' then coalesce(reason_code, '') in ('late', 'wrong_item', 'spoiled', 'other')
                         and (reason_code <> 'other' or btrim(coalesce(status_reason, '')) <> '')
      when 'delivered' then coalesce(reason_code, 'customer_unavailable') = 'customer_unavailable'
      when 'skipped' then reason_code is null and btrim(coalesce(status_reason, '')) <> ''
      else reason_code is null
    end
  );

create table public.delivery_status_history (
  id                  uuid primary key default gen_random_uuid(),
  delivery_id         uuid not null references public.deliveries (id),
  from_status         text not null,
  to_status           text not null,
  reason_code         text,
  note                text,
  actor_auth_user_id  uuid,
  created_at          timestamptz not null default now()
);

create index delivery_status_history_delivery_idx on public.delivery_status_history (delivery_id);

create trigger delivery_status_history_no_change
  before update or delete on public.delivery_status_history
  for each row execute function public.block_modification();

create trigger delivery_status_history_no_truncate
  before truncate on public.delivery_status_history
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Changed rules from 0003: a completed subscription can be corrected
-- ---------------------------------------------------------------------------

-- Only change: a delivery can also be reversed while the subscription is completed.
create or replace function public.guard_ledger_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  s public.subscriptions;
begin
  -- Locking the subscription makes simultaneous entries wait for each other.
  select * into s from public.subscriptions where id = new.subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;

  if not (case
    when new.entry_type = 'purchase' then s.status = 'pending_payment'
    when new.entry_type = 'delivery_consumed' then s.status in ('active', 'paused')
    when new.entry_type = 'delivery_reversal' then s.status in ('active', 'paused', 'completed')
    else s.status in ('active', 'paused', 'cancelled', 'refund_pending')
  end) then
    raise exception 'A % entry is not allowed while the subscription is %', new.entry_type, s.status;
  end if;

  if new.entry_type = 'purchase' and new.quantity <> s.total_servings then
    raise exception 'The purchase entry must match the servings bought';
  end if;

  if new.entry_type = 'delivery_reversal' and not exists (
    select 1 from public.subscription_ledger l
    where l.subscription_id = new.subscription_id
      and l.delivery_id = new.delivery_id and l.entry_type = 'delivery_consumed'
  ) then
    raise exception 'Only a consumed delivery can be reversed';
  end if;

  if public.subscription_balance(new.subscription_id) + new.quantity < 0 then
    raise exception 'The balance cannot go below zero';
  end if;
  return new;
end;
$$;

-- Two changes: paused can become completed (the last delivery may be confirmed after a pause began),
-- and completed can become active again, but only when a reversal has given a serving back.
create or replace function public.guard_subscription()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending_payment' or new.activated_at is not null then
      raise exception 'A new subscription must start as pending_payment';
    end if;
    return new;
  end if;

  -- Only the status may change; the price, servings, plan and customer are fixed at purchase.
  if (to_jsonb(new) - array['status', 'activated_at', 'updated_at'])
     is distinct from (to_jsonb(old) - array['status', 'activated_at', 'updated_at']) then
    raise exception 'Only the status of a subscription can change';
  end if;
  new.activated_at := old.activated_at;
  if new.status = old.status then
    return new;
  end if;

  if not (case old.status
    when 'pending_payment' then new.status = 'active'
    when 'active'          then new.status in ('paused', 'completed', 'expired', 'cancelled', 'refund_pending')
    when 'paused'          then new.status in ('active', 'completed')
    when 'completed'       then new.status = 'active' and public.subscription_balance(new.id) > 0
    when 'cancelled'       then new.status = 'refund_pending'
    when 'refund_pending'  then new.status = 'refunded'
    else false
  end) then
    raise exception 'Illegal status change: % to %', old.status, new.status;
  end if;

  if old.status = 'pending_payment' then
    if not exists (
      select 1 from public.subscription_ledger l
      where l.subscription_id = new.id and l.entry_type = 'purchase'
    ) then
      raise exception 'A subscription cannot become active without its purchase entry';
    end if;
    new.activated_at := now();
  end if;

  if new.status in ('completed', 'expired', 'refunded') and public.subscription_balance(new.id) <> 0 then
    raise exception 'A subscription with servings left cannot become %', new.status;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Delivery steps (server only)
-- ---------------------------------------------------------------------------

-- Moves a delivery to its next step for a staff member or the owner.
-- Returns true if it changed, false if it already had that status (a second tap).
create function public.update_delivery(
  p_delivery_id uuid, p_to text, p_reason_code text, p_note text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deliveries;
begin
  -- Lock the subscription before the delivery, in the same order everywhere.
  perform 1 from public.subscriptions s
  where s.id = (select x.subscription_id from public.deliveries x where x.id = p_delivery_id) for update;
  select * into d from public.deliveries where id = p_delivery_id for update;
  if not found then
    raise exception 'Delivery not found';
  end if;
  if not exists (
    select 1 from public.staff_users u
    where u.auth_user_id = p_actor and u.active and (u.role = 'owner' or u.outlet_id = d.outlet_id)
  ) then
    raise exception 'Not allowed to change this delivery' using errcode = 'insufficient_privilege';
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

-- Corrects a delivery marked delivered by mistake: gives the serving back and marks the delivery skipped.
-- Owner only. Returns true if undone now, false if it had already been undone.
create function public.undo_delivery(p_delivery_id uuid, p_reason text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deliveries;
  v_result text;
begin
  if not exists (
    select 1 from public.staff_users u
    where u.auth_user_id = p_actor and u.active and u.role = 'owner'
  ) then
    raise exception 'Only the owner can undo a delivery' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.subscriptions s
  where s.id = (select x.subscription_id from public.deliveries x where x.id = p_delivery_id) for update;
  select * into d from public.deliveries where id = p_delivery_id for update;
  if not found then
    raise exception 'Delivery not found';
  end if;

  v_result := public.reverse_delivery(d.subscription_id, d.id, p_reason, p_actor);
  if v_result = 'already_reversed' then
    return false;
  elsif v_result <> 'reversed' then
    raise exception 'This delivery was not marked delivered';
  end if;

  update public.deliveries
  set status = 'skipped', reason_code = null, status_reason = 'Undone: ' || p_reason, delivered_at = null
  where id = d.id;
  insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
  values (d.id, d.status, 'skipped', 'Undone: ' || p_reason, p_actor);

  if exists (select 1 from public.subscriptions s where s.id = d.subscription_id and s.status = 'completed') then
    perform public.change_subscription_status(
      d.subscription_id, 'active', 'Delivery undone: ' || p_reason, p_actor);
  end if;
  return true;
end;
$$;

-- Only change from 0004: skipped deliveries are also written to the history.
create or replace function public.close_day(p_outlet_id uuid, p_date date, p_reason text, p_actor uuid)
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

  with affected as (
    select id, status from public.deliveries
    where scheduled_date = p_date and status in ('scheduled', 'prepared')
      and (p_outlet_id is null or outlet_id = p_outlet_id)
    for update
  ), changed as (
    update public.deliveries d set status = 'skipped', status_reason = 'Closed: ' || p_reason
    from affected a where d.id = a.id
    returning d.id, a.status as from_status
  )
  insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
  select id, from_status, 'skipped', 'Closed: ' || p_reason, p_actor from changed;
  get diagnostics v_skipped = row_count;

  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
  values (p_actor, 'day_closed', 'outlets', p_outlet_id,
          jsonb_build_object('date', p_date, 'reason', p_reason, 'deliveries_skipped', v_skipped));
  return v_skipped;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

-- Servings are now used and given back only through the two functions above.
revoke all on function
  public.consume_delivery(uuid, uuid, uuid), public.reverse_delivery(uuid, uuid, text, uuid)
  from service_role;

revoke all on function
  public.update_delivery(uuid, text, text, text, uuid), public.undo_delivery(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.update_delivery(uuid, text, text, text, uuid), public.undo_delivery(uuid, text, uuid)
  to service_role;

-- Notes are written by staff for staff, so the browser cannot read that column.
revoke select on public.deliveries from authenticated;
grant select (id, subscription_id, outlet_id, scheduled_date, menu_item_id, status, reason_code,
              delivered_at, created_at, updated_at)
  on public.deliveries to authenticated;

revoke all on public.delivery_status_history from public, anon, authenticated, service_role;
grant select on public.delivery_status_history to authenticated, service_role;
alter table public.delivery_status_history enable row level security;

-- The owner sees all history; outlet staff see their outlet's; customers see none.
create policy delivery_status_history_read on public.delivery_status_history
  for select to authenticated
  using (
    public.is_owner()
    or exists (
      select 1 from public.deliveries d
      where d.id = delivery_id and d.outlet_id = public.staff_outlet_id()
    )
  );

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the history and the reasons):
--   drop function if exists public.update_delivery(uuid, text, text, text, uuid),
--     public.undo_delivery(uuid, text, uuid);
--   drop table if exists public.delivery_status_history;
--   alter table public.deliveries drop constraint if exists reason_fits_status,
--     drop column if exists reason_code, drop column if exists delivered_at;
--   grant select on public.deliveries to authenticated;
--   grant execute on function public.consume_delivery(uuid, uuid, uuid),
--     public.reverse_delivery(uuid, uuid, text, uuid) to service_role;
--   then run the create function statements for guard_ledger_entry and guard_subscription from 0003
--   and close_day from 0004 again, as "create or replace".
-- ---------------------------------------------------------------------------
