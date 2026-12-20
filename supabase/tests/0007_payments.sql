-- 0007_payments.sql
-- Tests for orders, gateway messages, flagged payments, refunds and access rules.
-- Run on a LOCAL or STAGING database only, after the migrations. Works with or without the seed data.
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- On success it prints "ALL PAYMENT TESTS PASSED".

begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2');

insert into public.outlets (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A');

insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a');

insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Customer Two', '+919876543211', '10000000-0000-0000-0000-00000000000a');

insert into public.subscription_types (id, name) values
  ('30000000-0000-0000-0000-000000000001', 'Test Type 1'),
  ('30000000-0000-0000-0000-000000000002', 'Test Type 2');
insert into public.plans (id, subscription_type_id, name, duration_code, servings) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Test Plan 1', 'monthly', 24),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'Test Plan 2', 'monthly', 24);
insert into public.offers (id, name, valid_from, new_customers_only) values
  ('60000000-0000-0000-0000-000000000001', 'Test new member', '2020-01-01', true),
  ('60000000-0000-0000-0000-000000000002', 'Test payday', '2020-01-01', false);

-- Customer one: 1 and 2 new-member price (types 1 and 2); 3 payday price (type 1, so a renewal after 1);
-- 4 payday price (type 2); 5 normal price. Customer two: 6, 7 and 8, normal price.
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, discount_paise, price_paid_paise, applied_offer_ids, start_date)
select ('70000000-0000-0000-0000-00000000000' || v.n)::uuid, ('20000000-0000-0000-0000-00000000000' || v.customer)::uuid,
       ('50000000-0000-0000-0000-00000000000' || v.plan)::uuid, '10000000-0000-0000-0000-00000000000a',
       24, 381600, v.discount, 381600 - v.discount, v.offers::uuid[], '2020-01-01'
from (values
  (1, 1, 1, 19100, '{60000000-0000-0000-0000-000000000001}'),
  (2, 1, 2, 19100, '{60000000-0000-0000-0000-000000000001}'),
  (3, 1, 1, 10000, '{60000000-0000-0000-0000-000000000002}'),
  (4, 1, 2, 10000, '{60000000-0000-0000-0000-000000000002}'),
  (5, 1, 1, 0, '{}'),
  (6, 2, 1, 0, '{}'),
  (7, 2, 1, 0, '{}'),
  (8, 2, 1, 0, '{}')
) as v (n, customer, plan, discount, offers);

do $$
declare
  s constant text := '70000000-0000-0000-0000-00000000000';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  staff_a constant uuid := '00000000-0000-0000-0000-0000000000a2';
  one constant uuid := '00000000-0000-0000-0000-0000000000c1';
  two constant uuid := '00000000-0000-0000-0000-0000000000c2';
  who uuid;
  o jsonb;
  again jsonb;
  pay uuid[];
  r text;
  n int;
  state text;
