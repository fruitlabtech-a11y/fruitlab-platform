-- 0011_no_drink_without_delivery.sql
-- Tests that no drink can be chosen for a closed or paused day, as an old open page would try.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL DRINK DAY TESTS PASSED".

begin;

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.outlets (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A'),
  ('10000000-0000-0000-0000-00000000000b', 'Test Outlet B');
insert into public.staff_users (auth_user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.customers (id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a');
insert into public.subscription_types (id, name) values ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.menu_items (id, category, name, price_paise) values
  ('40000000-0000-0000-0000-000000000001', 'Test', 'Mango', 16900),
  ('40000000-0000-0000-0000-000000000002', 'Test', 'Melon', 14900);
insert into public.subscription_type_items (subscription_type_id, menu_item_id) values
  ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002');
insert into public.plans (id, subscription_type_id, name, duration_code, servings, max_item_price_paise) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24, 16900);
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date) values
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 381600, '2030-01-07');
select public.activate_subscription('70000000-0000-0000-0000-000000000001');

do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  b constant uuid := '10000000-0000-0000-0000-00000000000b';
  s constant uuid := '70000000-0000-0000-0000-000000000001';
  mango constant uuid := '40000000-0000-0000-0000-000000000001';
  melon constant uuid := '40000000-0000-0000-0000-000000000002';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  now_ constant timestamptz := '2030-01-05 10:00+05:30';
  tue_wed constant jsonb := jsonb_build_object('2030-01-08', mango, '2030-01-09', mango);
  v_outlet uuid;
  v_pause uuid;
  n int;
begin
  execute 'set local role service_role';

  -- closed for this outlet, then for all outlets: nothing is saved, not even the open day before it
  foreach v_outlet in array array[a, null] loop
    perform public.close_day(v_outlet, '2030-01-09', 'Test', owner_user);
    begin
      perform public.choose_drinks(s, tue_wed, owner_user, now_);
      raise exception 'FAIL: a drink was chosen for a closed day';
    exception when raise_exception then
      if sqlerrm <> 'Nothing was saved: Wed, 9 Jan is a closed day. Save again for the other days' then raise; end if;
    end;
    if exists (select 1 from public.drink_choices where subscription_id = s) then
      raise exception 'FAIL: a refused choice was partly saved';
    end if;
    perform public.reopen_day(v_outlet, '2030-01-09', owner_user);
  end loop;

  -- another outlet's closed day does not matter, and a reopened day can be chosen
  perform public.close_day(b, '2030-01-09', 'Test', owner_user);
  n := public.choose_drinks(s, tue_wed, owner_user, now_);
  if n <> 2 then raise exception 'FAIL: % days saved, expected 2', n; end if;

  -- closed after choosing: the choice stays, sending it again is no error, but it cannot be changed
  perform public.close_day(a, '2030-01-09', 'Test', owner_user);
  n := public.choose_drinks(s, tue_wed || jsonb_build_object('2030-01-10', melon), owner_user, now_);
  if n <> 1 then raise exception 'FAIL: % days saved around a closed day, expected 1', n; end if;
  begin
    perform public.choose_drinks(s, jsonb_build_object('2030-01-09', melon), owner_user, now_);
    raise exception 'FAIL: the drink of a closed day was changed';
  exception when raise_exception then
    if sqlerrm not like '%closed day%' then raise; end if;
  end;
  if (select menu_item_id from public.drink_choices where subscription_id = s and choice_date = '2030-01-09') <> mango then
    raise exception 'FAIL: the choice made before closing was lost';
  end if;

  -- paused from Friday until Tuesday: refused on the paused days, allowed on the day of return
  v_pause := public.pause_subscription(s, '2030-01-11', '2030-01-15', null, owner_user, now_);
  begin
    perform public.choose_drinks(s, jsonb_build_object('2030-01-11', mango), owner_user, now_);
    raise exception 'FAIL: a drink was chosen for a paused day';
  exception when raise_exception then
    if sqlerrm <> 'Nothing was saved: deliveries are paused on Fri, 11 Jan. Save again for the other days' then raise; end if;
  end;
  n := public.choose_drinks(s, jsonb_build_object('2030-01-15', mango), owner_user, now_);
  if n <> 1 then raise exception 'FAIL: the day of return was not saved'; end if;

  -- a cancelled pause no longer counts; a pause without a return date does
  perform public.cancel_pause(v_pause, owner_user, now_);
  n := public.choose_drinks(s, jsonb_build_object('2030-01-11', mango), owner_user, now_);
  if n <> 1 then raise exception 'FAIL: a cancelled pause still blocks a choice'; end if;
  perform public.pause_subscription(s, '2030-01-21', null, null, owner_user, now_);
  begin
    perform public.choose_drinks(s, jsonb_build_object('2030-02-04', mango), owner_user, now_);
    raise exception 'FAIL: a drink was chosen during a pause without an end';
  exception when raise_exception then
    if sqlerrm not like '%paused on%' then raise; end if;
  end;
  execute 'reset role';

  -- the rights are as before: only the server
  if has_function_privilege('anon', 'public.choose_drinks(uuid, jsonb, uuid, timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.choose_drinks(uuid, jsonb, uuid, timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'public.choose_drinks(uuid, jsonb, uuid, timestamptz)', 'execute') then
    raise exception 'FAIL: the wrong roles can choose drinks';
  end if;
end $$;

select 'ALL DRINK DAY TESTS PASSED' as result;

rollback;
