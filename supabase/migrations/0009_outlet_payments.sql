-- 0009_outlet_payments.sql
-- Phase 1, session 1.9 part 3: cash or UPI taken at the outlet, and clearing a double payment.
-- Rules (docs/04-policy-decisions.md, the session 1.9 part 3 rows):
--   * only the owner records money taken at an outlet, always the full price of an order that is still open
--   * the amount comes from the saved order, never from the browser
--   * UPI needs its 12-digit reference number, which can be used only once
--   * such a payment is refunded by hand: the refund stays open until the owner confirms the money was returned
--   * accepting a flagged payment that was also paid twice keeps the paid_twice warning
--   * nothing is deleted; a payment recorded by mistake is corrected with a refund
--   * repeating an action changes nothing
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- gateway_payment_id holds our own number for these payments, so a later online payment of the same order
-- is still noticed as paid twice.
alter table public.payments
  add column taken_at_outlet boolean not null default false,
  add column recorded_by uuid,
  add constraint outlet_payment_is_complete check (
    taken_at_outlet = (recorded_by is not null)
    and (not taken_at_outlet or coalesce(method, '') in ('cash', 'upi'))
  );

create unique index payments_outlet_reference_once on public.payments (gateway_payment_id) where taken_at_outlet;

-- Starts the subscription. Returns activated, or why not: already_paid, lapsed or offer_used.
-- p_now exists only so that tests can choose the time.
create function public.record_outlet_payment(
  p_subscription_id uuid, p_provider text, p_method text, p_reference text, p_actor uuid,
  p_now timestamptz default now())
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order jsonb;
  v_payment_id uuid;
  v_number text;
begin
  if not public.is_active_owner(p_actor) then
    raise exception 'Only the owner can record a payment' using errcode = 'insufficient_privilege';
  end if;
  if p_method is null or p_method not in ('cash', 'upi') then
    raise exception 'Choose cash or UPI';
  end if;
  if p_method = 'upi' and coalesce(p_reference, '') !~ '^[0-9]{12}$' then
    raise exception 'A UPI reference number has 12 digits';
  end if;

  -- The same checks as paying online. This also locks the order.
  v_order := public.start_payment(p_subscription_id, p_provider, p_actor, p_now);
  if v_order ? 'problem' then
    return v_order ->> 'problem';
  end if;
  v_payment_id := (v_order ->> 'payment_id')::uuid;
  v_number := case p_method when 'upi' then 'outlet_upi_' || p_reference else 'outlet_cash_' || v_payment_id end;
  if exists (select 1 from public.payments where taken_at_outlet and gateway_payment_id = v_number) then
    raise exception 'This UPI reference number was already recorded for another order';
  end if;

  update public.payments
  set status = 'successful', gateway_payment_id = v_number, amount_received_paise = amount_paise,
      method = p_method, paid_at = now(), taken_at_outlet = true, recorded_by = p_actor
  where id = v_payment_id;
  if not public.activate_subscription(p_subscription_id) then
    raise exception 'This subscription was already active';
  end if;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
  values (p_actor, 'outlet_payment_recorded', 'payments', v_payment_id,
          jsonb_build_object('method', p_method, 'amount_paise', (v_order ->> 'amount_paise')::integer));
  return 'activated';
end;
$$;

-- The owner returned the money of an outlet payment by hand. Returns false if that was already recorded.
create function public.confirm_outlet_refund(p_payment_id uuid, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund_id uuid;
  v_done boolean;
begin
  if not public.is_active_owner(p_actor) then
    raise exception 'Only the owner can confirm a refund' using errcode = 'insufficient_privilege';
  end if;
  select r.id into v_refund_id
  from public.refunds r join public.payments p on p.id = r.payment_id
  where p.id = p_payment_id and p.taken_at_outlet;
  if not found then
    raise exception 'There is no outlet refund waiting for this payment';
  end if;
  v_done := public.complete_refund(v_refund_id, 'outlet_refund_' || v_refund_id);
  if v_done then
    insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id)
    values (p_actor, 'outlet_refund_confirmed', 'payments', p_payment_id);
  end if;
  return v_done;
end;
$$;

-- The owner returned the second payment in the gateway's own dashboard. Returns false if there is nothing
-- to clear. The gateway's messages about both payments stay in payment_events.
create function public.clear_paid_twice(p_payment_id uuid, p_note text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
begin
  if not public.is_active_owner(p_actor) then
    raise exception 'Only the owner can clear a double payment' using errcode = 'insufficient_privilege';
  end if;
  if btrim(coalesce(p_note, '')) = '' then
    raise exception 'A note is needed';
  end if;
  select * into p from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found';
  end if;
  if p.problem is distinct from 'paid_twice' then
    return false;
  end if;
  if p.status = 'flagged' then
    raise exception 'Accept or refund this payment first';
  end if;
  update public.payments set problem = null where id = p.id;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'paid_twice_cleared', 'payments', p.id,
          jsonb_build_object('problem', p.problem), jsonb_build_object('note', p_note));
  return true;
end;
$$;

-- As in 0007, except that the paid_twice warning stays until clear_paid_twice(). Its access is unchanged.
create or replace function public.accept_flagged_payment(p_payment_id uuid, p_reason text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
begin
  if not public.is_active_owner(p_actor) then
    raise exception 'Only the owner can accept a payment' using errcode = 'insufficient_privilege';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'A reason is needed';
  end if;
  select * into p from public.payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found';
  end if;
  perform public.lock_order(p.subscription_id);
  select * into p from public.payments where id = p_payment_id for update;

  if p.status = 'successful' then
    return false;
  end if;
  if p.status <> 'flagged' or exists (select 1 from public.refunds r where r.payment_id = p.id) then
    raise exception 'Only a flagged payment that is not being refunded can be accepted';
  end if;
  update public.payments
  set status = 'successful', problem = case when p.problem = 'paid_twice' then p.problem end
  where id = p.id;
  perform public.activate_subscription(p.subscription_id);
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'payment_accepted', 'payments', p.id,
          jsonb_build_object('status', p.status, 'problem', p.problem), jsonb_build_object('reason', p_reason));
  return true;
end;
$$;

revoke all on function
  public.record_outlet_payment(uuid, text, text, text, uuid, timestamptz),
  public.confirm_outlet_refund(uuid, uuid), public.clear_paid_twice(uuid, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.record_outlet_payment(uuid, text, text, text, uuid, timestamptz),
  public.confirm_outlet_refund(uuid, uuid), public.clear_paid_twice(uuid, text, uuid)
  to service_role;

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this forgets who recorded outlet payments):
--   drop function if exists public.record_outlet_payment(uuid, text, text, text, uuid, timestamptz),
--     public.confirm_outlet_refund(uuid, uuid), public.clear_paid_twice(uuid, text, uuid);
--   run accept_flagged_payment() from 0007 again, with "create or replace";
--   drop index if exists public.payments_outlet_reference_once;
--   alter table public.payments drop constraint if exists outlet_payment_is_complete,
--     drop column if exists taken_at_outlet, drop column if exists recorded_by;
-- ---------------------------------------------------------------------------
