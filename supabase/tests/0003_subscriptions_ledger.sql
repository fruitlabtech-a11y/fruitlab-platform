-- 0003_subscriptions_ledger.sql
-- Tests for subscriptions and the servings ledger: balance, repeats, status steps and access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL SUBSCRIPTION TESTS PASSED".
-- Two people confirming at the same moment is tested separately in concurrent_deliveries.sh (CI only).

begin;

-- users: owner, staff A, staff B, customer 1, customer 2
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

-- subscription 1: customer one, outlet A; subscription 2: customer two, outlet B
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, discount_paise, price_paid_paise, start_date) values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 19100, 362500, '2030-01-01'),
  ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 24, 381600, 0, 381600, '2030-01-01');

-- enough deliveries to use up subscription 1
insert into public.deliveries (subscription_id, outlet_id, scheduled_date)
select '70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', date '2030-01-01' + i
from generate_series(1, 30) as i;

-- ---------------------------------------------------------------------------
-- Balance, repeats and corrections. Servings are used only through update_delivery (tested in 0005),
-- so the inner functions are tested here as the database owner.
-- ---------------------------------------------------------------------------
do $$
declare
  sub constant uuid := '70000000-0000-0000-0000-000000000001';
  other constant uuid := '70000000-0000-0000-0000-000000000002';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  ds uuid[];
  first_delivery uuid;
  n int;
  r text;
begin
  ds := array(select id from public.deliveries where subscription_id = sub order by scheduled_date);
  first_delivery := ds[1];

  select coalesce(sum(quantity), 0) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 0 then raise exception 'FAIL: an unpaid subscription has % servings', n; end if;

  if public.consume_delivery(sub, gen_random_uuid(), null) <> 'no_balance' then
    raise exception 'FAIL: an unpaid subscription used a serving';
  end if;

  execute 'set local role service_role';
  if not public.activate_subscription(sub) then raise exception 'FAIL: first activation did nothing'; end if;
  if public.activate_subscription(sub) then raise exception 'FAIL: second activation ran again'; end if;
  perform public.activate_subscription(other);
  execute 'reset role';

  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 24 then raise exception 'FAIL: balance starts at %, expected 24', n; end if;

  for i in 1..10 loop
    r := public.consume_delivery(sub, ds[i], null);
    if r <> 'consumed' then raise exception 'FAIL: delivery % returned %', i, r; end if;
  end loop;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 14 then raise exception 'FAIL: 24 - 10 gave %, expected 14', n; end if;

  if public.consume_delivery(sub, first_delivery, null) <> 'already_consumed' then
    raise exception 'FAIL: a repeated confirmation was not recognised';
  end if;
  begin
    perform public.consume_delivery(other, first_delivery, null);
    raise exception 'FAIL: one delivery was used for two subscriptions';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    perform public.reverse_delivery(sub, first_delivery, '  ', owner_user);
    raise exception 'FAIL: a reversal without a reason was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.reverse_delivery(sub, first_delivery, 'Mistake', null);
    raise exception 'FAIL: a reversal without a person was accepted';
  exception when check_violation then null;
  end;
  if public.reverse_delivery(sub, gen_random_uuid(), 'Mistake', owner_user) <> 'not_consumed' then
    raise exception 'FAIL: an unconfirmed delivery was reversed';
  end if;
  if public.reverse_delivery(sub, first_delivery, 'Mistake', owner_user) <> 'reversed' then
    raise exception 'FAIL: the reversal did not work';
  end if;
  if public.reverse_delivery(sub, first_delivery, 'Mistake', owner_user) <> 'already_reversed' then
    raise exception 'FAIL: a delivery was reversed twice';
  end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 15 then raise exception 'FAIL: balance after one reversal is %, expected 15', n; end if;

  -- a pause keeps the balance, and so does resuming
  perform public.change_subscription_status(sub, 'paused', 'Travelling', owner_user);
  perform public.change_subscription_status(sub, 'active', 'Back', owner_user);
  if public.change_subscription_status(sub, 'active', 'Back', owner_user) then
    raise exception 'FAIL: a repeated status change ran again';
  end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  if n <> 15 then raise exception 'FAIL: pausing changed the balance to %', n; end if;

  begin
    perform public.change_subscription_status(sub, 'completed', null, owner_user);
    raise exception 'FAIL: completed with servings left';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  for i in 11..25 loop
    perform public.consume_delivery(sub, ds[i], null);
  end loop;
  if public.consume_delivery(sub, ds[26], null) <> 'no_balance' then
    raise exception 'FAIL: a serving was used at zero balance';
  end if;

  -- the server cannot go around the functions
  execute 'set local role service_role';
  begin
    insert into public.subscription_ledger (subscription_id, entry_type, quantity) values (other, 'forfeit', -1);
    raise exception 'FAIL: server wrote the ledger directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.subscriptions set status = 'cancelled' where id = other;
    raise exception 'FAIL: server changed a status directly';
  exception when insufficient_privilege then null;
  end;

  select count(*) into n from public.subscription_problems();
  if n <> 0 then raise exception 'FAIL: % subscriptions do not match their ledger', n; end if;

  execute 'reset role';

  select count(*) into n from public.audit_logs where entity_id = sub;
  if n <> 3 then raise exception 'FAIL: % audit rows for the status changes, expected 3', n; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Rules that hold even for the database owner
