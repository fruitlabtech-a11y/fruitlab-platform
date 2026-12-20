-- 0007_payments.sql
-- Phase 1, session 1.8: orders, payment messages from the gateway, and refunds.
-- Rules (AGENTS.md rules 4 to 6; docs/04-policy-decisions.md P5, P8 and the session 1.8 rows):
--   * the amount comes from the subscription saved by the server, never from the browser
--   * a subscription starts only through record_payment_event() or accept_flagged_payment()
--   * the same gateway message twice changes nothing
--   * an unpaid order lapses after 30 minutes (a setting per outlet); money that still arrives counts
--   * a wrong amount, or an offer the customer may no longer use, is flagged for the owner
--   * a refund is an exception by the owner: the full amount, and the remaining servings are cancelled
--   * customers see their own payments; outlet staff see none
-- The signature of a gateway message is checked in src/lib/payments BEFORE anything here is called.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

alter table public.outlets
  add column order_expiry_minutes integer not null default 30 check (order_expiry_minutes > 0);

-- One order per subscription. The customer may try to pay the same order several times.
create table public.payments (
  id                     uuid primary key default gen_random_uuid(),
  subscription_id        uuid not null unique references public.subscriptions (id),
  customer_id            uuid not null references public.customers (id),
  outlet_id              uuid not null references public.outlets (id),
  provider               text not null check (provider in ('fake', 'razorpay')),
  gateway_order_id       text,
  gateway_payment_id     text,
  amount_paise           integer not null check (amount_paise > 0),
  amount_received_paise  integer check (amount_received_paise > 0),
  method                 text,
  status                 text not null default 'initiated' check (status in (
                           'initiated', 'failed', 'successful', 'flagged', 'refunded')),
  problem                text check (problem in ('amount_mismatch', 'offer_used', 'paid_twice')),
  expires_at             timestamptz not null,
  paid_at                timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint payments_order_unique unique (provider, gateway_order_id),
  constraint payments_payment_unique unique (provider, gateway_payment_id),
  constraint flagged_has_a_problem check (status <> 'flagged' or problem is not null),
  constraint money_received_is_recorded check (
    (status in ('successful', 'flagged', 'refunded'))
    = (gateway_payment_id is not null and amount_received_paise is not null and paid_at is not null)
  )
);

create index payments_customer_idx on public.payments (customer_id);
create index payments_outlet_idx on public.payments (outlet_id);

-- Every verified gateway message, once. No card details and no full message contents.
create table public.payment_events (
  id                  uuid primary key default gen_random_uuid(),
  provider            text not null,
  gateway_event_id    text not null,
  event_type          text not null check (event_type in ('paid', 'failed')),
  gateway_order_id    text not null,
  gateway_payment_id  text,
  amount_paise        integer,
  payment_id          uuid references public.payments (id),  -- null = unknown order
  outcome             text not null,
  created_at          timestamptz not null default now(),
  constraint payment_events_once unique (provider, gateway_event_id)
);

create index payment_events_payment_idx on public.payment_events (payment_id);

create table public.refunds (
  id                 uuid primary key default gen_random_uuid(),
  payment_id         uuid not null unique references public.payments (id),
  amount_paise       integer not null check (amount_paise > 0),
  reason             text not null check (btrim(reason) <> ''),
  requested_by       uuid not null,
  status             text not null default 'requested' check (status in ('requested', 'done')),
  gateway_refund_id  text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint done_has_gateway_id check ((status = 'done') = (gateway_refund_id is not null))
);

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();
create trigger refunds_set_updated_at
  before update on public.refunds
  for each row execute function public.set_updated_at();

create trigger payments_no_delete
  before delete on public.payments
  for each row execute function public.block_modification();
create trigger payments_no_truncate
  before truncate on public.payments
  for each statement execute function public.block_modification();
create trigger payment_events_no_change
  before update or delete on public.payment_events
  for each row execute function public.block_modification();
create trigger payment_events_no_truncate
  before truncate on public.payment_events
  for each statement execute function public.block_modification();
create trigger refunds_no_delete
  before delete on public.refunds
  for each row execute function public.block_modification();
create trigger refunds_no_truncate
  before truncate on public.refunds
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Helpers (used only by the functions below)
-- ---------------------------------------------------------------------------

