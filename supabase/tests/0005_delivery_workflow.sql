-- 0005_delivery_workflow.sql
-- Tests for delivery steps, failures, corrections and access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL DELIVERY WORKFLOW TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2');

insert into public.outlets (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A'),
  ('10000000-0000-0000-0000-00000000000b', 'Test Outlet B');

insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-0000000000a3', 'outlet_staff', '10000000-0000-0000-0000-00000000000b');

insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Customer Two', '+919876543211', '10000000-0000-0000-0000-00000000000b');

insert into public.subscription_types (id, name) values
  ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24);

-- subscription 1: outlet A, three servings; subscription 2: outlet B, 24 servings
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date) values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a',  3, 381600, 381600, '2020-01-01'),
  ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 24, 381600, 381600, '2020-01-01');

-- deliveries 1 to 7 of subscription 1 are in the past; 8 and 9 are far in the future
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date)
select ('80000000-0000-0000-0000-00000000000' || i)::uuid, '70000000-0000-0000-0000-000000000001',
       '10000000-0000-0000-0000-00000000000a', date '2020-01-01' + i
from generate_series(1, 7) as i;
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date) values
  ('80000000-0000-0000-0000-000000000008', '70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', '2030-01-07'),
  ('80000000-0000-0000-0000-000000000009', '70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b', '2030-01-07');

-- ---------------------------------------------------------------------------
-- A subscription from first to last delivery, as the server acting for staff
-- ---------------------------------------------------------------------------
do $$
declare
  sub constant uuid := '70000000-0000-0000-0000-000000000001';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  staff_a constant uuid := '00000000-0000-0000-0000-0000000000a2';
  d constant text := '80000000-0000-0000-0000-00000000000';
  bad record;
  n int;
  state text;