-- ---------------------------------------------------------------------------
do $$
declare
  bad text;
  statements constant text[] := array[
    'update public.subscription_ledger set quantity = 5',
    'delete from public.subscription_ledger',
    'truncate public.subscription_ledger',
    'delete from public.subscriptions',
    'truncate public.subscriptions cascade',
    'update public.subscriptions set price_paid_paise = 381599, discount_paise = 1',
    'update public.subscriptions set total_servings = 30',
    $q$insert into public.subscription_ledger (subscription_id, entry_type, quantity)
       values ('70000000-0000-0000-0000-000000000002', 'refund', -25)$q$,
    $q$insert into public.subscription_ledger (subscription_id, entry_type, quantity)
       values ('70000000-0000-0000-0000-000000000002', 'purchase', 24)$q$,
    $q$insert into public.subscriptions (customer_id, plan_id, outlet_id, status, total_servings, list_price_paise, price_paid_paise, start_date)
       values ('20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
               '10000000-0000-0000-0000-00000000000a', 'active', 24, 381600, 381600, '2030-01-01')$q$
  ];
begin
  foreach bad in array statements loop
    begin
      execute bad;
      raise exception 'FAIL: this was allowed: %', bad;
    exception when raise_exception then
      if sqlerrm like 'FAIL:%' then raise; end if;
    end;
  end loop;

  begin
    insert into public.subscriptions (customer_id, plan_id, outlet_id, total_servings, list_price_paise, discount_paise, price_paid_paise, start_date)
    values ('20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
            '10000000-0000-0000-0000-00000000000a', 24, 381600, 19100, 381600, '2030-01-01');
    raise exception 'FAIL: a price that does not add up was accepted';
  exception when check_violation then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Every status step: all 56 possible jumps, of which only these are allowed
-- ---------------------------------------------------------------------------
do $$
declare
  states constant text[] := array['pending_payment', 'active', 'paused', 'completed', 'expired',
                                  'cancelled', 'refund_pending', 'refunded'];
  allowed constant text[] := array['active>paused', 'active>completed', 'active>expired', 'active>cancelled',
                                   'active>refund_pending', 'paused>active', 'paused>completed', 'cancelled>refund_pending',
                                   'refund_pending>refunded'];
  from_state text;
  to_state text;
  step text;
  s uuid;
  d uuid;
  worked boolean;
  message text;
