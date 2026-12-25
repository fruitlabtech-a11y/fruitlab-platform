-- 0012_customer_page.sql
-- Tests for the customer's own page (src/lib/customers/own.ts): with their own login a customer can read every
-- column the page needs, only of themselves, and none of the internal columns.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL CUSTOMER PAGE TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2');
insert into public.outlets (id, name) values ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A');
insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null);
insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Customer Two', '+919876543211', '10000000-0000-0000-0000-00000000000a');
insert into public.subscription_types (id, name) values ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24);
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select ('70000000-0000-0000-0000-00000000000' || i)::uuid, ('20000000-0000-0000-0000-00000000000' || i)::uuid,
       '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 381600, '2020-01-01'
from generate_series(1, 2) as i;
select public.activate_subscription(('70000000-0000-0000-0000-00000000000' || i)::uuid) from generate_series(1, 2) as i;
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date)
select ('80000000-0000-0000-0000-00000000000' || i)::uuid, ('70000000-0000-0000-0000-00000000000' || i)::uuid,
       '10000000-0000-0000-0000-00000000000a', '2020-01-02'
from generate_series(1, 2) as i;
select public.update_delivery(('80000000-0000-0000-0000-00000000000' || i)::uuid, 'delivered', null, 'Internal note',
                              '00000000-0000-0000-0000-0000000000a1') from generate_series(1, 2) as i;
select public.pause_subscription(('70000000-0000-0000-0000-00000000000' || i)::uuid, '2060-01-05', '2060-01-07', 'Test',
                                 '00000000-0000-0000-0000-0000000000a1') from generate_series(1, 2) as i;
insert into public.holidays (outlet_id, holiday_date, reason) values
  ('10000000-0000-0000-0000-00000000000a', '2060-01-06', 'Test');

do $$
declare
  who record;
  sub uuid;
  n int;
  t text;
begin
  for who in select * from (values
    (1, '00000000-0000-0000-0000-0000000000c1'), (2, '00000000-0000-0000-0000-0000000000c2')
  ) as v (nr, id) loop
    sub := ('70000000-0000-0000-0000-00000000000' || who.nr)::uuid;
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';

    -- without any filter there is exactly one of each, and it is their own
    select string_agg(full_name || ' ' || status, ',') into t from public.customers;
    if t is distinct from case who.nr when 1 then 'Customer One active' else 'Customer Two active' end then
      raise exception 'FAIL: customer % sees the customers %', who.nr, t;
    end if;
    select count(*) into n from (
      select id, plan_id, status, total_servings, start_date, activated_at, outlet_id, created_at from public.subscriptions
    ) x where id = sub;
    if n <> 1 or (select count(*) from public.subscriptions) <> 1 then
      raise exception 'FAIL: customer % does not see exactly their own subscription', who.nr;
    end if;
    if (select sum(quantity) from public.subscription_ledger where entry_type is not null) <> 23
       or exists (select 1 from public.subscription_ledger where subscription_id <> sub) then
      raise exception 'FAIL: the servings of customer % are not right', who.nr;
    end if;
    select string_agg(subscription_id || ' ' || scheduled_date || ' ' || status || coalesce(reason_code, '') || coalesce(menu_item_id::text, ''), ',')
      into t from public.deliveries;
    if t is distinct from sub || ' 2020-01-02 delivered' then
      raise exception 'FAIL: customer % sees the deliveries %', who.nr, t;
    end if;
    select string_agg(subscription_id || ' ' || start_date || ' ' || resume_date, ',')
      into t from public.subscription_pauses where cancelled_at is null;
    if t is distinct from sub || ' 2060-01-05 2060-01-07' then
      raise exception 'FAIL: customer % sees the pauses %', who.nr, t;
    end if;
    -- for the expected last delivery
    if not exists (select 1 from public.holidays where outlet_id = '10000000-0000-0000-0000-00000000000a' and holiday_date = '2060-01-06')
       or not exists (select 1 from public.outlets where id = '10000000-0000-0000-0000-00000000000a' and daily_cutoff is not null) then
      raise exception 'FAIL: customer % cannot read the closed days or the outlet', who.nr;
    end if;
    -- what is internal stays internal
    if exists (select 1 from public.delivery_status_history) or exists (select 1 from public.staff_users)
       or exists (select 1 from public.audit_logs) then
      raise exception 'FAIL: customer % sees internal records', who.nr;
    end if;
    foreach t in array array[
      'select status_reason from public.deliveries',
      'select requested_by from public.subscription_pauses',
      'select actor_auth_user_id from public.subscription_ledger',
      'select reason from public.subscription_ledger'
    ] loop
      begin
        execute t;
        raise exception 'FAIL: customer % could run: %', who.nr, t;
      exception when insufficient_privilege then null;
      end;
    end loop;
    execute 'reset role';
  end loop;
end $$;

select 'ALL CUSTOMER PAGE TESTS PASSED' as result;

rollback;
