-- demo_data.sql
-- Practice data for the prototype: the two outlets and 20 made-up customers with subscriptions and pretend
-- payments. LOCAL OR STAGING ONLY, never production. Run after the migrations and 0001_menu_plans_offers.sql.
-- Safe to run twice: the second time adds nothing.
--
-- It stops without changing anything unless all of these are true:
--   1. the line below was run first in the same session, as a deliberate choice:
--        set fruitlab.allow_demo_data = 'yes';
--   2. every customer in the database is a demo customer (mobile +91 90000 000xx)
--   3. no real gateway was ever used here

begin;

do $$
begin
  if current_setting('fruitlab.allow_demo_data', true) is distinct from 'yes' then
    raise exception 'Demo data is not allowed here. Read the notes at the top of demo_data.sql.';
  end if;
  if exists (select 1 from public.customers where mobile not like '+9190000000__') then
    raise exception 'This database has customers that are not demo customers. Nothing was changed.';
  end if;
  if exists (select 1 from public.payments where provider <> 'fake') then
    raise exception 'This database has real payments. Nothing was changed.';
  end if;
end $$;

insert into public.outlets (name) values ('Puppalaguda'), ('Kompally') on conflict (name) do nothing;

-- Odd numbers belong to Puppalaguda, even numbers to Kompally.
insert into public.customers (id, full_name, mobile, outlet_id, source)
select ('d0000000-0000-4000-8000-0000000000' || lpad(v.n::text, 2, '0'))::uuid,
       v.name, '+9190000000' || lpad(v.n::text, 2, '0'), o.id, 'admin'
from (values
  (1, 'Demo Asha'),    (2, 'Demo Bala'),     (3, 'Demo Charan'), (4, 'Demo Divya'),  (5, 'Demo Esha'),
  (6, 'Demo Farhan'),  (7, 'Demo Gita'),     (8, 'Demo Hari'),   (9, 'Demo Indu'),   (10, 'Demo Jaya'),
  (11, 'Demo Kiran'),  (12, 'Demo Latha'),   (13, 'Demo Manoj'), (14, 'Demo Nisha'), (15, 'Demo Omar'),
  (16, 'Demo Priya'),  (17, 'Demo Qadir'),   (18, 'Demo Ravi'),  (19, 'Demo Sita'),  (20, 'Demo Tarun')
) as v (n, name)
join public.outlets o on o.name = case when v.n % 2 = 1 then 'Puppalaguda' else 'Kompally' end
on conflict (mobile) do nothing;

-- Customers 1 to 18 order one plan each at the normal price, starting on the next day that is not a Sunday.
-- Customers 19 and 20 have nothing yet, to try out a first purchase.
insert into public.subscriptions
  (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, source, start_date)
select ('d1000000-0000-4000-8000-0000000000' || right(c.mobile, 2))::uuid, c.id, p.id, c.outlet_id,
       p.servings, price.price_paise, price.price_paise, 'admin',
       day.tomorrow + case when extract(isodow from day.tomorrow) = 7 then 1 else 0 end
from public.customers c
join (values
  (0, 'Drink Monthly'), (1, 'Fruit Bowl Monthly'), (2, 'Drink Weekly'),
  (3, 'Drink Half Monthly'), (4, 'Fruit Bowl Weekly'), (5, 'Fruit Bowl Half Monthly')
) as pick (n, plan_name) on pick.n = right(c.mobile, 2)::int % 6
join public.plans p on p.name = pick.plan_name
cross join lateral (
  select pp.price_paise from public.plan_prices pp
  where pp.plan_id = p.id and pp.valid_from <= now() order by pp.valid_from desc limit 1
) as price
cross join (select (now() at time zone 'Asia/Kolkata')::date + 1 as tomorrow) as day
where right(c.mobile, 2)::int <= 18 and c.id::text like 'd0000000-%'
on conflict (id) do nothing;

insert into public.payments
  (subscription_id, customer_id, outlet_id, provider, gateway_order_id, amount_paise, expires_at)
select s.id, s.customer_id, s.outlet_id, 'fake', 'demo_order_' || right(s.id::text, 2), s.price_paid_paise,
       s.created_at + interval '30 minutes'
from public.subscriptions s where s.id::text like 'd1000000-%'
on conflict (subscription_id) do nothing;

-- Through the same function as a real payment: 1 to 14 paid, 15 and 16 failed, 17 and 18 still waiting.
select public.record_payment_event(
  'fake', 'demo_event_' || right(p.gateway_order_id, 2), case when v.n <= 14 then 'paid' else 'failed' end,
  p.gateway_order_id, 'demo_payment_' || right(p.gateway_order_id, 2), p.amount_paise, 'pretend')
from generate_series(1, 16) as v (n)
join public.payments p on p.gateway_order_id = 'demo_order_' || lpad(v.n::text, 2, '0');

commit;
