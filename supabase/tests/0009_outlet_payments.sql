-- 0009_outlet_payments.sql
-- Tests for cash or UPI taken at the outlet, returning it, and clearing a double payment.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL OUTLET PAYMENT TESTS PASSED".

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
insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a');
insert into public.subscription_types (id, name) values
  ('30000000-0000-0000-0000-000000000001', 'Test Type');
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan', 'monthly', 24);
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select ('70000000-0000-0000-0000-00000000000' || i)::uuid, '20000000-0000-0000-0000-000000000001',
       '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 24, 381600, 381600, '2020-01-01'
from generate_series(1, 6) as i;

do $$
declare
  s constant text := '70000000-0000-0000-0000-00000000000';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  who uuid;
  bad record;
  o jsonb;
  pay uuid[];
  p public.payments;
  r text;
  n int;
  state text;
begin
  execute 'set local role service_role';

  -- 1, 5 and 6 also have an online order; 2, 3 and 4 have none yet
  foreach n in array array[1, 5, 6] loop
    o := public.start_payment((s || n)::uuid, 'fake', owner_user);
    perform public.set_payment_order((o ->> 'payment_id')::uuid, 'test_order_' || n);
  end loop;

  -- only the owner: not outlet staff, not the customer, not nobody
  foreach who in array array['00000000-0000-0000-0000-0000000000a2'::uuid, '00000000-0000-0000-0000-0000000000c1', null] loop
    begin
      perform public.record_outlet_payment((s || 1)::uuid, 'fake', 'cash', null, who);
      raise exception 'FAIL: % recorded a payment', who;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- cash or UPI only, and UPI with 12 digits
  for bad in select * from (values
    ('card', null), (null, null), ('upi', null), ('upi', '12345'), ('upi', '12345678901a'), ('upi', '1234567890123')
  ) as v (method, reference) loop
    begin
      perform public.record_outlet_payment((s || 1)::uuid, 'fake', bad.method, bad.reference, owner_user);
      raise exception 'FAIL: accepted % %', bad.method, bad.reference;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;

  -- cash starts the subscription once, at the full saved price
  r := public.record_outlet_payment((s || 1)::uuid, 'fake', 'cash', null, owner_user);
  select * into p from public.payments where subscription_id = (s || 1)::uuid;
  select status into state from public.subscriptions where id = (s || 1)::uuid;
  if r <> 'activated' or state <> 'active' or p.status <> 'successful' or p.amount_received_paise <> 381600
     or p.method <> 'cash' or not p.taken_at_outlet or p.recorded_by <> owner_user then
    raise exception 'FAIL: after cash: %, %, %', r, state, to_jsonb(p);
  end if;
  r := public.record_outlet_payment((s || 1)::uuid, 'fake', 'cash', null, owner_user);
  select count(*) into n from public.subscription_ledger where subscription_id = (s || 1)::uuid;
  if r <> 'already_paid' or n <> 1 then raise exception 'FAIL: recording cash twice: %, % ledger rows', r, n; end if;

  -- a UPI reference number works once
  r := public.record_outlet_payment((s || 2)::uuid, 'fake', 'upi', '123456789012', owner_user);
  if r <> 'activated' then raise exception 'FAIL: after UPI: %', r; end if;
  begin
    perform public.record_outlet_payment((s || 3)::uuid, 'fake', 'upi', '123456789012', owner_user);
    raise exception 'FAIL: a UPI reference was used twice';
  exception when raise_exception then
    if sqlerrm not like 'This UPI reference%' then raise; end if;
  end;
  select status into state from public.subscriptions where id = (s || 3)::uuid;
  if state <> 'pending_payment' then raise exception 'FAIL: subscription 3 is %', state; end if;
  r := public.record_outlet_payment((s || 3)::uuid, 'fake', 'upi', '123456789013', owner_user);
  if r <> 'activated' then raise exception 'FAIL: a new UPI reference gave %', r; end if;

  -- an order that ran out of time cannot be paid this way
  r := public.record_outlet_payment((s || 4)::uuid, 'fake', 'cash', null, owner_user, now() + interval '31 minutes');
  select status into state from public.subscriptions where id = (s || 4)::uuid;
  if r <> 'lapsed' or state <> 'pending_payment' then raise exception 'FAIL: lapsed order: %, %', r, state; end if;

  -- paying the same order online afterwards is noticed, and nothing starts twice
  r := public.record_payment_event('fake', 'test_e1', 'paid', 'test_order_1', 'test_pay_1', 381600, 'upi');
  select * into p from public.payments where subscription_id = (s || 1)::uuid;
  select count(*) into n from public.subscription_ledger where subscription_id = (s || 1)::uuid;
  if r <> 'flagged' or p.problem <> 'paid_twice' or p.status <> 'successful' or n <> 1 then
    raise exception 'FAIL: paid online after cash: %, %, % ledger rows', r, to_jsonb(p), n;
  end if;

  -- clearing it: owner only, with a note, once
  begin
    perform public.clear_paid_twice(p.id, 'Returned', '00000000-0000-0000-0000-0000000000a2');
    raise exception 'FAIL: staff cleared a double payment';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.clear_paid_twice(p.id, '  ', owner_user);
    raise exception 'FAIL: cleared without a note';
  exception when raise_exception then
    if sqlerrm not like 'A note%' then raise; end if;
  end;
  if not public.clear_paid_twice(p.id, 'Returned in the gateway', owner_user)
     or public.clear_paid_twice(p.id, 'Returned in the gateway', owner_user) then
    raise exception 'FAIL: clearing should work exactly once';
  end if;

  -- an online payment of 5, and 6 with a wrong amount that was then paid again
  perform public.record_payment_event('fake', 'test_e5', 'paid', 'test_order_5', 'test_pay_5', 381600, 'upi');
  perform public.record_payment_event('fake', 'test_e6', 'paid', 'test_order_6', 'test_pay_6', 100, 'upi');
  perform public.record_payment_event('fake', 'test_e7', 'paid', 'test_order_6', 'test_pay_7', 381600, 'upi');
  pay := array(select x.id from public.payments x where x.subscription_id::text like s || '%' order by x.subscription_id);
  begin
    perform public.clear_paid_twice((select x.id from public.payments x where x.subscription_id = (s || 6)::uuid), 'x', owner_user);
    raise exception 'FAIL: cleared a payment that still needs a decision';
  exception when raise_exception then
    if sqlerrm not like 'Accept or refund%' then raise; end if;
  end;

  -- accepting it keeps the warning about the second payment, which can then be cleared
  select * into p from public.payments where subscription_id = (s || 6)::uuid;
  if not public.accept_flagged_payment(p.id, 'Goodwill', owner_user) then raise exception 'FAIL: could not accept'; end if;
  select * into p from public.payments where id = p.id;
  if p.status <> 'successful' or p.problem is distinct from 'paid_twice'
     or not public.clear_paid_twice(p.id, 'Returned in the gateway', owner_user) then
    raise exception 'FAIL: accepting lost the second payment: %', to_jsonb(p);
  end if;

  -- returning outlet money: it stays open until the owner confirms
  o := public.request_refund(pay[1], 'Moving away', owner_user);
  select status into state from public.subscriptions where id = (s || 1)::uuid;
  if o ->> 'status' <> 'requested' or state <> 'refund_pending' then raise exception 'FAIL: refund asked: %, %', o, state; end if;
  begin
    perform public.confirm_outlet_refund(pay[1], '00000000-0000-0000-0000-0000000000a2');
    raise exception 'FAIL: staff confirmed a refund';
  exception when insufficient_privilege then null;
  end;
  if not public.confirm_outlet_refund(pay[1], owner_user) or public.confirm_outlet_refund(pay[1], owner_user) then
    raise exception 'FAIL: confirming a refund should work exactly once';
  end if;
  select x.status || ' ' || y.status into state
  from public.payments x join public.subscriptions y on y.id = x.subscription_id where x.id = pay[1];
  select sum(quantity) into n from public.subscription_ledger where subscription_id = (s || 1)::uuid;
  if state <> 'refunded refunded' or n <> 0 then
    raise exception 'FAIL: after the refund: %', state;
  end if;

  -- not without a refund, and not for an online payment, even while its refund is open
  perform public.request_refund((select x.id from public.payments x where x.subscription_id = (s || 5)::uuid), 'Test', owner_user);
  foreach n in array array[2, 5] loop
    begin
      perform public.confirm_outlet_refund((select x.id from public.payments x where x.subscription_id = (s || n)::uuid), owner_user);
      raise exception 'FAIL: confirmed a refund by hand for subscription %', n;
    exception when raise_exception then
      if sqlerrm not like 'There is no outlet refund%' then raise; end if;
    end;
  end loop;

  execute 'reset role';
  select count(*) into n from public.audit_logs
  where actor_auth_user_id = owner_user
    and action in ('outlet_payment_recorded', 'outlet_refund_confirmed', 'paid_twice_cleared');
  if n <> 6 then raise exception 'FAIL: expected 6 audit rows, got %', n; end if;
  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a subscription does not match its ledger';
  end if;

  for bad in select x.signature, y.role from
    (values ('public.record_outlet_payment(uuid, text, text, text, uuid, timestamptz)'),
            ('public.confirm_outlet_refund(uuid, uuid)'), ('public.clear_paid_twice(uuid, text, uuid)')) as x (signature),
    (values ('anon'), ('authenticated')) as y (role)
  loop
    if has_function_privilege(bad.role, bad.signature, 'execute') then
      raise exception 'FAIL: % can run %', bad.role, bad.signature;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.payments', 'recorded_by', 'select')
     or has_column_privilege('authenticated', 'public.payments', 'taken_at_outlet', 'select') then
    raise exception 'FAIL: the browser can read who recorded a payment';
  end if;
end;
$$;

select 'ALL OUTLET PAYMENT TESTS PASSED' as result;

rollback;