begin
  execute 'set local role service_role';

  -- only the customer or the owner can start a payment
  foreach who in array array[two, staff_a, null] loop
    begin
      perform public.start_payment((s || 1)::uuid, 'fake', who);
      raise exception 'FAIL: % started a payment for customer one', who;
    exception when insufficient_privilege then null;
    end;
  end loop;

  -- the amount comes from the saved subscription, and asking again gives the same order
  o := public.start_payment((s || 1)::uuid, 'fake', one);
  if (o ->> 'amount_paise')::int <> 362500 then raise exception 'FAIL: wrong order: %', o; end if;
  if public.set_payment_order((o ->> 'payment_id')::uuid, 'order_1') <> 'order_1'
     or public.set_payment_order((o ->> 'payment_id')::uuid, 'order_other') <> 'order_1' then
    raise exception 'FAIL: the gateway order number was replaced';
  end if;
  again := public.start_payment((s || 1)::uuid, 'fake', one);
  if again ->> 'payment_id' <> o ->> 'payment_id' or again ->> 'gateway_order_id' <> 'order_1' then
    raise exception 'FAIL: a second order was made: %', again;
  end if;

  -- 30 minutes
  o := public.start_payment((s || 1)::uuid, 'fake', one, now() + interval '29 minutes');
  if o ? 'problem' then raise exception 'FAIL: lapsed too early: %', o; end if;
  o := public.start_payment((s || 1)::uuid, 'fake', one, now() + interval '30 minutes');
  if o ->> 'problem' is distinct from 'lapsed' then raise exception 'FAIL: did not lapse: %', o; end if;

  -- open the other orders before anything is paid
  for i in 2..8 loop
    o := public.start_payment((s || i)::uuid, 'fake', owner_user);
    perform public.set_payment_order((o ->> 'payment_id')::uuid, 'order_' || i);
  end loop;
  pay := array(select id from public.payments where gateway_order_id like 'order\__' order by gateway_order_id);

  -- a failed payment does not start the subscription, and the customer can try again
  r := public.record_payment_event('fake', 'e1', 'failed', 'order_1', 'pay_1a', 362500, 'upi');
  select status into state from public.subscriptions where id = (s || 1)::uuid;
  if r <> 'failed' or state <> 'pending_payment' then raise exception 'FAIL: after a failed payment: %, %', r, state; end if;
  o := public.start_payment((s || 1)::uuid, 'fake', one);
  if o ->> 'gateway_order_id' is distinct from 'order_1' then raise exception 'FAIL: could not try again: %', o; end if;

  -- paid: starts once; the same message, or another message about the same payment, changes nothing
  r := public.record_payment_event('fake', 'e2', 'paid', 'order_1', 'pay_1b', 362500, 'upi');
  select status into state from public.subscriptions where id = (s || 1)::uuid;
  if r <> 'activated' or state <> 'active' then raise exception 'FAIL: after paying: %, %', r, state; end if;
  r := public.record_payment_event('fake', 'e2', 'paid', 'order_1', 'pay_1b', 362500, 'upi');
  if r <> 'duplicate' then raise exception 'FAIL: the same message twice gave %', r; end if;
  r := public.record_payment_event('fake', 'e3', 'paid', 'order_1', 'pay_1b', 362500, 'upi');
  if r <> 'ignored' then raise exception 'FAIL: a second message about one payment gave %', r; end if;
  r := public.record_payment_event('fake', 'e4', 'failed', 'order_1', 'pay_1a', 362500, 'upi');
  select status into state from public.payments where id = pay[1];
  if r <> 'ignored' or state <> 'successful' then raise exception 'FAIL: a late failure gave %, %', r, state; end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = (s || 1)::uuid;
  if n <> 24 then raise exception 'FAIL: % servings after paying once', n; end if;
  o := public.start_payment((s || 1)::uuid, 'fake', one);
  if o ->> 'problem' is distinct from 'already_paid' then raise exception 'FAIL: could pay again: %', o; end if;

  -- a second, different payment for the same order is flagged but adds nothing
  r := public.record_payment_event('fake', 'e5', 'paid', 'order_1', 'pay_1c', 362500, 'upi');
  select sum(quantity) into n from public.subscription_ledger where subscription_id = (s || 1)::uuid;
  if r <> 'flagged' or n <> 24 then raise exception 'FAIL: paying twice gave %, % servings', r, n; end if;

  -- unknown order
  r := public.record_payment_event('fake', 'e6', 'paid', 'order_nobody', 'pay_x', 362500, 'upi');
  if r <> 'unknown_order' then raise exception 'FAIL: an unknown order gave %', r; end if;
  r := public.record_payment_event('fake', 'e6', 'paid', 'order_nobody', 'pay_x', 362500, 'upi');
  if r <> 'duplicate' then raise exception 'FAIL: an unknown order twice gave %', r; end if;

  -- after the first payment: new-member price (2) and offer on a renewal (3) are stopped;
  -- payday on another type (4) and the normal price (5) are fine
  for i in 2..5 loop
    o := public.start_payment((s || i)::uuid, 'fake', one);
    if (o ->> 'problem' is not distinct from 'offer_used') <> (i in (2, 3)) then
      raise exception 'FAIL: order % gave %', i, o;
    end if;
  end loop;
  -- money that arrives for a stopped order is flagged; the owner decides
  r := public.record_payment_event('fake', 'e7', 'paid', 'order_2', 'pay_2', 362500, 'card');
  select status into state from public.subscriptions where id = (s || 2)::uuid;
  if r <> 'flagged' or state <> 'pending_payment' then raise exception 'FAIL: stopped order gave %, %', r, state; end if;

  -- wrong amount
  r := public.record_payment_event('fake', 'e8', 'paid', 'order_6', 'pay_6', 100, 'upi');
  select status into state from public.subscriptions where id = (s || 6)::uuid;
  if r <> 'flagged' or state <> 'pending_payment' then raise exception 'FAIL: a wrong amount gave %, %', r, state; end if;

  -- accepting a flagged payment: owner only, with a reason, once
  begin
    perform public.accept_flagged_payment(pay[2], 'Goodwill', staff_a);
    raise exception 'FAIL: staff accepted a payment';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.accept_flagged_payment(pay[2], ' ', owner_user);
    raise exception 'FAIL: accepted without a reason';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  if not public.accept_flagged_payment(pay[2], 'Goodwill', owner_user) then raise exception 'FAIL: accepting did nothing'; end if;
  if public.accept_flagged_payment(pay[2], 'Goodwill', owner_user) then raise exception 'FAIL: accepted twice'; end if;
  select status into state from public.subscriptions where id = (s || 2)::uuid;
  if state <> 'active' then raise exception 'FAIL: an accepted payment left it %', state; end if;

  -- refunding a flagged payment returns what was received; the subscription never started
  o := public.request_refund(pay[6], 'Wrong amount', owner_user);
  if (o ->> 'amount_paise')::int <> 100 then raise exception 'FAIL: wrong refund: %', o; end if;
  begin
    perform public.accept_flagged_payment(pay[6], 'Changed my mind', owner_user);
    raise exception 'FAIL: accepted a payment that is being refunded';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  perform public.complete_refund((o ->> 'refund_id')::uuid, 'rfnd_6');

  -- an order that was never paid cannot be refunded
  begin
    perform public.request_refund(pay[8], 'Nothing paid', owner_user);
    raise exception 'FAIL: refunded an unpaid order';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- incomplete messages are refused
  begin
    perform public.record_payment_event('fake', 'e9', 'paid', 'order_7', null, 381600, 'upi');
    raise exception 'FAIL: accepted a payment without a number';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- money that arrives after the order lapsed still starts the subscription
  execute 'reset role';
  update public.payments set expires_at = now() - interval '1 hour' where id = pay[7];
  execute 'set local role service_role';
  r := public.record_payment_event('fake', 'e10', 'paid', 'order_7', 'pay_7', 381600, 'upi');
  if r <> 'activated' then raise exception 'FAIL: late money gave %', r; end if;

  -- the server cannot go around the functions
  begin
    perform public.activate_subscription((s || 8)::uuid);
    raise exception 'FAIL: server started a subscription without a payment';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.payments set status = 'failed';
    raise exception 'FAIL: server changed a payment directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.payment_events default values;
    raise exception 'FAIL: server wrote a payment event directly';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------
