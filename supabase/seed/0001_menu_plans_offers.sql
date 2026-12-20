-- 0001_menu_plans_offers.sql
-- Starting data: the menu, the Drink and Fruit bowl subscriptions, their prices and offers.
-- Sources: docs/12-menu-reference.md and docs/04-policy-decisions.md. Contains no customer data.
-- Run after the migrations, on staging or local only. Safe to run twice: existing rows are left alone.
-- All prices are in paise (₹1 = 100 paise).

begin;

insert into public.menu_items (category, name, ingredients, price_paise) values
  ('Fruit Juices', 'Feel Good', 'Watermelon, Mango, Strawberry', 14900),
  ('Fruit Juices', 'Jungle Juice', 'Mango, Banana, Coconut Water', 14900),
  ('Fruit Juices', 'Happy Juice', 'Apple, Muskmelon, Strawberry', 16900),
  ('Fruit Juices', 'Berry Delight', 'Apple, Strawberry, Cranberry', 16900),
  ('Fruit Juices', 'Berry Treasure', 'Blueberry, Strawberry, Watermelon, Orange', 16900),
  ('Fruit Juices', 'Easy Tropical', 'Pineapple, Apple, Mango, Banana', 16900),
  ('Fruit Juices', 'Apple Flair', 'Pineapple, Apple, Mint', 16900),
  ('Fruit Juices', 'Hawaiian Orange', 'Orange, Mango, Banana', 16900),
  ('Smoothies', 'Tropical Banana', 'Banana, Milk, Honey', 16900),
  ('Smoothies', 'Paradise', 'Mango, Milk, Honey', 16900),
  ('Smoothies', 'Havana', 'Mango, Banana, Milk, Honey', 16900),
  ('Smoothies', 'Summer Set', 'Mango, Strawberry, Milk, Honey', 16900),
  ('Smoothies', 'Date Me', 'Dates, Banana, Cocoa, Milk, Honey', 16900),
  ('Smoothies', 'Coffee Smoothie', 'Dates, Coffee, Banana, Oats, Milk, Honey', 16900),
  ('Smoothies', 'Blubana', 'Blueberry, Banana, Milk, Honey', 18900),
  ('Smoothies', 'Triple Berry', 'Blueberry, Strawberry, Cranberry, Milk, Honey', 18900),
  ('Whey Protein Shakes', 'Cocoa Whey Shake', 'Whey, Cocoa, Banana, Raw Almonds, Milk, Honey', 22900),
  ('Whey Protein Shakes', 'Banana Whey Shake', 'Whey, Banana, Milk, Honey', 22900),
  ('Whey Protein Shakes', 'Blue Berry Whey Shake', 'Whey, Blueberry, Milk, Honey', 22900),
  ('Whey Protein Shakes', 'Almond Banana Whey Shake', 'Whey, Banana, Coconut Water, Raw Almonds', 22900),
  ('Whey Protein Shakes', 'Big Hit Whey Shake', 'Whey, Espresso, Coconut Water, Raw Almonds, Honey', 22900),
  ('Whey Protein Shakes', 'Girl Power Whey Shake', 'Whey, Strawberry, Banana, Milk, Honey', 22900),
  ('Whey Protein Shakes', 'Mango Banana Whey Shake', 'Whey, Banana, Mango, Milk, Honey', 22900),
  ('Dear Self', 'Glowing Skin', 'Carrot, Orange, Ginger, Lime', 15900),
  ('Dear Self', 'Natural Collagen', 'Pineapple, Orange, Lime, Ginger, Turmeric', 15900),
  ('Dear Self', 'Small Waist', 'Celery, Cucumber, Ginger, Lime, Himalayan Salt', 15900),
  ('Dear Self', 'Digestive Boost', 'Pineapple, Papaya, Banana, Coconut Water', 15900),
  ('Dear Self', 'Energy Boost', 'Pineapple, Mango, Coconut Water', 15900),
  ('Dear Self', 'Iron Rich', 'Beetroot, Pineapple, Lime, Ginger', 15900),
  ('Dear Self', 'Eye Wellness', 'Apple, Pineapple, Carrot, Lime', 15900),
  ('Dear Self', 'Blood Oxidant', 'Beetroot, Orange, Lime, Ginger', 15900),
  ('Dear Self', 'Super Green', 'Pineapple, Spinach, Banana', 14900),
  ('Dear Self', 'Boost Sex Drive', 'Watermelon, Beetroot, Lemon', 14900),
  ('Dear Self', 'Ruby Rush', 'Watermelon, Beetroot, Carrot', 14900),
  ('Dear Self', 'Oxygen Juice', 'Watermelon, Strawberry, Lemon, Mint', 14900),
  ('Dear Self', 'Ultimate Hydration', 'Cucumber, Coconut Water, Lemon, Mint', 14900),
  ('Dear Self', 'Easy Cleanser', 'Apple, Cucumber, Spinach, Lemon, Ginger', 15900),
  ('Dear Self', 'Cholesterol Check', 'Beetroot, Carrot, Orange', 15900),
  ('Dear Self', 'Metabolism Boost', 'Pineapple, Strawberry, Orange, Lime', 15900),
  ('Dear Self', 'Debloat Mechanism', 'Orange, Mango, Ginger, Turmeric, Lime', 15900),
  ('Dear Self', 'Super Detox', 'Carrot, Apple, Ginger', 15900),
  ('Dear Self', 'ABC', 'Apple, Beetroot, Carrot', 15900),
  ('Dear Self', 'Heartbeat Detox', 'Beetroot, Apple, Ginger, Lemon', 15900),
  ('Dear Self', 'Brain Boosting', 'Avocado, Walnuts, Cashew, Dates, Milk', 19900),
  ('Dear Self', 'Nutty Joy', 'Almonds, Cashew, Anjeer, Walnuts, Pistachio, Dates, Milk', 19900),
  ('Dear Self', 'Blueberry Detox', 'Blueberry, Banana, Spinach, Milk, Chia Seeds, Honey', 19900),
  ('Oat Meals', 'Just Oatmeal Seasonal', 'Apple, Banana, Rolled Oats, Milk', 14900),
  ('Oat Meals', 'Raw Cocoa Oatmeal', 'Apple, Banana, Raw Cocoa, Rolled Oats, Milk', 14900),
  ('Oat Meals', 'Coffee Oatmeal', 'Apple, Banana, Espresso, Rolled Oats, Milk', 14900),
  ('Oat Meals', 'Choco Almond Oatmeal', 'Almonds, Cocoa Powder, Dark Chocolate, Rolled Oats, Milk', 16900),
  ('Chia Puddings', 'Chia Pudding Seasonal', 'Chia Seeds, Milk, Banana, Honey', 14900),
  ('Chia Puddings', 'Coffee Chia Pudding', 'Chia Seeds, Milk, Espresso, Banana', 14900),
  ('Chia Puddings', 'Raw Cocoa Chia Pudding', 'Raw Cocoa, Chia Seeds, Milk, Banana', 14900),
  ('Chia Puddings', 'Choco Almond Chia Pudding', 'Chia Seeds, Milk, Dark Chocolate, Honey', 14900),
  ('Breakfast Smoothies', 'Big Breakfast Blend', 'Banana, Raw Almonds, Toasted Muesli, Milk, Honey', 18900),
  ('Breakfast Smoothies', 'Brazilian Blend', 'Blueberry, Apple, Banana, Toasted Muesli, Milk, Honey', 18900),
  ('Fruit Bowls', 'Weight Gain Fruit Bowl', null, 9900),
  ('Fruit Bowls', 'Weight Loss Fruit Bowl', null, 9900),
  ('Fruit Bowls', 'Fruit Lab Special Bowl', null, 14900),
  ('Sandwiches', 'Veg Sandwich', null, 8900),
  ('Sandwiches', 'Bombay Sandwich', null, 8900),
  ('Sandwiches', 'Corn Spinach Cheese Sandwich', null, 12900),
  ('Energy Bars', 'Power Seeds Brick', null, 4900),
  ('Energy Bars', 'Peanut Bar', null, 6900),
  ('Energy Bars', 'Choco Almond Protein Ball', null, 9900),
  ('Lactose Intolerant', 'Oat Milk', null, 10000),
  ('Lactose Intolerant', 'Almond Milk', null, 10000),
  ('Add-ons', 'Chia Seeds', null, 1000),
  ('Add-ons', 'Sunflower Seeds', null, 1000),
  ('Add-ons', 'Pumpkin Seeds', null, 1000),
  ('Add-ons', 'Flax Seeds', null, 1000)