begin
  foreach from_state in array states loop
    foreach to_state in array states loop
      continue when from_state = to_state;

      -- build a one-serving subscription and walk it to the starting status
      insert into public.subscriptions (customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
      values ('20000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001',
              '10000000-0000-0000-0000-00000000000b', 1, 15900, 15900, '2030-01-01')
      returning id into s;
      if from_state <> 'pending_payment' then
        perform public.activate_subscription(s);
        -- use the only serving, because closing a subscription needs an empty balance
        insert into public.deliveries (subscription_id, outlet_id, scheduled_date)
        values (s, '10000000-0000-0000-0000-00000000000b', '2030-01-01') returning id into d;
        perform public.consume_delivery(s, d, null);
        if from_state = 'refunded' then
          perform public.change_subscription_status(s, 'refund_pending', 'test', null);
        end if;
        perform public.change_subscription_status(s, from_state, 'test', null);
      end if;

      step := from_state || '>' || to_state;
      worked := true;
      message := null;
      begin
        perform public.change_subscription_status(s, to_state, 'test', null);
      exception when raise_exception then
        worked := false;
        message := sqlerrm;
      end;

      if worked <> (step = any (allowed)) then
        raise exception 'FAIL: % was %', step, case when worked then 'allowed' else 'rejected: ' || message end;
      end if;
      if not worked and step <> 'pending_payment>active' and message not like 'Illegal status change%' then
        raise exception 'FAIL: % was rejected for the wrong reason: %', step, message;
      end if;
    end loop;
  end loop;

  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a status does not match its ledger';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------

-- who sees what: subscription 1 belongs to customer one at outlet A, all others to customer two at outlet B
do $$
declare
  who record;
  subs_one int;
  subs_two int;
  entries_one int;
  entries_two int;
  t text;
begin
  for who in select * from (values
    ('customer one', '00000000-0000-0000-0000-0000000000c1', true,  false),
    ('customer two', '00000000-0000-0000-0000-0000000000c2', false, true),
    ('staff A',      '00000000-0000-0000-0000-0000000000a2', true,  false),
    ('staff B',      '00000000-0000-0000-0000-0000000000a3', false, true),
    ('owner',        '00000000-0000-0000-0000-0000000000a1', true,  true),
    ('a stranger',   '00000000-0000-0000-0000-0000000000ff', false, false)
  ) as v (name, id, sees_one, sees_two) loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';

    select count(*) filter (where customer_id = '20000000-0000-0000-0000-000000000001'),
           count(*) filter (where customer_id = '20000000-0000-0000-0000-000000000002')
      into subs_one, subs_two from public.subscriptions;
    select count(*) filter (where subscription_id = '70000000-0000-0000-0000-000000000001'),
           count(*) filter (where subscription_id = '70000000-0000-0000-0000-000000000002')
      into entries_one, entries_two from public.subscription_ledger;
    if (subs_one > 0) <> who.sees_one or (entries_one > 0) <> who.sees_one then
      raise exception 'FAIL: % has the wrong view of customer one', who.name;
    end if;
    if (subs_two > 0) <> who.sees_two or (entries_two > 0) <> who.sees_two then
      raise exception 'FAIL: % has the wrong view of customer two', who.name;
    end if;

    foreach t in array array[
      'insert into public.subscriptions default values',
      'update public.subscriptions set status = ''active''',
      'delete from public.subscriptions',
      'insert into public.subscription_ledger default values',
      'update public.subscription_ledger set quantity = 1',
      'delete from public.subscription_ledger',
      'select reason from public.subscription_ledger',
      'select public.activate_subscription(gen_random_uuid())',
      'select public.change_subscription_status(gen_random_uuid(), ''active'', null, null)',
      'select public.consume_delivery(gen_random_uuid(), gen_random_uuid(), null)',
      'select public.reverse_delivery(gen_random_uuid(), gen_random_uuid(), ''x'', null)',
      'select public.subscription_balance(gen_random_uuid())',
      'select * from public.subscription_problems()'
    ] loop
      begin
        execute t;
        raise exception 'FAIL: % could run: %', who.name, t;
      exception when insufficient_privilege then null;
      end;
    end loop;

    execute 'reset role';
  end loop;
end $$;

-- anonymous visitors: nothing at all
do $$
declare t text;
begin
  execute 'set local role anon';
  foreach t in array array[
    'select 1 from public.subscriptions',
    'select id from public.subscription_ledger',
    'select public.activate_subscription(gen_random_uuid())',
    'select public.change_subscription_status(gen_random_uuid(), ''active'', null, null)',
    'select public.consume_delivery(gen_random_uuid(), gen_random_uuid(), null)',
    'select public.reverse_delivery(gen_random_uuid(), gen_random_uuid(), ''x'', null)',
    'select * from public.subscription_problems()'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL SUBSCRIPTION TESTS PASSED' as result;

rollback;
