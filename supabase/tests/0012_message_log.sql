-- 0012_message_log.sql
-- Tests for the message log: which event writes which message, once, and who can read it.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL MESSAGE TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2');
insert into public.outlets (id, name) values ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A');
insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a');
insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Customer Two', '+919876543211', '10000000-0000-0000-0000-00000000000a');
insert into public.subscription_types (id, name) values ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.menu_items (id, category, name, price_paise) values
  ('40000000-0000-0000-0000-000000000001', 'Test', 'Mango', 16900);
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24);

-- 1 and 4: customer one. 2 and 3: customer two; 3 has no payment. 1 starts on a Sunday that is followed by a closed day.
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select ('70000000-0000-0000-0000-00000000000' || i)::uuid,
       ('20000000-0000-0000-0000-00000000000' || case when i in (1, 4) then 1 else 2 end)::uuid,
       '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 4, 381600, 381600, '2060-01-04'
from generate_series(1, 4) as i;
insert into public.holidays (outlet_id, holiday_date, reason) values
  ('10000000-0000-0000-0000-00000000000a', '2060-01-05', 'Test');
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date, menu_item_id)
select ('80000000-0000-0000-0000-00000000000' || i)::uuid, '70000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-00000000000a', date '2020-01-01' + i,
       case when i <> 2 then '40000000-0000-0000-0000-000000000001'::uuid end
from generate_series(1, 6) as i;

do $$
declare
  s constant text := '70000000-0000-0000-0000-00000000000';
  d constant text := '80000000-0000-0000-0000-00000000000';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  staff_user constant uuid := '00000000-0000-0000-0000-0000000000a2';
  got jsonb;
  n int;
  t text;
begin
  if extract(isodow from date '2060-01-04') <> 7 then raise exception 'FAIL: the test needs a Sunday'; end if;
  execute 'set local role service_role';

  -- paying writes one message with the amount received and the first real delivery day
  perform public.record_outlet_payment((s || 1)::uuid, 'fake', 'cash', null, owner_user);
  if public.record_outlet_payment((s || 1)::uuid, 'fake', 'cash', null, owner_user) = 'activated' then
    raise exception 'FAIL: paid twice';
  end if;
  select jsonb_agg(jsonb_build_array(event, customer_id, facts)) into got from public.notifications where subscription_id = (s || 1)::uuid;
  if got is distinct from jsonb_build_array(jsonb_build_array('payment_received', '20000000-0000-0000-0000-000000000001',
       '{"plan": "Test Plan", "servings": 4, "amount_paise": 381600, "first_day": "2060-01-06"}'::jsonb)) then
    raise exception 'FAIL: the payment message is %', got;
  end if;

  -- steps before delivery, a problem and a skip say nothing
  perform public.update_delivery((d || 1)::uuid, 'prepared', null, null, staff_user);
  perform public.update_delivery((d || 1)::uuid, 'dispatched', null, null, staff_user);
  perform public.update_delivery((d || 5)::uuid, 'failed', 'late', null, staff_user);
  perform public.update_delivery((d || 6)::uuid, 'skipped', null, 'Test', owner_user);
  select count(*) into n from public.notifications where delivery_id is not null;
  if n <> 0 then raise exception 'FAIL: % messages before anything was delivered', n; end if;

  -- delivered, with a second tap; then without a drink; then the customer was away
  perform public.update_delivery((d || 1)::uuid, 'delivered', null, null, staff_user);
  perform public.update_delivery((d || 1)::uuid, 'delivered', null, null, staff_user);
  perform public.update_delivery((d || 2)::uuid, 'delivered', null, null, staff_user);
  perform public.update_delivery((d || 3)::uuid, 'delivered', 'customer_unavailable', null, staff_user);
  -- undone, also twice: the serving is back
  perform public.undo_delivery((d || 3)::uuid, 'Test', owner_user);
  perform public.undo_delivery((d || 3)::uuid, 'Test', owner_user);
  select string_agg(right(delivery_id::text, 1) || ' ' || event || ' ' || (facts ->> 'day') || ' ' || coalesce(facts ->> 'drink', '-')
                    || ' ' || (facts ->> 'left'), ', ' order by delivery_id, event desc)
    into t from public.notifications where delivery_id is not null;
  if t is distinct from '1 delivered 2020-01-02 Mango 3, 2 delivered 2020-01-03 - 2, '
       || '3 not_available 2020-01-04 Mango 1, 3 delivery_undone 2020-01-04 Mango 2' then
    raise exception 'FAIL: the delivery messages are %', t;
  end if;
  execute 'reset role';

  -- switched off: no message, and undoing it says nothing either
  update public.message_settings set active = false where event = 'delivered';
  execute 'set local role service_role';
  perform public.update_delivery((d || 4)::uuid, 'delivered', null, null, staff_user);
  perform public.undo_delivery((d || 4)::uuid, 'Test', owner_user);
  if exists (select 1 from public.notifications where delivery_id = (d || 4)::uuid) then
    raise exception 'FAIL: a message that is switched off was written';
  end if;
  perform public.record_outlet_payment((s || 2)::uuid, 'fake', 'cash', null, owner_user);
  execute 'reset role';

  -- a subscription that starts without a payment, such as an imported one, says nothing
  perform public.activate_subscription((s || 3)::uuid);
  if exists (select 1 from public.notifications where subscription_id = (s || 3)::uuid) then
    raise exception 'FAIL: a payment message without a payment';
  end if;

  -- when messages are broken, paying and delivering still work
  update public.message_settings set active = true;
  alter table public.notifications add constraint broken check (false) not valid;
  insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date) values
    ((d || 7)::uuid, (s || 1)::uuid, '10000000-0000-0000-0000-00000000000a', '2020-01-09');
  execute 'set local role service_role';
  if public.record_outlet_payment((s || 4)::uuid, 'fake', 'cash', null, owner_user) <> 'activated'
     or not public.update_delivery((d || 7)::uuid, 'delivered', null, null, staff_user) then
    raise exception 'FAIL: a broken message stopped the work';
  end if;
  execute 'reset role';
  if public.subscription_balance((s || 4)::uuid) <> 4 or public.subscription_balance((s || 1)::uuid) <> 1 then
    raise exception 'FAIL: a broken message changed the servings';
  end if;
  if exists (select 1 from public.subscription_problems() x where x::text like '%70000000-0000-0000-0000-00000000000%') then
    raise exception 'FAIL: the servings do not fit the subscriptions';
  end if;