-- Refunding a running subscription (7): one delivered, one scheduled, one on its way
-- ---------------------------------------------------------------------------
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date)
select ('80000000-0000-0000-0000-00000000000' || i)::uuid, '70000000-0000-0000-0000-000000000007',
       '10000000-0000-0000-0000-00000000000a', date '2020-01-01' + i
from generate_series(1, 3) as i;

do $$
declare
  sub constant uuid := '70000000-0000-0000-0000-000000000007';
  owner_user constant uuid := '00000000-0000-0000-0000-0000000000a1';
  staff_a constant uuid := '00000000-0000-0000-0000-0000000000a2';
  p uuid;
  o jsonb;
  n int;
  state text;
begin
  select id into p from public.payments where subscription_id = sub;
  execute 'set local role service_role';
  perform public.update_delivery('80000000-0000-0000-0000-000000000001', 'delivered', null, null, staff_a);
  perform public.update_delivery('80000000-0000-0000-0000-000000000003', 'dispatched', null, null, staff_a);

  begin
    perform public.request_refund(p, 'Moving away', staff_a);
    raise exception 'FAIL: staff made a refund';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.request_refund(p, ' ', owner_user);
    raise exception 'FAIL: a refund without a reason';
  exception when check_violation then null;
  end;
  begin
    perform public.request_refund(p, 'Moving away', owner_user);
    raise exception 'FAIL: a refund while a delivery is on its way';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
  perform public.update_delivery('80000000-0000-0000-0000-000000000003', 'failed', 'late', null, staff_a);

  -- the full amount, the remaining servings cancelled, the open delivery skipped
  o := public.request_refund(p, 'Moving away', owner_user);
  if (o ->> 'amount_paise')::int <> 381600 or o ->> 'gateway_payment_id' <> 'pay_7' then
    raise exception 'FAIL: wrong refund: %', o;
  end if;
  if public.request_refund(p, 'Moving away', owner_user) ->> 'refund_id' <> o ->> 'refund_id' then
    raise exception 'FAIL: a second refund was made';
  end if;
  select sum(quantity) into n from public.subscription_ledger where subscription_id = sub;
  select status into state from public.subscriptions where id = sub;
  if n <> 0 or state <> 'refund_pending' then raise exception 'FAIL: while refunding: % left, %', n, state; end if;
  select status into state from public.deliveries where id = '80000000-0000-0000-0000-000000000002';
  if state <> 'skipped' then raise exception 'FAIL: the open delivery is %', state; end if;

  if not public.complete_refund((o ->> 'refund_id')::uuid, 'rfnd_7') then raise exception 'FAIL: completing did nothing'; end if;
  if public.complete_refund((o ->> 'refund_id')::uuid, 'rfnd_7') then raise exception 'FAIL: completed twice'; end if;
  select status into state from public.subscriptions where id = sub;
  if state <> 'refunded' then raise exception 'FAIL: after the refund it is %', state; end if;
  select status into state from public.payments where id = p;
  if state <> 'refunded' then raise exception 'FAIL: after the refund the payment is %', state; end if;

  if exists (select 1 from public.subscription_problems()) then
    raise exception 'FAIL: a subscription does not match its ledger';
  end if;
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------
-- Records cannot be wiped, and access tests one role at a time
-- ---------------------------------------------------------------------------
do $$
declare
  who record;
  of_one int;
  of_two int;
  back int;
  t text;
