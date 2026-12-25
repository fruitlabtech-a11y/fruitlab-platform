-- 0010_drink_choice.sql
-- Tests for choosing drinks: the Sunday limit, repeating, Fruit Lab's choice, swapping and access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL DRINK CHOICE TESTS PASSED".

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
-- Mango and Melon are covered; Dear is above the limit, Gone is off the menu and Other is not in the group.
insert into public.menu_items (id, category, name, price_paise, active) values
  ('40000000-0000-0000-0000-000000000001', 'Test', 'Mango', 16900, true),
  ('40000000-0000-0000-0000-000000000002', 'Test', 'Melon', 14900, true),
  ('40000000-0000-0000-0000-000000000003', 'Test', 'Dear', 16901, true),
  ('40000000-0000-0000-0000-000000000004', 'Test', 'Gone', 14900, false),
  ('40000000-0000-0000-0000-000000000005', 'Test', 'Other', 14900, true);
insert into public.subscription_type_items (subscription_type_id, menu_item_id)
select '30000000-0000-0000-0000-000000000001', id from public.menu_items
where id::text like '40000000-%' and name <> 'Other';
insert into public.plans (id, subscription_type_id, name, duration_code, servings, max_item_price_paise) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24, 16900),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Test Short', 'weekly', 3, null);

