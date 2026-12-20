-- 0004_delivery_schedule.sql
-- Tests for closed days, start dates and the daily delivery list, including access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL DELIVERY SCHEDULE TESTS PASSED".
-- The week used is Monday 7 to Friday 11 January 2030.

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

-- 1: two servings only   2: paused   3: starts Tuesday   4: not paid   5: paid after the Sunday cutoff
-- 6: the other outlet
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select v.id::uuid, v.customer::uuid, '50000000-0000-0000-0000-000000000001', v.outlet::uuid, v.servings, 381600, 381600, v.start_date::date
from (values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a',  2, '2030-01-07'),
  ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, '2030-01-07'),
  ('70000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, '2030-01-08'),
  ('70000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, '2030-01-07'),
  ('70000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, '2030-01-07'),
  ('70000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b', 24, '2030-01-07')
) as v (id, customer, outlet, servings, start_date);

select public.activate_subscription(id) from public.subscriptions
where id::text like '70000000-%' and id <> '70000000-0000-0000-0000-000000000004';
select public.change_subscription_status('70000000-0000-0000-0000-000000000002', 'paused', 'test', null);

-- pretend subscription 5 was paid at 8:10 PM on Sunday (the guard normally sets the time itself)
alter table public.subscriptions disable trigger subscriptions_guard;
update public.subscriptions set activated_at = '2030-01-06 20:10+05:30' where id = '70000000-0000-0000-0000-000000000005';
alter table public.subscriptions enable trigger subscriptions_guard;

-- ---------------------------------------------------------------------------
-- The daily list, as the server
-- ---------------------------------------------------------------------------
do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  b constant uuid := '10000000-0000-0000-0000-00000000000b';
  n int;
  who text;
begin
  execute 'set local role service_role';

  begin
    perform public.generate_deliveries(a, '2030-01-07', '2030-01-06 19:59+05:30');
    raise exception 'FAIL: the list was made before the cutoff';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    perform public.generate_deliveries(a, '2030-01-07', '2030-01-08 00:10+05:30');
    raise exception 'FAIL: a list was made for a past day';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  n := public.generate_deliveries(b, '2030-01-13', '2030-01-12 21:00+05:30');
  if n <> 0 then raise exception 'FAIL: % deliveries on a Sunday', n; end if;

  -- Monday: only subscription 1 (paused, future start, unpaid and paid-too-late are left out)
  n := public.generate_deliveries(a, '2030-01-07', '2030-01-06 20:30+05:30');
  select string_agg(right(subscription_id::text, 1), ',' order by subscription_id) into who
  from public.deliveries where scheduled_date = '2030-01-07';
  if n <> 1 or who <> '1' then raise exception 'FAIL: Monday has % (%), expected 1', who, n; end if;
  n := public.generate_deliveries(a, '2030-01-07', '2030-01-07 07:00+05:30');
  if n <> 0 then raise exception 'FAIL: making the list twice added %', n; end if;

  -- Tuesday: 3 has started and 5 is in time
  n := public.generate_deliveries(a, '2030-01-08', '2030-01-07 20:30+05:30');
  if n <> 3 then raise exception 'FAIL: Tuesday has %, expected 3', n; end if;
  n := public.generate_deliveries(b, '2030-01-08', '2030-01-07 20:30+05:30');
  if n <> 1 then raise exception 'FAIL: outlet B has %, expected 1', n; end if;

  -- Wednesday: subscription 1 already has both servings scheduled
  n := public.generate_deliveries(a, '2030-01-09', '2030-01-08 20:30+05:30');
  if n <> 2 then raise exception 'FAIL: Wednesday has %, expected 2', n; end if;

  -- Thursday: closed at outlet A only
  n := public.close_day(a, '2030-01-10', 'Repairs', null);
  if n <> 0 then raise exception 'FAIL: closing an empty day skipped %', n; end if;
  n := public.generate_deliveries(a, '2030-01-10', '2030-01-09 20:30+05:30');
  if n <> 0 then raise exception 'FAIL: % deliveries on a closed day', n; end if;
  n := public.generate_deliveries(b, '2030-01-10', '2030-01-09 20:30+05:30');
  if n <> 1 then raise exception 'FAIL: closing outlet A also closed outlet B'; end if;

  -- closing Tuesday everywhere after its lists were made
  n := public.close_day(null, '2030-01-08', 'Festival', '00000000-0000-0000-0000-0000000000a1');
  if n <> 4 then raise exception 'FAIL: closing skipped %, expected 4', n; end if;
  n := public.close_day(null, '2030-01-08', 'Festival', '00000000-0000-0000-0000-0000000000a1');
  if n <> 0 then raise exception 'FAIL: closing twice skipped %', n; end if;
  select count(*) into n from public.holidays where holiday_date = '2030-01-08';
  if n <> 1 then raise exception 'FAIL: % rows for one closed day', n; end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = '70000000-0000-0000-0000-000000000001';
  if n <> 2 then raise exception 'FAIL: scheduling or skipping changed the balance to %', n; end if;

  -- Friday: the skipped serving is scheduled again for subscription 1
  n := public.generate_deliveries(a, '2030-01-11', '2030-01-10 20:30+05:30');
  if n <> 3 then raise exception 'FAIL: Friday has %, expected 3', n; end if;

  begin
    perform public.close_day(a, '2030-01-12', ' ', null);
    raise exception 'FAIL: a day was closed without a reason';
  exception when check_violation then null;
  end;
  begin
    perform public.close_day(a, '2020-01-01', 'Too late', null);
    raise exception 'FAIL: a past day was closed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- a serving cannot be used by someone else's delivery, or by one that does not exist
  begin
    perform public.consume_delivery('70000000-0000-0000-0000-000000000001',
      (select id from public.deliveries where subscription_id = '70000000-0000-0000-0000-000000000003' limit 1), null);
    raise exception 'FAIL: used a serving for another subscription''s delivery';
  exception when foreign_key_violation then null;
  end;
  begin
    perform public.consume_delivery('70000000-0000-0000-0000-000000000001', gen_random_uuid(), null);
    raise exception 'FAIL: used a serving for a delivery that does not exist';
  exception when foreign_key_violation then null;
  end;

  begin
    update public.deliveries set status = 'delivered';
    raise exception 'FAIL: server changed a delivery directly';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';

  begin
    delete from public.deliveries;
    raise exception 'FAIL: deliveries were deleted';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  begin
    truncate public.deliveries cascade;
    raise exception 'FAIL: deliveries were wiped';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------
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

    select count(*) filter (where outlet_id = '10000000-0000-0000-0000-00000000000a'),
           count(*) filter (where outlet_id = '10000000-0000-0000-0000-00000000000b')
      into at_a, at_b from public.deliveries;
    if (at_a > 0) <> who.sees_a or (at_b > 0) <> who.sees_b then
      raise exception 'FAIL: % has the wrong view of the deliveries', who.name;
    end if;
    if not exists (select 1 from public.holidays where holiday_date = '2030-01-08') then
      raise exception 'FAIL: % cannot see a closed day', who.name;
    end if;

    foreach t in array array[
      'insert into public.deliveries default values',
      'update public.deliveries set status = ''delivered''',
      'delete from public.deliveries',
      'insert into public.holidays default values',
      'update public.holidays set reason = ''x''',
      'delete from public.holidays',
      'select public.generate_deliveries(gen_random_uuid(), current_date)',
      'select public.close_day(null, current_date, ''x'', null)',
      'select public.is_delivery_day(null, current_date)'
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
    'select 1 from public.deliveries',
    'select 1 from public.holidays',
    'select public.generate_deliveries(gen_random_uuid(), current_date)',
    'select public.close_day(null, current_date, ''x'', null)'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL DELIVERY SCHEDULE TESTS PASSED' as result;

rollback;