on conflict (category, name) do nothing;

insert into public.subscription_types (name, description) values
  ('Drink', 'Smoothies, fruit juices and Dear Self drinks'),
  ('Fruit bowl', 'Fresh fruit bowls')
on conflict (name) do nothing;

-- Every drink category is linked. The plan's price ceiling decides which of them it covers,
-- so a higher tier can be added later as a new plan.
insert into public.subscription_type_items (subscription_type_id, menu_item_id)
select t.id, m.id
from public.subscription_types t
join public.menu_items m
  on (t.name = 'Drink' and m.category in ('Smoothies', 'Fruit Juices', 'Breakfast Smoothies', 'Dear Self'))
  or (t.name = 'Fruit bowl' and m.category = 'Fruit Bowls')
on conflict do nothing;

insert into public.plans (subscription_type_id, name, duration_code, servings, max_item_price_paise)
select t.id, v.name, v.duration_code, v.servings, v.ceiling
from (values
  ('Drink',      'Drink Weekly',            'weekly',        6, 16900),
  ('Drink',      'Drink Half Monthly',      'half_monthly', 12, 16900),
  ('Drink',      'Drink Monthly',           'monthly',      24, 16900),
  ('Fruit bowl', 'Fruit Bowl Weekly',       'weekly',        6, null),
  ('Fruit bowl', 'Fruit Bowl Half Monthly', 'half_monthly', 12, null),
  ('Fruit bowl', 'Fruit Bowl Monthly',      'monthly',      24, null)
) as v (type_name, name, duration_code, servings, ceiling)
join public.subscription_types t on t.name = v.type_name
on conflict (name) do nothing;