-- 1: customer one, outlet A. 2: customer two, outlet B, only 3 servings. 3: customer one, not paid.
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date) values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 381600, '2030-01-07'),
  ('70000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b', 3, 50700, 50700, '2030-01-09'),
  ('70000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 381600, '2030-01-07');
select public.activate_subscription('70000000-0000-0000-0000-000000000001');
select public.activate_subscription('70000000-0000-0000-0000-000000000002');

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

-- "state item can_change" for each day of a week, such as "chosen Mango t, missing - t".
create function pg_temp.week(p_subscription uuid, p_monday date, p_now timestamptz) returns text language sql as $$
  select string_agg((d ->> 'state') || ' ' || coalesce(d ->> 'item', '-') || ' ' || left(d ->> 'can_change', 1), ', ' order by d ->> 'date')
  from jsonb_array_elements(public.drink_week(null, p_subscription, p_monday, p_now) -> 0 -> 'days') d
$$;

create function pg_temp.same(p_what text, p_got text, p_expected text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_expected then
    raise exception 'FAIL: %: got "%", expected "%"', p_what, p_got, p_expected;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2030-01-07 is a Monday; its week closes on Sunday 2030-01-06 at 8 PM.
-- ---------------------------------------------------------------------------
do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  s1 constant uuid := '70000000-0000-0000-0000-000000000001';
  s2 constant uuid := '70000000-0000-0000-0000-000000000002';
  mango constant uuid := '40000000-0000-0000-0000-000000000001';
  melon constant uuid := '40000000-0000-0000-0000-000000000002';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  choose constant text := 'select public.choose_drinks(%L, %L, %L, %L)';
  drink constant text := 'select public.set_delivery_drink(%L, %L, %L, %L)';
  v_item text;
  who uuid;
  d uuid;
  n int;
begin
  execute 'set local role service_role';

  -- only the owner chooses: not a customer, outlet staff or nobody
  foreach who in array array['00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000a2', null] loop
    begin
      perform public.choose_drinks(s1, jsonb_build_object('2030-01-07', mango), who, '2030-01-06 10:00+05:30');
      raise exception 'FAIL: % chose a drink', who;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- only covered drinks, a running subscription and a day that is not a Sunday or passed; all days or none
  foreach v_item in array array['3', '4', '5', '9'] loop
    perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-07', mango, '2030-01-08',
      '40000000-0000-0000-0000-00000000000' || v_item), owner_user, '2030-01-06 10:00+05:30'), 'does not include');
  end loop;
  perform pg_temp.refused(format(choose, '70000000-0000-0000-0000-000000000003', jsonb_build_object('2030-01-07', mango), owner_user, '2030-01-06 10:00+05:30'), 'running subscription');
  perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-13', mango), owner_user, '2030-01-06 10:00+05:30'), 'Sundays');
  perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-05', mango), owner_user, '2030-01-06 10:00+05:30'), 'has passed');
  if exists (select 1 from public.drink_choices where subscription_id = s1) then
    raise exception 'FAIL: a refused choice was partly saved';
  end if;

  -- before 8 PM on Sunday: choose, change, and a second tap changes nothing
  n := public.choose_drinks(s1, jsonb_build_object('2030-01-07', mango, '2030-01-08', mango), owner_user, '2030-01-06 19:00+05:30');
  if n <> 2 then raise exception 'FAIL: % days saved, expected 2', n; end if;
  n := public.choose_drinks(s1, jsonb_build_object('2030-01-07', mango, '2030-01-08', melon), owner_user, '2030-01-06 19:59+05:30');
  if n <> 1 then raise exception 'FAIL: % days changed, expected 1', n; end if;
  perform pg_temp.same('before closing', pg_temp.week(s1, '2030-01-07', '2030-01-06 19:59+05:30'),
    'chosen Mango t, chosen Melon t, missing - t, missing - t, missing - t, missing - t');

  -- from 8 PM the chosen days are fixed; sending the same again is no error
  perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-07', melon), owner_user, '2030-01-06 20:00+05:30'), 'Too late');
  n := public.choose_drinks(s1, jsonb_build_object('2030-01-07', mango), owner_user, '2030-01-06 20:00+05:30');
  if n <> 0 then raise exception 'FAIL: the same choice changed % days', n; end if;

  -- days without a drink are chosen by Fruit Lab after closing, and can be corrected
  n := public.choose_drinks(s1, jsonb_build_object('2030-01-09', mango), owner_user, '2030-01-07 10:00+05:30');
  n := public.choose_drinks(s1, jsonb_build_object('2030-01-09', melon), owner_user, '2030-01-07 11:00+05:30');
  if n <> 1 then raise exception 'FAIL: Fruit Lab could not correct its own choice'; end if;
  perform pg_temp.same('after closing', pg_temp.week(s1, '2030-01-07', '2030-01-06 20:00+05:30'),
    'chosen Mango f, chosen Melon f, chosen Melon t, missing - t, missing - t, missing - t');

  -- the list carries the drink, or none
  n := public.generate_deliveries(a, '2030-01-07', '2030-01-06 20:30+05:30');
  n := public.generate_deliveries(a, '2030-01-10', '2030-01-09 20:30+05:30');
  select id into d from public.deliveries where subscription_id = s1 and scheduled_date = '2030-01-07' and menu_item_id = mango;
  if d is null then raise exception 'FAIL: Monday''s delivery has no Mango'; end if;
  perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-10', mango), owner_user, '2030-01-09 21:00+05:30'), 'has been made');

  -- swapping: owner only, covered drinks, with a reason, and not repeated the week after
  begin
    perform public.set_delivery_drink(d, melon, 'No mango', '00000000-0000-0000-0000-0000000000a2');
    raise exception 'FAIL: outlet staff swapped a drink';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.refused(format(drink, d, melon, '  ', owner_user), 'Write why');
  perform pg_temp.refused(format(drink, d, '40000000-0000-0000-0000-000000000003', 'No mango', owner_user), 'does not include');
  if not public.set_delivery_drink(d, melon, 'No mango', owner_user) then raise exception 'FAIL: swapping did nothing'; end if;
  if public.set_delivery_drink(d, melon, 'No mango', owner_user) then raise exception 'FAIL: swapped twice'; end if;
  if not exists (
    select 1 from public.delivery_status_history h where h.delivery_id = d and h.from_status = h.to_status
      and h.note = 'Drink changed from Mango to Melon: No mango' and h.actor_auth_user_id = owner_user
  ) then
    raise exception 'FAIL: the swap was not recorded';
  end if;
  perform public.update_delivery(d, 'prepared', null, null, owner_user);
  perform pg_temp.refused(format(drink, d, mango, 'Found some', owner_user), 'no longer waiting');

  -- a delivery without a drink gets one without a reason, and that one is repeated
  select id into d from public.deliveries where subscription_id = s1 and scheduled_date = '2030-01-10' and menu_item_id is null;
  if d is null then raise exception 'FAIL: Thursday should have no drink yet'; end if;
  if not public.set_delivery_drink(d, melon, null, owner_user, '2030-01-09 21:00+05:30') then
    raise exception 'FAIL: the first drink was not saved';
  end if;
  perform pg_temp.same('the week after', pg_temp.week(s1, '2030-01-14', '2030-01-12 10:00+05:30'),
    'repeat Mango t, repeat Melon t, repeat Melon t, repeat Melon t, missing - t, missing - t');
  perform pg_temp.same('a repeated week after closing', pg_temp.week(s1, '2030-01-14', '2030-01-13 20:00+05:30'),
    'repeat Mango f, repeat Melon f, repeat Melon f, repeat Melon f, missing - t, missing - t');
  perform pg_temp.refused(format(choose, s1, jsonb_build_object('2030-01-14', melon), owner_user, '2030-01-13 20:00+05:30'), 'Too late');

  -- a paused day needs no drink
  perform public.pause_subscription(s1, '2030-01-15', '2030-01-16', null, owner_user, '2030-01-12 10:00+05:30');
  execute 'reset role';

  -- a closed day needs none either, and a drink that left the menu is not repeated, even when the week is closed
  insert into public.holidays (outlet_id, holiday_date, reason) values (a, '2030-01-16', 'Test');
  update public.menu_items set active = false where id = mango;
  execute 'set local role service_role';
  perform pg_temp.same('with a pause, a closed day and Mango gone', pg_temp.week(s1, '2030-01-14', '2030-01-13 20:00+05:30'),
    'missing - t, off - f, off - f, repeat Melon f, missing - t, missing - t');
  n := public.generate_deliveries(a, '2030-01-14', '2030-01-13 20:30+05:30');
  if not exists (select 1 from public.deliveries where subscription_id = s1 and scheduled_date = '2030-01-14' and menu_item_id is null) then
    raise exception 'FAIL: a drink that is gone was put on the list';
  end if;

  -- 3 servings starting on a Wednesday need 3 drinks, and none the week after
  perform pg_temp.same('a mid-week start', pg_temp.week(s2, '2030-01-07', '2030-01-07 10:00+05:30'),
    'off - f, off - f, missing - t, missing - t, missing - t, off - f');
  perform pg_temp.same('no servings left', pg_temp.week(s2, '2030-01-14', '2030-01-07 10:00+05:30'),
    'off - f, off - f, off - f, off - f, off - f, off - f');

  -- an outlet sees its own running subscriptions
  select count(*) into n from jsonb_array_elements(public.drink_week(a, null, '2030-01-07', '2030-01-07 10:00+05:30'));
  if n <> 1 then raise exception 'FAIL: outlet A shows % subscriptions, expected 1', n; end if;
  perform pg_temp.same('drinks covered',
    (select string_agg(i ->> 'name', ', ') from jsonb_array_elements(public.covered_items() -> '50000000-0000-0000-0000-000000000002') i),
    'Dear, Melon');

  -- choosing touched no servings
  select count(*) into n from public.subscription_ledger where subscription_id in (s1, s2);
  if n <> 2 then raise exception 'FAIL: % ledger rows, expected only the 2 purchases', n; end if;

  -- the server cannot go around the functions
  begin
    insert into public.drink_choices (subscription_id, choice_date, menu_item_id, chosen_by, chosen_at)
    values (s1, '2030-02-04', melon, owner_user, now());
    raise exception 'FAIL: server wrote a choice directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.drink_choices set menu_item_id = melon;
    raise exception 'FAIL: server changed a choice directly';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
  perform pg_temp.refused('delete from public.drink_choices', 'append-only');
  perform pg_temp.refused('truncate public.drink_choices', 'append-only');

  -- 4 choices that changed something
  select count(*) into n from public.audit_logs where action = 'drinks_chosen' and actor_auth_user_id = owner_user;
  if n <> 4 then raise exception 'FAIL: % audit rows, expected 4', n; end if;

  -- the closing day and time are settings
  update public.outlets set choice_closes_weekday = 6, choice_closes_time = '18:00' where id = a;
  if public.choice_closes_at(a, '2030-01-09') <> '2030-01-05 18:00+05:30' then
    raise exception 'FAIL: the week closes at %', public.choice_closes_at(a, '2030-01-09');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------
