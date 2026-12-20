-- 0002_plans_prices_offers.sql
-- Tests for the plans, prices and offers migration: access rules, constraints and price history.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL PLAN AND PRICE TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c1');

insert into public.outlets (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A');

insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a');

insert into public.subscription_types (id, name, active) values
  ('30000000-0000-0000-0000-000000000001', 'Test Type On Sale', true),
  ('30000000-0000-0000-0000-000000000002', 'Test Type Hidden', false);

insert into public.menu_items (id, category, name, price_paise, active) values
  ('40000000-0000-0000-0000-000000000001', 'Test', 'Item On Sale', 15900, true),
  ('40000000-0000-0000-0000-000000000002', 'Test', 'Item Hidden', 15900, false);

insert into public.subscription_type_items (subscription_type_id, menu_item_id) values
  ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002');

-- plan 1: on sale; plan 2: inactive; plan 3: active but its type is hidden
insert into public.plans (id, subscription_type_id, name, duration_code, servings, active) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan On Sale', 'monthly', 24, true),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Test Plan Inactive', 'monthly', 24, false),
  ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', 'Test Plan Hidden Type', 'monthly', 24, true);

-- plan 1 has a current price and a future one
insert into public.plan_prices (plan_id, price_paise, valid_from) values
  ('50000000-0000-0000-0000-000000000001', 381600, now() - interval '1 day'),
  ('50000000-0000-0000-0000-000000000001', 400000, now() + interval '30 days'),
  ('50000000-0000-0000-0000-000000000002', 381600, now() - interval '1 day'),
  ('50000000-0000-0000-0000-000000000003', 381600, now() - interval '1 day');

insert into public.offers (id, name, valid_from, active) values
  ('60000000-0000-0000-0000-000000000001', 'Test Offer', current_date, true);

insert into public.offer_plans (offer_id, plan_id, discount_paise) values
  ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 19100);

-- ---------------------------------------------------------------------------
-- Constraint tests (as the database owner)
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    update public.plan_prices set price_paise = 1 where plan_id = '50000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: a price was changed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    delete from public.plan_prices where plan_id = '50000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: a price was deleted';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    truncate public.plan_prices;
    raise exception 'FAIL: price history was wiped';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    insert into public.plan_prices (plan_id, price_paise) values ('50000000-0000-0000-0000-000000000001', 0);
    raise exception 'FAIL: a zero price was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into public.plan_prices (plan_id, price_paise, valid_from)
      values ('50000000-0000-0000-0000-000000000001', 1, now() - interval '1 day');
    raise exception 'FAIL: two prices with the same start were accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.offer_plans (offer_id, plan_id, discount_paise, discount_percent)
      values ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', 100, 5);
    raise exception 'FAIL: a discount with both rupees and percent was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into public.offer_plans (offer_id, plan_id)
      values ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002');
    raise exception 'FAIL: an offer without a discount was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into public.offers (name, valid_from, month_day_from) values ('Bad Window', current_date, 26);
    raise exception 'FAIL: half a monthly window was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into public.offers (name, valid_from, valid_to) values ('Bad Dates', current_date, current_date - 1);
    raise exception 'FAIL: an offer ending before it starts was accepted';
  exception when check_violation then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------

-- anonymous visitors: no access to any of the tables
do $$
declare t text;
begin
  execute 'set local role anon';
  foreach t in array array['subscription_types', 'menu_items', 'subscription_type_items', 'plans',
                           'plan_prices', 'offers', 'offer_plans'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
      raise exception 'FAIL: anon could read %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

-- a customer and an outlet staff member see the same thing: only what is on sale, and can change nothing
do $$
declare
  n int;
  t text;
  who text;
begin
  foreach who in array array['00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a2'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who)::text, true);
    execute 'set local role authenticated';

    select count(*) into n from public.subscription_types where id::text like '30000000-%';
    if n <> 1 then raise exception 'FAIL: % sees % test types, expected 1', who, n; end if;

    select count(*) into n from public.menu_items where id::text like '40000000-%';
    if n <> 1 then raise exception 'FAIL: % sees % test items, expected 1', who, n; end if;

    select count(*) into n from public.subscription_type_items where subscription_type_id::text like '30000000-%';
    if n <> 1 then raise exception 'FAIL: % sees % test type items, expected 1', who, n; end if;

    select count(*) into n from public.plans where id::text like '50000000-%';
    if n <> 1 then raise exception 'FAIL: % sees % test plans, expected 1', who, n; end if;

    select count(*) into n from public.plan_prices where plan_id::text like '50000000-%';
    if n <> 1 then raise exception 'FAIL: % sees % test prices, expected only the current one', who, n; end if;

    select count(*) into n from public.offers;
    if n <> 0 then raise exception 'FAIL: % can read offers', who; end if;

    select count(*) into n from public.offer_plans;
    if n <> 0 then raise exception 'FAIL: % can read offer discounts', who; end if;

    foreach t in array array['subscription_types', 'menu_items', 'subscription_type_items', 'plans',
                             'plan_prices', 'offers', 'offer_plans'] loop
      begin
        execute format('insert into public.%I default values', t);
        raise exception 'FAIL: % could insert into %', who, t;
      exception when insufficient_privilege then null;
      end;
      begin
        execute format('update public.%I set created_at = now()', t);
        raise exception 'FAIL: % could update %', who, t;
      exception when insufficient_privilege then null;
      end;
      begin
        execute format('delete from public.%I', t);
        raise exception 'FAIL: % could delete from %', who, t;
      exception when insufficient_privilege then null;
      end;
    end loop;

    execute 'reset role';
  end loop;
end $$;

-- owner: sees everything, including future prices and hidden rows, but writes only through the server
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true);
  execute 'set local role authenticated';

  select count(*) into n from public.subscription_types where id::text like '30000000-%';
  if n <> 2 then raise exception 'FAIL: owner sees % test types, expected 2', n; end if;

  select count(*) into n from public.subscription_type_items where subscription_type_id::text like '30000000-%';
  if n <> 2 then raise exception 'FAIL: owner sees % test type items, expected 2', n; end if;

  select count(*) into n from public.plans where id::text like '50000000-%';
  if n <> 3 then raise exception 'FAIL: owner sees % test plans, expected 3', n; end if;

  select count(*) into n from public.plan_prices where plan_id::text like '50000000-%';
  if n <> 4 then raise exception 'FAIL: owner sees % test prices, expected 4', n; end if;

  select count(*) into n from public.offers where id::text like '60000000-%';
  if n <> 1 then raise exception 'FAIL: owner sees % test offers, expected 1', n; end if;

  select count(*) into n from public.offer_plans where offer_id::text like '60000000-%';
  if n <> 1 then raise exception 'FAIL: owner sees % test discounts, expected 1', n; end if;

  begin
    insert into public.plan_prices (plan_id, price_paise) values ('50000000-0000-0000-0000-000000000001', 100);
    raise exception 'FAIL: owner changed a price from the browser';
  exception when insufficient_privilege then null;
  end;

  execute 'reset role';
end $$;

-- server (service role): can add a price, cannot rewrite price history
do $$
begin
  execute 'set local role service_role';

  insert into public.plan_prices (plan_id, price_paise) values ('50000000-0000-0000-0000-000000000001', 390000);

  begin
    update public.plan_prices set price_paise = 1 where plan_id = '50000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: server changed an old price';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.plan_prices where plan_id = '50000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: server deleted an old price';
  exception when insufficient_privilege then null;
  end;

  execute 'reset role';
end $$;

select 'ALL PLAN AND PRICE TESTS PASSED' as result;

rollback;