create function public.is_active_owner(p_actor uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_users u where u.auth_user_id = p_actor and u.active and u.role = 'owner'
  );
$$;

-- The customer is locked first, so two orders of one customer cannot both claim the new-member price.
create function public.lock_order(p_subscription_id uuid)
returns public.subscriptions
language plpgsql
set search_path = ''
as $$
declare
  s public.subscriptions;
begin
  perform 1 from public.customers c
  where c.id = (select x.customer_id from public.subscriptions x where x.id = p_subscription_id) for update;
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  return s;
end;
$$;

-- False when the customer has paid for something else since this order was priced, so that its offer no
-- longer applies: a renewal gets no offers, and only a first purchase gets the new-member price (P8).
create function public.offers_still_apply(s public.subscriptions)
returns boolean
language sql
stable
set search_path = ''
as $$
  select cardinality(s.applied_offer_ids) = 0 or not exists (
    select 1
    from public.subscriptions paid
    join public.plans paid_plan on paid_plan.id = paid.plan_id
    join public.plans this_plan on this_plan.id = s.plan_id
    where paid.customer_id = s.customer_id and paid.id <> s.id and paid.activated_at is not null
      and (
        paid_plan.subscription_type_id = this_plan.subscription_type_id
        or exists (
          select 1 from public.offers o where o.id = any (s.applied_offer_ids) and o.new_customers_only
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Orders (server only)
-- p_now exists only so that tests can choose the time.
-- ---------------------------------------------------------------------------

-- Returns the order to pay, the same one each time, or {"problem": ...} when it cannot be paid:
-- already_paid, lapsed, or offer_used (the customer must order again at the current price).
create function public.start_payment(
  p_subscription_id uuid, p_provider text, p_actor uuid, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions := public.lock_order(p_subscription_id);
  p public.payments;
  v_expires timestamptz;
begin
  if not public.is_active_owner(p_actor) and not exists (
    select 1 from public.customers c where c.id = s.customer_id and c.auth_user_id = p_actor
  ) then
    raise exception 'Not allowed to pay for this subscription' using errcode = 'insufficient_privilege';
  end if;

  select * into p from public.payments where subscription_id = s.id;
  if s.status <> 'pending_payment' or p.status in ('successful', 'flagged', 'refunded') then
    return jsonb_build_object('problem', 'already_paid');
  end if;
  select s.created_at + make_interval(mins => o.order_expiry_minutes) into v_expires
  from public.outlets o where o.id = s.outlet_id;
  if p_now >= coalesce(p.expires_at, v_expires) then
    return jsonb_build_object('problem', 'lapsed');
  end if;
  if not public.offers_still_apply(s) then
    return jsonb_build_object('problem', 'offer_used');
  end if;

  if p.id is null then
    insert into public.payments (subscription_id, customer_id, outlet_id, provider, amount_paise, expires_at)
    values (s.id, s.customer_id, s.outlet_id, p_provider, s.price_paid_paise, v_expires)
    returning * into p;
  end if;
  return jsonb_build_object('payment_id', p.id, 'amount_paise', p.amount_paise,
                            'gateway_order_id', p.gateway_order_id, 'expires_at', p.expires_at);
end;
$$;

-- Saves the gateway's order number. Returns the saved one, which is the first if this ran twice.
create function public.set_payment_order(p_payment_id uuid, p_gateway_order_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saved text;
begin
  update public.payments set gateway_order_id = coalesce(gateway_order_id, p_gateway_order_id)
  where id = p_payment_id returning gateway_order_id into v_saved;
  if v_saved is null then
    raise exception 'Payment not found';
  end if;
  return v_saved;
end;
$$;

-- ---------------------------------------------------------------------------
-- Gateway messages (server only, AFTER the signature was verified)
-- ---------------------------------------------------------------------------

-- Returns what happened: activated, failed, flagged, ignored, unknown_order or duplicate.
create function public.record_payment_event(
  p_provider text, p_event_id text, p_type text, p_order_id text, p_gateway_payment_id text,
  p_amount_paise integer, p_method text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
  p public.payments;
  v_outcome text;
  v_problem text;
begin
  if p_type is null or p_type not in ('paid', 'failed')
     or (p_type = 'paid' and (p_gateway_payment_id is null or p_amount_paise is null)) then
    raise exception 'Incomplete payment event';
  end if;

  select * into p from public.payments where provider = p_provider and gateway_order_id = p_order_id;
  if p.id is not null then
    s := public.lock_order(p.subscription_id);
    select * into p from public.payments where id = p.id for update;  -- read again, now locked
  end if;
  if exists (
    select 1 from public.payment_events where provider = p_provider and gateway_event_id = p_event_id
  ) then
    return 'duplicate';
  end if;

  if p.id is null then
    v_outcome := 'unknown_order';
  elsif p_type = 'failed' then
    v_outcome := case when p.status in ('initiated', 'failed') then 'failed' else 'ignored' end;
    if p.status = 'initiated' then
      update public.payments set status = 'failed' where id = p.id;
    end if;
  elsif p.gateway_payment_id = p_gateway_payment_id then
    v_outcome := 'ignored';  -- another message about a payment already recorded
  elsif p.gateway_payment_id is not null then
    v_outcome := 'flagged';
    update public.payments set problem = 'paid_twice' where id = p.id;
  else
    v_problem := case
      when p_amount_paise <> p.amount_paise then 'amount_mismatch'
      when not public.offers_still_apply(s) then 'offer_used'
    end;
    v_outcome := case when v_problem is null then 'activated' else 'flagged' end;
    update public.payments
    set status = case when v_problem is null then 'successful' else 'flagged' end, problem = v_problem,
        gateway_payment_id = p_gateway_payment_id, amount_received_paise = p_amount_paise,
        method = p_method, paid_at = now()
    where id = p.id;
    if v_problem is null and not public.activate_subscription(s.id) then
      raise exception 'This subscription was already active';
    end if;
  end if;

  insert into public.payment_events
    (provider, gateway_event_id, event_type, gateway_order_id, gateway_payment_id, amount_paise, payment_id, outcome)
  values (p_provider, p_event_id, p_type, p_order_id, p_gateway_payment_id, p_amount_paise, p.id, v_outcome)
  on conflict on constraint payment_events_once do nothing;
  return v_outcome;
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner decisions (server only)
-- ---------------------------------------------------------------------------

-- Accepts a flagged payment and starts the subscription. Returns false if it was already accepted.
create function public.accept_flagged_payment(p_payment_id uuid, p_reason text, p_actor uuid)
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
  update public.payments set status = 'successful', problem = null where id = p.id;
  perform public.activate_subscription(p.subscription_id);
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'payment_accepted', 'payments', p.id,
          jsonb_build_object('status', p.status, 'problem', p.problem), jsonb_build_object('reason', p_reason));
  return true;
end;
$$;

-- Starts a refund: cancels the remaining servings and open deliveries, then the server asks the gateway.
-- Repeating it returns the same refund.
create function public.request_refund(p_payment_id uuid, p_reason text, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  s public.subscriptions;
  r public.refunds;
  v_left integer;
begin
  if not public.is_active_owner(p_actor) then
    raise exception 'Only the owner can make a refund' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found';
  end if;
  s := public.lock_order(p.subscription_id);
  select * into p from public.payments where id = p_payment_id for update;

  select * into r from public.refunds where payment_id = p.id;
  if not found then
    if p.status not in ('successful', 'flagged') then
      raise exception 'There is no received money to refund';
    end if;
    insert into public.refunds (payment_id, amount_paise, reason, requested_by)
    values (p.id, p.amount_received_paise, p_reason, p_actor) returning * into r;

    if p.status = 'successful' then
      if s.status not in ('active', 'cancelled') then
        raise exception 'A subscription that is % cannot be refunded', s.status;
      end if;
      if exists (
        select 1 from public.deliveries d where d.subscription_id = s.id and d.status = 'dispatched'
      ) then
        raise exception 'A delivery is on its way; mark it delivered or failed first';
      end if;
      with affected as (
        select id, status from public.deliveries
        where subscription_id = s.id and status in ('scheduled', 'prepared') for update
      ), changed as (
        update public.deliveries d set status = 'skipped', status_reason = 'Refunded'
        from affected a where d.id = a.id
        returning d.id, a.status as from_status
      )
      insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
      select id, from_status, 'skipped', 'Refunded', p_actor from changed;

      v_left := public.subscription_balance(s.id);
      if v_left > 0 then
        insert into public.subscription_ledger (subscription_id, entry_type, quantity, reason, actor_auth_user_id)
        values (s.id, 'refund', -v_left, p_reason, p_actor);
      end if;
      perform public.change_subscription_status(s.id, 'refund_pending', p_reason, p_actor);
    end if;
    insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
    values (p_actor, 'refund_requested', 'payments', p.id,
            jsonb_build_object('amount_paise', r.amount_paise, 'reason', p_reason));
  end if;
  return jsonb_build_object('refund_id', r.id, 'amount_paise', r.amount_paise, 'status', r.status,
                            'gateway_payment_id', p.gateway_payment_id);
end;
$$;

-- Records that the gateway made the refund. Returns false if it was already recorded.
create function public.complete_refund(p_refund_id uuid, p_gateway_refund_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.refunds;
  s public.subscriptions;
begin
  select * into r from public.refunds where id = p_refund_id;
  if not found then
    raise exception 'Refund not found';
  end if;
  s := public.lock_order((select p.subscription_id from public.payments p where p.id = r.payment_id));
  select * into r from public.refunds where id = p_refund_id for update;
  if r.status = 'done' then
    return false;
  end if;
  update public.refunds set status = 'done', gateway_refund_id = p_gateway_refund_id where id = r.id;
  update public.payments set status = 'refunded' where id = r.payment_id;
  if s.status = 'refund_pending' then
    perform public.change_subscription_status(s.id, 'refunded', r.reason, r.requested_by);
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

-- A subscription now starts only through a payment.
revoke all on function public.activate_subscription(uuid) from service_role;

revoke all on public.payments, public.payment_events, public.refunds
  from public, anon, authenticated, service_role;
grant select on public.payments, public.payment_events, public.refunds to service_role;
-- Gateway numbers, flags and internal reasons stay on the server.
grant select (id, subscription_id, customer_id, amount_paise, method, status, expires_at, paid_at,
              created_at, updated_at)
  on public.payments to authenticated;
grant select (id, payment_id, amount_paise, status, created_at, updated_at) on public.refunds to authenticated;

revoke all on function
  public.is_active_owner(uuid), public.lock_order(uuid), public.offers_still_apply(public.subscriptions),
  public.start_payment(uuid, text, uuid, timestamptz), public.set_payment_order(uuid, text),
  public.record_payment_event(text, text, text, text, text, integer, text),
  public.accept_flagged_payment(uuid, text, uuid), public.request_refund(uuid, text, uuid),
  public.complete_refund(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function
  public.start_payment(uuid, text, uuid, timestamptz), public.set_payment_order(uuid, text),
  public.record_payment_event(text, text, text, text, text, integer, text),
  public.accept_flagged_payment(uuid, text, uuid), public.request_refund(uuid, text, uuid),
  public.complete_refund(uuid, text)
  to service_role;

alter table public.payments        enable row level security;
alter table public.payment_events  enable row level security;
alter table public.refunds         enable row level security;

-- A customer sees their own payments and the owner sees all; outlet staff see none.
create policy payments_read on public.payments
  for select to authenticated
  using (
    public.is_owner()
    or exists (select 1 from public.customers c where c.id = customer_id and c.auth_user_id = auth.uid())
  );

create policy refunds_read on public.refunds
  for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id));

-- Gateway messages are for the server only. The rule is written out so that the intent is clear.
create policy payment_events_no_browser on public.payment_events
  for select to authenticated
  using (false);

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the payments, messages and refunds):
--   drop table if exists public.refunds, public.payment_events, public.payments;
--   drop function if exists public.complete_refund(uuid, text), public.request_refund(uuid, text, uuid),
--     public.accept_flagged_payment(uuid, text, uuid),
--     public.record_payment_event(text, text, text, text, text, integer, text),
--     public.set_payment_order(uuid, text), public.start_payment(uuid, text, uuid, timestamptz),
--     public.offers_still_apply(public.subscriptions), public.lock_order(uuid), public.is_active_owner(uuid);
--   alter table public.outlets drop column if exists order_expiry_minutes;
--   grant execute on function public.activate_subscription(uuid) to service_role;
-- ---------------------------------------------------------------------------