select public.choose_drinks('70000000-0000-0000-0000-000000000002',
  '{"2030-01-09": "40000000-0000-0000-0000-000000000002"}', '00000000-0000-0000-0000-0000000000a1', '2030-01-07 10:00+05:30');

do $$
declare
  who record;
  at_a int;
  at_b int;
  t text;
  calls constant text[] := array[
    'select public.choose_drinks(gen_random_uuid(), ''{}'', null)',
    'select public.set_delivery_drink(gen_random_uuid(), null, null, null)',
    'select public.covered_items()',
    'select public.drink_week(null, null, current_date)',
    'select public.drink_on(gen_random_uuid(), current_date, now())',
    'select public.plan_covers(gen_random_uuid(), null)',
    'select public.choice_closes_at(gen_random_uuid(), current_date)',
    'select public.check_drink_chooser(null)'
  ];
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
           count(*) filter (where subscription_id = '70000000-0000-0000-0000-000000000002')
      into at_a, at_b from public.drink_choices;
    if (at_a > 0) <> who.sees_a or (at_b > 0) <> who.sees_b then
      raise exception 'FAIL: % has the wrong view of the choices', who.name;
    end if;

    foreach t in array calls || array[
      'insert into public.drink_choices default values',
      'update public.drink_choices set choice_date = null',
      'delete from public.drink_choices',
      'select chosen_by from public.drink_choices'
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
  foreach t in array calls || array['select id from public.drink_choices'] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL DRINK CHOICE TESTS PASSED' as result;

rollback;