begin
  perform public.activate_subscription(sub);
  perform public.activate_subscription('70000000-0000-0000-0000-000000000002');
  execute 'set local role service_role';

  -- only the owner or this outlet's staff: staff B, a customer, nobody
  for bad in select * from (values
    ('00000000-0000-0000-0000-0000000000a3'::uuid), ('00000000-0000-0000-0000-0000000000c1'::uuid), (null::uuid)
  ) as v (who) loop
    begin
      perform public.update_delivery((d || 1)::uuid, 'delivered', null, null, bad.who);
      raise exception 'FAIL: % changed a delivery of outlet A', bad.who;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- delivery 1: every step, each tapped twice
  foreach state in array array['prepared', 'dispatched', 'delivered'] loop
    if not public.update_delivery((d || 1)::uuid, state, null, null, staff_a) then
      raise exception 'FAIL: % did nothing', state;
    end if;
    if public.update_delivery((d || 1)::uuid, state, null, null, staff_a) then
      raise exception 'FAIL: a second tap on % changed something', state;
    end if;
  end loop;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 2 then raise exception 'FAIL: balance after one delivery is %, expected 2', n; end if;
  select count(*) into n from public.delivery_status_history
  where delivery_id = (d || 1)::uuid and actor_auth_user_id = staff_a;
  if n <> 3 then raise exception 'FAIL: % history rows, expected 3', n; end if;

  -- wrong or missing reasons
  for bad in select * from (values
    ('failed', null, null), ('failed', 'other', ' '), ('failed', 'customer_unavailable', null),
    ('skipped', null, null), ('delivered', 'late', null), ('prepared', 'late', null)
  ) as v (step, code, note) loop
    begin
      perform public.update_delivery((d || 2)::uuid, bad.step, bad.code, bad.note, owner_user);
      raise exception 'FAIL: % was accepted with reason %', bad.step, bad.code;
    exception when check_violation then null;
    end;
  end loop;

  -- failed and skipped use no serving
  perform public.update_delivery((d || 2)::uuid, 'failed', 'spoiled', null, staff_a);
  perform public.update_delivery((d || 3)::uuid, 'skipped', null, 'Customer asked by phone', owner_user);
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 2 then raise exception 'FAIL: failed or skipped changed the balance to %', n; end if;

  -- a later day can be prepared early but not delivered
  begin
    perform public.update_delivery((d || 8)::uuid, 'delivered', null, null, staff_a);
    raise exception 'FAIL: a delivery for a later day was marked delivered';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  perform public.update_delivery((d || 8)::uuid, 'prepared', null, null, staff_a);

  -- customer not available uses a serving; the last serving completes the subscription
  perform public.update_delivery((d || 4)::uuid, 'delivered', 'customer_unavailable', null, staff_a);
  perform public.update_delivery((d || 5)::uuid, 'delivered', null, null, staff_a);
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  select status into state from public.subscriptions where id = sub;
  if n <> 0 or state <> 'completed' then raise exception 'FAIL: after the last serving: % left, %', n, state; end if;
  begin
    perform public.update_delivery((d || 6)::uuid, 'delivered', null, null, staff_a);
    raise exception 'FAIL: a delivery was confirmed with no servings left';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    perform public.change_subscription_status(sub, 'active', 'Reopen', owner_user);
    raise exception 'FAIL: a completed subscription was reopened without a correction';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- undoing the last delivery: owner only, with a reason, once
  begin
    perform public.undo_delivery((d || 5)::uuid, 'Wrong customer', staff_a);
    raise exception 'FAIL: staff undid a delivery';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.undo_delivery((d || 5)::uuid, ' ', owner_user);
    raise exception 'FAIL: a delivery was undone without a reason';
  exception when check_violation then null;
  end;
  if not public.undo_delivery((d || 5)::uuid, 'Wrong customer', owner_user) then
    raise exception 'FAIL: undo did nothing';
  end if;
  if public.undo_delivery((d || 5)::uuid, 'Wrong customer', owner_user) then
    raise exception 'FAIL: a delivery was undone twice';
  end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  select status into state from public.subscriptions where id = sub;
  if n <> 1 or state <> 'active' then raise exception 'FAIL: after undoing: % left, %', n, state; end if;
  begin
    perform public.undo_delivery((d || 6)::uuid, 'Mistake', owner_user);
    raise exception 'FAIL: undid a delivery that was never delivered';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- the last delivery confirmed after a pause began still completes the subscription
  perform public.change_subscription_status(sub, 'paused', 'Travelling', owner_user);
  perform public.update_delivery((d || 6)::uuid, 'delivered', null, null, owner_user);
  select status into state from public.subscriptions where id = sub;
  if state <> 'completed' then raise exception 'FAIL: expected completed after a pause, got %', state; end if;

  -- closing a day is written to the history
  perform public.close_day('10000000-0000-0000-0000-00000000000b', '2030-01-07', 'Festival', owner_user);
  select count(*) into n from public.delivery_status_history
  where delivery_id = (d || 9)::uuid and from_status = 'scheduled' and to_status = 'skipped';
  if n <> 1 then raise exception 'FAIL: closing a day left no history'; end if;

  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a subscription does not match its ledger';
  end if;

  -- the server cannot use or give back a serving on its own
  begin
    perform public.consume_delivery(sub, (d || 7)::uuid, null);
    raise exception 'FAIL: server used a serving directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reverse_delivery(sub, (d || 1)::uuid, 'x', owner_user);
    raise exception 'FAIL: server gave back a serving directly';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------
-- Every step between the six statuses in use: only these are allowed
-- ---------------------------------------------------------------------------
do $$
declare
  states constant text[] := array['scheduled', 'prepared', 'dispatched', 'delivered', 'failed', 'skipped'];
  allowed constant text[] := array[
    'scheduled>prepared', 'scheduled>dispatched', 'scheduled>delivered', 'scheduled>failed', 'scheduled>skipped',
    'prepared>dispatched', 'prepared>delivered', 'prepared>failed', 'prepared>skipped',
    'dispatched>delivered', 'dispatched>failed'];
  codes constant jsonb := '{"failed": "late"}';
  notes constant jsonb := '{"skipped": "test"}';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  from_state text;
  to_state text;
  day date := '2021-01-01';
  d uuid;
  worked boolean;
  message text;