begin
  foreach t in array array[
    'delete from public.payments', 'truncate public.payments cascade',
    'update public.payment_events set outcome = ''x''', 'delete from public.payment_events',
    'truncate public.payment_events', 'delete from public.refunds', 'truncate public.refunds'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: this was allowed: %', t;
    exception when raise_exception then
      if sqlerrm like 'FAIL:%' then raise; end if;
    end;
  end loop;

  for who in select * from (values
    ('customer one', '00000000-0000-0000-0000-0000000000c1', true,  false),
    ('customer two', '00000000-0000-0000-0000-0000000000c2', false, true),
    ('staff A',      '00000000-0000-0000-0000-0000000000a2', false, false),
    ('owner',        '00000000-0000-0000-0000-0000000000a1', true,  true),
    ('a stranger',   '00000000-0000-0000-0000-0000000000ff', false, false)
  ) as v (name, id, sees_one, sees_two) loop
    perform set_config('request.jwt.claims', json_build_object('sub', who.id)::text, true);
    execute 'set local role authenticated';

    select count(*) filter (where customer_id = '20000000-0000-0000-0000-000000000001'),
           count(*) filter (where customer_id = '20000000-0000-0000-0000-000000000002')
      into of_one, of_two from public.payments;
    if (of_one > 0) <> who.sees_one or (of_two > 0) <> who.sees_two then
      raise exception 'FAIL: % has the wrong view of the payments', who.name;
    end if;
    -- both refunds belong to customer two
    select count(*) into back from public.refunds;
    if (back > 0) <> who.sees_two then raise exception 'FAIL: % has the wrong view of the refunds', who.name; end if;

    foreach t in array array[
      'insert into public.payments default values',
      'update public.payments set status = ''successful''',
      'delete from public.payments',
      'select problem from public.payments',
      'select gateway_payment_id from public.payments',
      'select id from public.payment_events',
      'insert into public.payment_events default values',
      'insert into public.refunds default values',
      'update public.refunds set status = ''done''',
      'select reason from public.refunds',
      'select public.start_payment(gen_random_uuid(), ''fake'', null)',
      'select public.set_payment_order(gen_random_uuid(), ''x'')',
      'select public.record_payment_event(''fake'', ''x'', ''paid'', ''x'', ''x'', 1, null)',
      'select public.accept_flagged_payment(gen_random_uuid(), ''x'', null)',
      'select public.request_refund(gen_random_uuid(), ''x'', null)',
      'select public.complete_refund(gen_random_uuid(), ''x'')',
      'select public.is_active_owner(null)',
      'select public.lock_order(gen_random_uuid())'
    ] loop
      begin
        execute t;
        raise exception 'FAIL: % could run: %', who.name, t;
      exception when insufficient_privilege then
        if sqlerrm like 'Only the owner%' then
          raise exception 'FAIL: % reached the function: %', who.name, t;
        end if;
      end;
    end loop;
    execute 'reset role';
  end loop;

  execute 'set local role anon';
  foreach t in array array[
    'select id from public.payments',
    'select id from public.payment_events',
    'select id from public.refunds',
    'select public.start_payment(gen_random_uuid(), ''fake'', null)',
    'select public.record_payment_event(''fake'', ''x'', ''paid'', ''x'', ''x'', 1, null)',
    'select public.complete_refund(gen_random_uuid(), ''x'')'
  ] loop
    begin
      execute t;
      raise exception 'FAIL: anon could run: %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  execute 'reset role';
end $$;

select 'ALL PAYMENT TESTS PASSED' as result;

rollback;
