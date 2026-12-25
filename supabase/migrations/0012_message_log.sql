-- 0012_message_log.sql
-- Phase 1, prototype part of session 2.7: which messages a customer would get. Nothing is sent.
-- Rules (docs/04-policy-decisions.md, P14 message log):
--   * four messages: payment received, delivered, customer not available, delivery undone
--   * one message per event, however often it is repeated
--   * written together with the payment or the serving, so the servings left in it are always right
--   * a problem with a message never stops a payment or a delivery
--   * "undone" only when the customer was told about that delivery before
--   * each message can be switched off in message_settings
-- Only the facts are stored. The words are in src/lib/messaging/templates.ts.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.message_settings (
  event       text primary key,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger message_settings_set_updated_at
  before update on public.message_settings
  for each row execute function public.set_updated_at();

insert into public.message_settings (event) values
  ('payment_received'), ('delivered'), ('not_available'), ('delivery_undone');

create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  event            text not null references public.message_settings (event),
  customer_id      uuid not null references public.customers (id),
  subscription_id  uuid not null references public.subscriptions (id),
  delivery_id      uuid references public.deliveries (id),  -- empty for a payment
  facts            jsonb not null,  -- what the words need; no name, number or address
  created_at       timestamptz not null default now(),
  constraint one_message_per_event unique nulls not distinct (event, subscription_id, delivery_id)
);

create index notifications_created_idx on public.notifications (created_at desc);
create index notifications_customer_idx on public.notifications (customer_id);
create index notifications_subscription_idx on public.notifications (subscription_id);
create index notifications_delivery_idx on public.notifications (delivery_id);

create trigger notifications_no_change
  before update or delete on public.notifications
  for each row execute function public.block_modification();

create trigger notifications_no_truncate
  before truncate on public.notifications
  for each statement execute function public.block_modification();

-- ---------------------------------------------------------------------------
-- Writing the messages
-- ---------------------------------------------------------------------------

-- Used only by the two triggers below. A failure is a warning in the database log and nothing else.
create function public.add_notification(p_event text, p_subscription_id uuid, p_delivery_id uuid, p_facts jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (event, customer_id, subscription_id, delivery_id, facts)
  select p_event, s.customer_id, s.id, p_delivery_id, p_facts
  from public.subscriptions s
  where s.id = p_subscription_id
    and exists (select 1 from public.message_settings m where m.event = p_event and m.active)
  on conflict on constraint one_message_per_event do nothing;
end;
$$;

-- The purchase is written once, when the payment starts the subscription.
create function public.notify_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_facts jsonb;
begin
  -- Without a payment, such as an imported subscription, there is nothing to confirm.
  select jsonb_build_object(
           'plan', pl.name, 'servings', new.quantity, 'amount_paise', p.amount_received_paise,
           -- the same first day as the daily list: orders for a day close the evening before
           'first_day', (
             select min(g.n) from (
               select greatest(s.start_date, (now() at time zone 'Asia/Kolkata')::date) + i as n
               from generate_series(0, 60) i
             ) g
             where public.is_delivery_day(s.outlet_id, g.n)
               and now() < (g.n - 1 + o.daily_cutoff) at time zone 'Asia/Kolkata'))
    into v_facts
  from public.payments p
  join public.subscriptions s on s.id = p.subscription_id
  join public.plans pl on pl.id = s.plan_id
  join public.outlets o on o.id = s.outlet_id
  where p.subscription_id = new.subscription_id and p.status = 'successful';
  if found then
    perform public.add_notification('payment_received', new.subscription_id, null, v_facts);
  end if;
  return null;
exception when others then
  raise warning 'The payment message was not written: %', sqlerrm;
  return null;
end;
$$;

create trigger subscription_ledger_notify
  after insert on public.subscription_ledger
  for each row when (new.entry_type = 'purchase')
  execute function public.notify_payment();

-- Runs after the serving was used or given back, because the workflow writes the ledger first.
create function public.notify_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deliveries;
  v_event text;
begin
  v_event := case
    when new.to_status <> 'delivered' then 'delivery_undone'
    when new.reason_code = 'customer_unavailable' then 'not_available'
    else 'delivered'
  end;
  if v_event = 'delivery_undone'
     and not exists (select 1 from public.notifications n where n.delivery_id = new.delivery_id) then
    return null;
  end if;
  select * into d from public.deliveries where id = new.delivery_id;
  perform public.add_notification(v_event, d.subscription_id, d.id, jsonb_build_object(
    'day', d.scheduled_date,
    'drink', (select i.name from public.menu_items i where i.id = d.menu_item_id),
    'left', public.subscription_balance(d.subscription_id)));
  return null;
exception when others then
  raise warning 'The delivery message was not written: %', sqlerrm;
  return null;
end;
$$;

create trigger delivery_status_history_notify
  after insert on public.delivery_status_history
  for each row when ((new.to_status = 'delivered') <> (coalesce(new.from_status, '') = 'delivered'))
  execute function public.notify_delivery();

-- ---------------------------------------------------------------------------
-- Access: deny by default
-- ---------------------------------------------------------------------------

revoke all on public.message_settings, public.notifications from public, anon, authenticated, service_role;
grant select on public.message_settings, public.notifications to service_role;
grant select on public.message_settings, public.notifications to authenticated;

revoke all on function
  public.add_notification(text, uuid, uuid, jsonb), public.notify_payment(), public.notify_delivery()
  from public, anon, authenticated, service_role;

alter table public.message_settings enable row level security;
alter table public.notifications    enable row level security;

create policy message_settings_read on public.message_settings
  for select to authenticated
  using (public.is_owner());

-- A customer sees their own messages and the owner sees all; outlet staff see none.
create policy notifications_read on public.notifications
  for select to authenticated
  using (
    public.is_owner()
    or exists (select 1 from public.customers c where c.id = customer_id and c.auth_user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- Undo (staging or local only; this deletes the messages):
--   drop trigger if exists subscription_ledger_notify on public.subscription_ledger;
--   drop trigger if exists delivery_status_history_notify on public.delivery_status_history;
--   drop function if exists public.notify_payment(), public.notify_delivery(),
--     public.add_notification(text, uuid, uuid, jsonb);
--   drop table if exists public.notifications, public.message_settings;
-- ---------------------------------------------------------------------------