begin
  foreach from_state in array states loop
    foreach to_state in array states loop
      continue when from_state = to_state;
      day := day + 1;
      insert into public.deliveries (subscription_id, outlet_id, scheduled_date)
      values ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b', day)
      returning id into d;
      if from_state <> 'scheduled' then
        perform public.update_delivery(d, from_state, codes ->> from_state, notes ->> from_state, owner_user);
      end if;

      worked := true;
      message := null;
      begin
        perform public.update_delivery(d, to_state, codes ->> to_state, notes ->> to_state, owner_user);
      exception when raise_exception then
        worked := false;
        message := sqlerrm;
      end;
      if worked <> ((from_state || '>' || to_state) = any (allowed)) then
        raise exception 'FAIL: % to % gave: %', from_state, to_state, coalesce(message, 'allowed');
      end if;
      if not worked and message not like 'Illegal delivery step%' then
        raise exception 'FAIL: % to % was rejected for the wrong reason: %', from_state, to_state, message;
      end if;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- History cannot be changed, and access tests one role at a time
-- ---------------------------------------------------------------------------
do $$
declare
  who record;
  at_a int;
  at_b int;
  t text;
begin
  foreach t in array array[
    'update public.delivery_status_history set note = ''x''',
    'delete from public.delivery_status_history',
    'truncate public.delivery_status_history'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: this was allowed: %', t;
    exception when raise_exception then
      if sqlerrm like 'FAIL:%' then raise; end if;
    end;
  end loop;

  for who in select * from (values
    ('customer one', '00000000-0000-0000-0000-0000000000c1', false, false),
    ('staff A',      '00000000-0000-0000-0000-0000000000a2', true,  false),
    ('staff B',      '00000000-0000-0000-0000-0000000000a3', false, true),
    ('owner',        '00000000-0000-0000-0000-0000000000a1', true,  true),
    ('a stranger',   '00000000-0000-0000-0000-0000000000ff', false, false)
  ) as v (name, id, sees_a, sees_b) loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';

    select count(*) filter (where delivery_id = '80000000-0000-0000-0000-000000000001'),
           count(*) filter (where delivery_id = '80000000-0000-0000-0000-000000000009')
      into at_a, at_b from public.delivery_status_history;
    if (at_a > 0) <> who.sees_a or (at_b > 0) <> who.sees_b then
      raise exception 'FAIL: % has the wrong view of the history', who.name;
    end if;

    foreach t in array array[
      'insert into public.delivery_status_history default values',
      'update public.delivery_status_history set note = ''x''',
      'delete from public.delivery_status_history',
      'select status_reason from public.deliveries',
      'select public.update_delivery(gen_random_uuid(), ''delivered'', null, null, null)',
      'select public.undo_delivery(gen_random_uuid(), ''x'', null)'
    ] loop
      begin
        execute t;
        raise exception 'FAIL: % could run: %', who.name, t;
      exception when insufficient_privilege then
        -- the function's own refusal would mean that the person could reach it
        if sqlerrm like 'Only the owner%' then
          raise exception 'FAIL: % reached the function: %', who.name, t;
        end if;
      end;
    end loop;
    execute 'reset role';
  end loop;

  execute 'set local role anon';
  foreach t in array array[
    'select 1 from public.delivery_status_history',
    'select public.update_delivery(gen_random_uuid(), ''delivered'', null, null, null)',
    'select public.undo_delivery(gen_random_uuid(), ''x'', null)'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then
      if sqlerrm like 'Only the owner%' then
        raise exception 'FAIL: anon reached the function: %', t;
      end if;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL DELIVERY WORKFLOW TESTS PASSED' as result;

rollback;