insert into public.plan_prices (plan_id, price_paise, valid_from)
select p.id, v.price_paise, timestamptz '2026-12-01 00:00:00+05:30'
from (values
  ('Drink Weekly',             95400),  -- placeholder
  ('Drink Half Monthly',      190800),  -- placeholder
  ('Drink Monthly',           381600),
  ('Fruit Bowl Weekly',        89400),  -- placeholder
  ('Fruit Bowl Half Monthly', 178800),  -- placeholder
  ('Fruit Bowl Monthly',      357600)
) as v (plan_name, price_paise)
join public.plans p on p.name = v.plan_name
on conflict (plan_id, valid_from) do nothing;

-- Payday stays switched off, with no discounts, until the owner decides the amount.
insert into public.offers (name, valid_from, month_day_from, month_day_to, new_customers_only, combinable, active) values
  ('New member', date '2026-12-01', null, null, true,  false, true),
  ('Payday',     date '2026-12-01', 26,   5,    false, false, false)
on conflict (name) do nothing;

-- New-member prices: Drink ₹3,625 and Fruit bowl ₹3,397, monthly plans only.
insert into public.offer_plans (offer_id, plan_id, discount_paise)
select o.id, p.id, v.discount_paise
from (values
  ('Drink Monthly',      19100),
  ('Fruit Bowl Monthly', 17900)
) as v (plan_name, discount_paise)
join public.plans p on p.name = v.plan_name
join public.offers o on o.name = 'New member'
on conflict do nothing;

commit;
