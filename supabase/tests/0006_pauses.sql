-- 0006_pauses.sql
-- Tests for pausing: the 8 PM limit, the daily list, coming back, cancelling and access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL PAUSE TESTS PASSED".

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

-- 1 and 2: customer one, outlet A. 3: customer two, outlet B. 4: customer one, not paid.
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select v.id::uuid, v.customer::uuid, '50000000-0000-0000-0000-000000000001', v.outlet::uuid, 24, 381600, 381600, '2030-01-07'
from (values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a'),
  ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a'),
  ('70000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b'),
  ('70000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a')
) as v (id, customer, outlet);
select public.activate_subscription(id) from public.subscriptions
where id::text like '70000000-%' and id <> '70000000-0000-0000-0000-000000000004';

-- Runs a statement that must be refused with a normal error containing p_message.
create function pg_temp.refused(p_sql text, p_message text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL: this was allowed: %', p_sql;
exception when raise_exception then
  if sqlerrm like 'FAIL:%' or sqlerrm not like '%' || p_message || '%' then
    raise exception 'FAIL: % gave: %', p_sql, sqlerrm;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Pausing, as the server acting for a customer. 2030-01-07 is a Monday.
-- ---------------------------------------------------------------------------
do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  s1 constant uuid := '70000000-0000-0000-0000-000000000001';
  s2 constant uuid := '70000000-0000-0000-0000-000000000002';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  staff_a constant uuid := '00000000-0000-0000-0000-0000000000a2';
  one constant uuid := '00000000-0000-0000-0000-0000000000c1';
  ask constant text := 'select public.pause_subscription(%L, %L, %L, null, %L, %L)';
  change constant text := 'select public.change_pause(%L, %L, %L, %L)';
  cancel constant text := 'select public.cancel_pause(%L, %L, %L)';
  who uuid;
  p1 uuid;
  p2 uuid;
  p3 uuid;
  p4 uuid;
  d uuid;
  n int;
begin
  execute 'set local role service_role';

  -- only the customer or the owner: not another customer, outlet staff or nobody
  foreach who in array array['00000000-0000-0000-0000-0000000000c2'::uuid, staff_a, null] loop
    begin
      perform public.pause_subscription(s1, '2030-01-08', null, null, who, '2030-01-07 10:00+05:30');
      raise exception 'FAIL: % paused a subscription of customer one', who;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform pg_temp.refused(format(ask, '70000000-0000-0000-0000-000000000004', '2030-01-08', null, one, '2030-01-07 10:00+05:30'), 'Only an active');

  -- the 8 PM limit, and wrong dates
  perform pg_temp.refused(format(ask, s1, '2030-01-08', '2030-01-10', one, '2030-01-07 20:00+05:30'), 'Too late');
  perform pg_temp.refused(format(ask, s1, '2030-01-07', '2030-01-10', one, '2030-01-07 10:00+05:30'), 'Too late');
  perform pg_temp.refused(format(ask, s1, '2030-01-08', '2030-01-08', one, '2030-01-07 10:00+05:30'), 'after the pause starts');
  p1 := public.pause_subscription(s1, '2030-01-08', '2030-01-10', 'Travelling', one, '2030-01-07 19:59+05:30');

  -- a second tap, even after 8 PM, gives the same pause; other overlapping dates are refused
  if public.pause_subscription(s1, '2030-01-08', '2030-01-10', 'Travelling', one, '2030-01-07 20:01+05:30') <> p1 then
    raise exception 'FAIL: the same pause was made twice';
  end if;
  perform pg_temp.refused(format(ask, s1, '2030-01-09', '2030-01-11', one, '2030-01-07 10:00+05:30'), 'overlap');
  perform pg_temp.refused(format(ask, s1, '2030-01-09', null, one, '2030-01-07 10:00+05:30'), 'overlap');

  -- paused for Tuesday and Wednesday only; the other subscription carries on
  n := public.generate_deliveries(a, '2030-01-08', '2030-01-07 20:30+05:30');
  if n <> 1 then raise exception 'FAIL: Tuesday has %, expected 1', n; end if;
  n := public.generate_deliveries(a, '2030-01-09', '2030-01-08 20:30+05:30');
  if n <> 1 then raise exception 'FAIL: Wednesday has %, expected 1', n; end if;
  n := public.generate_deliveries(a, '2030-01-10', '2030-01-09 20:30+05:30');
  if n <> 2 then raise exception 'FAIL: Thursday has %, expected 2', n; end if;

  -- pausing until further notice, then coming back
  p2 := public.pause_subscription(s2, '2030-01-11', null, null, owner_user, '2030-01-10 10:00+05:30');
  n := public.generate_deliveries(a, '2030-01-11', '2030-01-10 20:30+05:30');
  if n <> 1 then raise exception 'FAIL: Friday has %, expected 1', n; end if;
  perform pg_temp.refused(format(change, p2, '2030-01-12', one, '2030-01-11 20:00+05:30'), 'Too late');
  if not public.change_pause(p2, '2030-01-12', one, '2030-01-11 19:59+05:30') then
    raise exception 'FAIL: coming back did nothing';
  end if;
  if public.change_pause(p2, '2030-01-12', one, '2030-01-11 20:01+05:30') then
    raise exception 'FAIL: coming back twice changed something';
  end if;
  n := public.generate_deliveries(a, '2030-01-12', '2030-01-11 20:30+05:30');
  if n <> 2 then raise exception 'FAIL: Saturday has %, expected 2', n; end if;
  perform pg_temp.refused(format(change, p2, '2030-01-20', one, '2030-01-12 10:00+05:30'), 'Too late');

  -- cancelling a pause before it starts
  p3 := public.pause_subscription(s1, '2030-01-14', '2030-01-16', null, one, '2030-01-12 10:00+05:30');
  perform pg_temp.refused(format(cancel, p3, one, '2030-01-13 20:00+05:30'), 'Too late to cancel');
  if not public.cancel_pause(p3, one, '2030-01-13 19:59+05:30') then raise exception 'FAIL: cancelling did nothing'; end if;
  if public.cancel_pause(p3, one, '2030-01-13 19:59+05:30') then raise exception 'FAIL: cancelled twice'; end if;
  perform pg_temp.refused(format(change, p3, '2030-01-17', one, '2030-01-13 10:00+05:30'), 'was cancelled');
  n := public.generate_deliveries(a, '2030-01-14', '2030-01-13 20:30+05:30');
  if n <> 2 then raise exception 'FAIL: Monday has %, expected 2', n; end if;

  -- a longer pause may not run into the next one
  p3 := public.pause_subscription(s1, '2030-01-16', '2030-01-17', null, one, '2030-01-14 10:00+05:30');
  p4 := public.pause_subscription(s1, '2030-01-21', null, null, one, '2030-01-14 10:00+05:30');
  perform pg_temp.refused(format(change, p3, '2030-01-22', one, '2030-01-14 10:00+05:30'), 'overlap');
  perform pg_temp.refused(format(change, p3, null, one, '2030-01-14 10:00+05:30'), 'overlap');
  perform pg_temp.refused(format(change, p4, '2030-01-21', one, '2030-01-14 10:00+05:30'), 'after the pause starts');
  if not public.change_pause(p3, '2030-01-19', one, '2030-01-14 10:00+05:30') then
    raise exception 'FAIL: a pause could not be made longer';
  end if;

  -- another customer cannot change or cancel it
  begin
    perform public.change_pause(p4, '2030-01-25', '00000000-0000-0000-0000-0000000000c2', '2030-01-14 10:00+05:30');
    raise exception 'FAIL: another customer changed a pause';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cancel_pause(p4, '00000000-0000-0000-0000-0000000000c2', '2030-01-14 10:00+05:30');
    raise exception 'FAIL: another customer cancelled a pause';
  exception when insufficient_privilege then null;
  end;

  -- a day that is already on a list cannot be paused, whatever the clock says
  perform public.generate_deliveries(a, '2030-01-15', '2030-01-14 20:30+05:30');
  perform pg_temp.refused(format(ask, s2, '2030-01-15', '2030-01-16', one, '2030-01-14 10:00+05:30'), 'already been made');

  -- after 8 PM only the owner can skip the delivery, with a reason
  select id into d from public.deliveries where subscription_id = s2 and scheduled_date = '2030-01-15';
  begin
    perform public.update_delivery(d, 'skipped', null, 'Phoned at 9 PM', staff_a);
    raise exception 'FAIL: outlet staff skipped a delivery';
  exception when insufficient_privilege then null;
  end;
  if not public.update_delivery(d, 'skipped', null, 'Phoned at 9 PM', owner_user) then
    raise exception 'FAIL: the owner could not skip a delivery';
  end if;

  -- none of this touched the servings
  select count(*) into n from public.subscription_ledger where subscription_id in (s1, s2);
  if n <> 2 then raise exception 'FAIL: % ledger rows, expected only the 2 purchases', n; end if;
  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a subscription does not match its ledger';
  end if;

  -- the server cannot go around the functions
  begin
    insert into public.subscription_pauses (subscription_id, start_date, requested_by) values (s1, '2030-02-01', one);
    raise exception 'FAIL: server wrote a pause directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.subscription_pauses set cancelled_at = now();
    raise exception 'FAIL: server changed a pause directly';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  perform pg_temp.refused('delete from public.subscription_pauses', 'append-only');
  perform pg_temp.refused('truncate public.subscription_pauses', 'append-only');

  -- 5 pauses made, 2 changed, 1 cancelled
  select count(*) into n from public.audit_logs where entity = 'subscription_pauses' and actor_auth_user_id is not null;
  if n <> 8 then raise exception 'FAIL: % audit rows, expected 8', n; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------
select public.pause_subscription('70000000-0000-0000-0000-000000000003', '2030-01-08', null, null,
  '00000000-0000-0000-0000-0000000000c2', '2030-01-07 10:00+05:30');

do $$
declare
  who record;
  at_a int;
  at_b int;
  t text;
begin
  for who in select * from (values
    ('customer one', '00000000-0000-0000-0000-0000000000c1', true,  false),
    ('customer two', '00000000-0000-0000-0000-0000000000c2', false, true),
    ('staff A',      '00000000-0000-0000-0000-0000000000a2', true,  false),
    ('staff B',      '00000000-0000-0000-0000-0000000000a3', false, true),
    ('owner',        '00000000-0000-0000-0000-0000000000a1', true,  true),
    ('a stranger',   '00000000-0000-0000-0000-0000000000ff', false, false)
  ) as v (name, id, sees_a, sees_b) loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';

    select count(*) filter (where subscription_id = '70000000-0000-0000-0000-000000000001'),
           count(*) filter (where subscription_id = '70000000-0000-0000-0000-000000000003')
      into at_a, at_b from public.subscription_pauses;
    if (at_a > 0) <> who.sees_a or (at_b > 0) <> who.sees_b then
      raise exception 'FAIL: % has the wrong view of the pauses', who.name;
    end if;

    foreach t in array array[
      'insert into public.subscription_pauses default values',
      'update public.subscription_pauses set resume_date = null',
      'delete from public.subscription_pauses',
      'select requested_by from public.subscription_pauses',
      'select public.pause_subscription(gen_random_uuid(), current_date, null, null, null)',
      'select public.change_pause(gen_random_uuid(), null, null)',
      'select public.cancel_pause(gen_random_uuid(), null)',
      'select public.lock_for_pause(gen_random_uuid(), null, now())',
      'select public.check_pause_days(gen_random_uuid(), null, null, null)'
    ] loop
      begin
        execute t;
        raise exception 'FAIL: % could run: %', who.name, t;
      exception when insufficient_privilege then null;
      end;
    end loop;
    execute 'reset role';
  end loop;

  execute 'set local role anon';
  foreach t in array array[
    'select id from public.subscription_pauses',
    'select public.pause_subscription(gen_random_uuid(), current_date, null, null, null)',
    'select public.change_pause(gen_random_uuid(), null, null)',
    'select public.cancel_pause(gen_random_uuid(), null)'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL PAUSE TESTS PASSED' as result;

rollback;