end $$;

-- who can read: a customer their own, the owner all, outlet staff and strangers none; nobody can write
do $$
declare
  who record;
  n int;
  t text;
  writes constant text[] := array[
    'insert into public.notifications default values',
    'update public.notifications set facts = null',
    'delete from public.notifications',
    'update public.message_settings set active = false',
    'select public.add_notification(null, null, null, null)'
  ];
begin
  for who in select * from (values
    ('customer one', '00000000-0000-0000-0000-0000000000c1', 5, 0),
    ('customer two', '00000000-0000-0000-0000-0000000000c2', 1, 0),
    ('outlet staff', '00000000-0000-0000-0000-0000000000a2', 0, 0),
    ('owner',        '00000000-0000-0000-0000-0000000000a1', 6, 4),
    ('a stranger',   '00000000-0000-0000-0000-0000000000ff', 0, 0)
  ) as v (name, id, messages, settings) loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.notifications where subscription_id::text like '70000000-0000-0000-0000-00000000000%';
    if n <> who.messages then raise exception 'FAIL: % sees % messages, expected %', who.name, n, who.messages; end if;
    select count(*) into n from public.message_settings;
    if n <> who.settings then raise exception 'FAIL: % sees % settings, expected %', who.name, n, who.settings; end if;
    foreach t in array writes loop
      begin
        execute t;
        raise exception 'FAIL: % could run: %', who.name, t;
      exception when insufficient_privilege then null;
      end;
    end loop;
    execute 'reset role';
  end loop;

  execute 'set local role anon';
  foreach t in array writes || array['select id from public.notifications', 'select event from public.message_settings'] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';

  execute 'set local role service_role';
  foreach t in array writes loop
    begin
      execute t;
      raise exception 'FAIL: the server could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';

  foreach t in array array['delete from public.notifications', 'truncate public.notifications'] loop
    begin
      execute t;
      raise exception 'FAIL: this was allowed: %', t;
    exception when raise_exception then
      if sqlerrm not like '%append-only%' then raise; end if;
    end;
  end loop;
end $$;

select 'ALL MESSAGE TESTS PASSED' as result;

rollback;
