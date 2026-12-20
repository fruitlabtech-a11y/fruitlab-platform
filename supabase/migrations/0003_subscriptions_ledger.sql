-- 0003_subscriptions_ledger.sql
-- Phase 1, session 1.4: subscriptions and the servings ledger.
-- Principles (AGENTS.md rules 1 to 7; docs/05-data-model.md):
--   * servings left = sum of the ledger quantities; no running total is stored
--   * the ledger is append-only; a mistake is corrected by a reversing entry
--   * the price paid is copied onto the subscription and can never change
--   * nobody, not even server code, can write the ledger or change a status directly:
--     the only way is through the functions below, which the browser cannot call
--
-- Not here yet: start and end dates and the deliveries table (1.5), pauses (1.7), payments (1.8),
-- imported subscriptions (1.12).
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.subscriptions (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid not null references public.customers (id),
  plan_id            uuid not null references public.plans (id),
  outlet_id          uuid not null references public.outlets (id),
  status             text not null default 'pending_payment' check (status in (
                       'pending_payment', 'active', 'paused', 'completed', 'expired',
                       'cancelled', 'refund_pending', 'refunded')),
  total_servings     integer not null check (total_servings > 0),
  list_price_paise   integer not null check (list_price_paise > 0),
  discount_paise     integer not null default 0 check (discount_paise >= 0),
  price_paid_paise   integer not null check (price_paid_paise > 0),
  applied_offer_ids  uuid[] not null default '{}',  -- more than one only when offers combine
  source             text not null default 'app' check (source in ('app', 'admin')),
  activated_at       timestamptz,                   -- set once, when payment is confirmed
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint price_adds_up check (price_paid_paise = list_price_paise - discount_paise)
);

create index subscriptions_customer_idx on public.subscriptions (customer_id);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create index subscriptions_outlet_status_idx on public.subscriptions (outlet_id, status);

create table public.subscription_ledger (
  id                  uuid primary key default gen_random_uuid(),
  subscription_id     uuid not null references public.subscriptions (id),
  entry_type          text not null,
  quantity            integer not null,
  delivery_id         uuid,   -- linked to the deliveries table in session 1.5
  reason              text,
  actor_auth_user_id  uuid,   -- null = the system
  created_at          timestamptz not null default now(),
  constraint entry_is_valid check (
    case entry_type
      when 'purchase'          then quantity > 0
      when 'delivery_consumed' then quantity = -1
      when 'delivery_reversal' then quantity = 1
      when 'adjustment'        then quantity <> 0
      when 'forfeit'           then quantity < 0
      when 'refund'            then quantity < 0
      else false
    end
  ),
  constraint delivery_only_on_delivery_entries check (
    (delivery_id is not null) = (entry_type in ('delivery_consumed', 'delivery_reversal'))
  ),
  constraint corrections_need_reason_and_person check (
    entry_type not in ('delivery_reversal', 'adjustment')
    or (btrim(coalesce(reason, '')) <> '' and actor_auth_user_id is not null)
  )
);

create index subscription_ledger_subscription_idx on public.subscription_ledger (subscription_id);
-- A delivery is consumed at most once and reversed at most once; a subscription is bought once.
create unique index ledger_one_consumption_per_delivery
  on public.subscription_ledger (delivery_id) where entry_type = 'delivery_consumed';
create unique index ledger_one_reversal_per_delivery
  on public.subscription_ledger (delivery_id) where entry_type = 'delivery_reversal';
create unique index ledger_one_purchase_per_subscription
  on public.subscription_ledger (subscription_id) where entry_type = 'purchase';

-- ---------------------------------------------------------------------------
-- Rules the database enforces on every write
-- ---------------------------------------------------------------------------

-- The same sum as remainingServings() in src/lib/ledger/balance.ts. Used only to enforce the rules here;
-- screens and reports use the TypeScript module.
create function public.subscription_balance(p_subscription_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(quantity), 0)::integer
  from public.subscription_ledger where subscription_id = p_subscription_id;
$$;

create function public.guard_ledger_entry()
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
    when new.entry_type in ('delivery_consumed', 'delivery_reversal') then s.status in ('active', 'paused')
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

create function public.guard_subscription()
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
    when 'paused'          then new.status = 'active'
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

create trigger subscription_ledger_guard
  before insert on public.subscription_ledger
  for each row execute function public.guard_ledger_entry();

create trigger subscription_ledger_no_change
  before update or delete on public.subscription_ledger
  for each row execute function public.block_modification();

create trigger subscription_ledger_no_truncate
  before truncate on public.subscription_ledger
  for each statement execute function public.block_modification();

create trigger subscriptions_guard
  before insert or update on public.subscriptions
  for each row execute function public.guard_subscription();

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

create trigger subscriptions_no_delete
  before delete on public.subscriptions
  for each row execute function public.block_modification();

create trigger subscriptions_no_truncate
  before truncate on public.subscriptions
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- The only ways to change a subscription or its ledger (server only, all safe to repeat)
-- ---------------------------------------------------------------------------

