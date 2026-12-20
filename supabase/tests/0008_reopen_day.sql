-- 0008_reopen_day.sql
-- Tests for reopening a closed day.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL REOPENING TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2');
insert into public.outlets (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A'),
  ('10000000-0000-0000-0000-00000000000b', 'Test Outlet B');
insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a');
insert into public.customers (id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a');
insert into public.subscription_types (id, name) values
  ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24);

-- 1 to 4 at outlet A, 5 at outlet B; number 4 has a single serving. All are on the list of Monday 2030-01-07.
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select ('70000000-0000-0000-0000-00000000000' || i)::uuid, '20000000-0000-0000-0000-000000000001',
       '50000000-0000-0000-0000-000000000001',
       ('10000000-0000-0000-0000-00000000000' || case when i = 5 then 'b' else 'a' end)::uuid,
       case when i = 4 then 1 else 24 end, 381600, 381600, '2020-01-01'
from generate_series(1, 5) as i;
select public.activate_subscription(s.id) from public.subscriptions s
where s.customer_id = '20000000-0000-0000-0000-000000000001';
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date)
select ('80000000-0000-0000-0000-00000000000' || right(s.id::text, 1))::uuid, s.id, s.outlet_id, '2030-01-07'
from public.subscriptions s where s.customer_id = '20000000-0000-0000-0000-000000000001';
insert into public.holidays (outlet_id, holiday_date, reason)
values ('10000000-0000-0000-0000-00000000000a', '2020-01-06', 'Past');

do $$
declare
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  outlet_a constant uuid := '10000000-0000-0000-0000-00000000000a';
  monday constant date := '2030-01-07';
  d constant text := '80000000-0000-0000-0000-00000000000';
  who uuid;
  n int;
  found_states text;
begin
  execute 'set local role service_role';

  -- number 3 is skipped by the owner, with a note that looks like a closure
  perform public.update_delivery((d || 3)::uuid, 'skipped', null, 'Closed: customer away', owner_user);

  -- closed for outlet A first, then for every outlet
  n := public.close_day(outlet_a, monday, 'Water problem', owner_user);
  if n <> 3 then raise exception 'FAIL: closing outlet A skipped %, expected 3', n; end if;
  n := public.close_day(null, monday, 'Festival', owner_user);
  if n <> 1 then raise exception 'FAIL: closing all outlets skipped %, expected 1', n; end if;

  -- meanwhile number 2 pauses, and number 4 gets its only serving on another day
  perform public.pause_subscription('70000000-0000-0000-0000-000000000002', monday, '2030-01-09', null, owner_user);
  execute 'reset role';
  insert into public.deliveries (subscription_id, outlet_id, scheduled_date)
  values ('70000000-0000-0000-0000-000000000004', outlet_a, '2030-01-08');
  execute 'set local role service_role';

  -- only the owner
  foreach who in array array['00000000-0000-0000-0000-0000000000a2'::uuid, null] loop
    begin
      perform public.reopen_day(null, monday, who);
      raise exception 'FAIL: % reopened a day', who;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- not a past day
  begin
    perform public.reopen_day(outlet_a, '2020-01-06', owner_user);
    raise exception 'FAIL: a past day was reopened';
  exception when raise_exception then
    if sqlerrm not like 'Cannot reopen%' then raise; end if;
  end;

  -- reopening for all leaves outlet A's own closure in place
  n := public.reopen_day(null, monday, owner_user);
  if n <> 1 then raise exception 'FAIL: reopening all outlets restored %, expected 1', n; end if;
  if not exists (select 1 from public.holidays where outlet_id = outlet_a and holiday_date = monday) then raise exception 'FAIL: outlet A lost its own closure'; end if;
  n := public.reopen_day(null, monday, owner_user);
  if n <> 0 then raise exception 'FAIL: reopening twice restored %', n; end if;

  n := public.reopen_day(outlet_a, monday, owner_user);
  if n <> 1 then raise exception 'FAIL: reopening outlet A restored %, expected 1', n; end if;
  if exists (select 1 from public.holidays where outlet_id = outlet_a and holiday_date = monday) then raise exception 'FAIL: outlet A is still closed'; end if;

  -- back: 1 and 5. Not back: 2 paused, 3 skipped by the owner, 4 has no serving to spare
  select string_agg(status, ',' order by id) into found_states
  from public.deliveries where scheduled_date = monday and id::text like d || '%';
  if found_states <> 'scheduled,skipped,skipped,skipped,scheduled' then
    raise exception 'FAIL: after reopening: %', found_states;
  end if;

  select count(*) into n from public.delivery_status_history
  where from_status = 'skipped' and to_status = 'scheduled' and actor_auth_user_id = owner_user
    and delivery_id in ((d || 1)::uuid, (d || 5)::uuid);
  if n <> 2 then raise exception 'FAIL: reopening left % history rows, expected 2', n; end if;

  -- a delivery that came back works as before, and the day can be closed and reopened again
  perform public.update_delivery((d || 1)::uuid, 'prepared', null, null, owner_user);
  n := public.close_day(outlet_a, monday, 'Water problem again', owner_user);
  if n <> 1 then raise exception 'FAIL: closing again skipped %, expected 1', n; end if;
  n := public.reopen_day(outlet_a, monday, owner_user);
  if n <> 1 then raise exception 'FAIL: reopening again restored %, expected 1', n; end if;

  execute 'reset role';
  select count(*) into n from public.audit_logs
  where action = 'day_reopened' and actor_auth_user_id = owner_user and before_data->>'date' = monday::text;
  if n <> 3 then raise exception 'FAIL: expected 3 audit rows, got %', n; end if;
  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a subscription does not match its ledger';
  end if;

  if has_function_privilege('authenticated', 'public.reopen_day(uuid, date, uuid)', 'execute')
     or has_function_privilege('anon', 'public.reopen_day(uuid, date, uuid)', 'execute') then
    raise exception 'FAIL: the browser can reopen a day';
  end if;
  if has_column_privilege('authenticated', 'public.deliveries', 'skipped_by_closure', 'select') then
    raise exception 'FAIL: the browser can read skipped_by_closure';
  end if;
end;
$$;

select 'ALL REOPENING TESTS PASSED' as result;

rollback;
