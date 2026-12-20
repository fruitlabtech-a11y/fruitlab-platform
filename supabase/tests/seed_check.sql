-- seed_check.sql
-- Checks the starting data right after supabase/seed/0001_menu_plans_offers.sql. Reads only, changes nothing.
-- Used by CI on an empty database; it will fail later on, once the owner changes the menu or prices.

do $$
declare n int;
begin
  select count(*) into n from public.menu_items;
  if n <> 71 then raise exception 'FAIL: % menu items, expected 71', n; end if;

  select count(*) into n from public.plan_prices;
  if n <> 6 then raise exception 'FAIL: % prices, expected 6', n; end if;

  select count(*) into n
  from public.plans p
  join public.subscription_type_items ti on ti.subscription_type_id = p.subscription_type_id
  join public.menu_items m on m.id = ti.menu_item_id
  where p.name = 'Drink Monthly' and m.price_paise <= p.max_item_price_paise;
  if n <> 34 then raise exception 'FAIL: Drink Monthly covers % items, expected 34', n; end if;

  select count(*) into n
  from public.offer_plans op
  join public.offers o on o.id = op.offer_id
  join public.plans p on p.id = op.plan_id
  join public.plan_prices pp on pp.plan_id = p.id
  where o.name = 'New member' and o.active
    and (p.name, pp.price_paise - op.discount_paise) in (('Drink Monthly', 362500), ('Fruit Bowl Monthly', 339700));
  if n <> 2 then raise exception 'FAIL: new-member prices are wrong'; end if;

  if exists (select 1 from public.offers where name = 'Payday' and active) then
    raise exception 'FAIL: the payday offer should start switched off';
  end if;
end $$;

select 'SEED DATA IS CORRECT' as result;