-- Call ONLY after the server has verified the payment (session 1.8).
-- Returns true if it activated now, false if it had already been activated.
create function public.activate_subscription(p_subscription_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
begin
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if s.activated_at is not null then
    return false;
  end if;

  insert into public.subscription_ledger (subscription_id, entry_type, quantity)
  values (s.id, 'purchase', s.total_servings);
  update public.subscriptions set status = 'active' where id = s.id;
  insert into public.audit_logs (action, entity, entity_id, before_data, after_data)
  values ('subscription_activated', 'subscriptions', s.id,
          jsonb_build_object('status', s.status), jsonb_build_object('status', 'active'));
  return true;
end;
$$;

-- Every other status change. Returns false if the subscription already has that status.
create function public.change_subscription_status(
  p_subscription_id uuid, p_to text, p_reason text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
begin
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if s.status = p_to then
    return false;
  end if;

  update public.subscriptions set status = p_to where id = s.id;
  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'subscription_status_changed', 'subscriptions', s.id,
          jsonb_build_object('status', s.status), jsonb_build_object('status', p_to, 'reason', p_reason));
  return true;
end;
$$;

-- Uses one serving for a confirmed delivery.
-- Returns 'consumed', 'already_consumed' (a repeat; nothing changes) or 'no_balance'.
-- Paused is accepted because staff may confirm the last delivery after a pause has begun.
create function public.consume_delivery(p_subscription_id uuid, p_delivery_id uuid, p_actor uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_consumed_for uuid;
begin
  perform 1 from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;

  select subscription_id into v_consumed_for from public.subscription_ledger
  where delivery_id = p_delivery_id and entry_type = 'delivery_consumed';
  if v_consumed_for = p_subscription_id then
    return 'already_consumed';
  elsif v_consumed_for is not null then
    raise exception 'This delivery belongs to another subscription';
  end if;

  if public.subscription_balance(p_subscription_id) < 1 then
    return 'no_balance';
  end if;
  insert into public.subscription_ledger (subscription_id, entry_type, quantity, delivery_id, actor_auth_user_id)
  values (p_subscription_id, 'delivery_consumed', -1, p_delivery_id, p_actor);
  return 'consumed';
end;
$$;

-- Gives back the serving of a delivery confirmed by mistake.
-- Returns 'reversed', 'already_reversed' or 'not_consumed'.
create function public.reverse_delivery(
  p_subscription_id uuid, p_delivery_id uuid, p_reason text, p_actor uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;

  if not exists (
    select 1 from public.subscription_ledger
    where subscription_id = p_subscription_id and delivery_id = p_delivery_id
      and entry_type = 'delivery_consumed'
  ) then
    return 'not_consumed';
  end if;
  if exists (
    select 1 from public.subscription_ledger
    where delivery_id = p_delivery_id and entry_type = 'delivery_reversal'
  ) then
    return 'already_reversed';
  end if;

  insert into public.subscription_ledger
    (subscription_id, entry_type, quantity, delivery_id, reason, actor_auth_user_id)
  values (p_subscription_id, 'delivery_reversal', 1, p_delivery_id, p_reason, p_actor);
  return 'reversed';
end;
$$;

-- Health check: lists subscriptions whose status does not fit their ledger. Should always be empty.
create function public.subscription_problems()
returns table (subscription_id uuid, status text, balance integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.status, b.balance
  from public.subscriptions s
  cross join lateral (
    select coalesce(sum(l.quantity), 0)::integer as balance,
           coalesce(sum(l.quantity) filter (where l.entry_type = 'purchase'), 0) as purchased
    from public.subscription_ledger l where l.subscription_id = s.id
  ) b
  where b.balance < 0
     or b.purchased <> (case when s.status = 'pending_payment' then 0 else s.total_servings end)
     or (s.status = 'pending_payment') <> (s.activated_at is null)
     or (s.status in ('completed', 'expired', 'refunded') and b.balance <> 0);
$$;

-- ---------------------------------------------------------------------------
-- Deny by default, then grant only what is needed
-- ---------------------------------------------------------------------------

revoke all on public.subscriptions, public.subscription_ledger
  from public, anon, authenticated, service_role;

grant select on public.subscriptions to authenticated;
-- Correction reasons and staff ids are internal, so the browser cannot read those two columns.
grant select (id, subscription_id, entry_type, quantity, delivery_id, created_at)
  on public.subscription_ledger to authenticated;

-- Server code may read both tables and create pending subscriptions, nothing more.
grant select, insert on public.subscriptions to service_role;
grant select on public.subscription_ledger to service_role;

revoke all on function
  public.subscription_balance(uuid), public.guard_ledger_entry(), public.guard_subscription(),
  public.activate_subscription(uuid), public.change_subscription_status(uuid, text, text, uuid),
  public.consume_delivery(uuid, uuid, uuid), public.reverse_delivery(uuid, uuid, text, uuid),
  public.subscription_problems()
  from public, anon, authenticated, service_role;

grant execute on function
  public.activate_subscription(uuid), public.change_subscription_status(uuid, text, text, uuid),
  public.consume_delivery(uuid, uuid, uuid), public.reverse_delivery(uuid, uuid, text, uuid),
  public.subscription_problems()
  to service_role;

alter table public.subscriptions        enable row level security;
alter table public.subscription_ledger  enable row level security;

-- A customer sees their own; outlet staff see their outlet's; the owner sees all.
create policy subscriptions_read on public.subscriptions
  for select to authenticated
  using (
    public.is_owner()
    or outlet_id = public.staff_outlet_id()
    or exists (select 1 from public.customers c where c.id = customer_id and c.auth_user_id = auth.uid())
  );

-- The lookup obeys the rule above, so ledger rows are visible only with their subscription.
create policy subscription_ledger_read on public.subscription_ledger
  for select to authenticated
  using (exists (select 1 from public.subscriptions s where s.id = subscription_id));

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the tables and ALL their data):
--   drop table if exists public.subscription_ledger, public.subscriptions;
--   drop function if exists public.activate_subscription(uuid),
--     public.change_subscription_status(uuid, text, text, uuid), public.consume_delivery(uuid, uuid, uuid),
--     public.reverse_delivery(uuid, uuid, text, uuid), public.subscription_problems(),
--     public.guard_ledger_entry(), public.guard_subscription(), public.subscription_balance(uuid);
-- ---------------------------------------------------------------------------
