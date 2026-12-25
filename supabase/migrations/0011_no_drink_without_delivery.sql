-- 0011_no_drink_without_delivery.sql
-- Phase 1, after session 1.11b: a page that was opened earlier can still offer a day that was closed or paused since.
-- Rule (docs/04-policy-decisions.md, P7 days without a delivery): no drink can be chosen for a closed or paused day.
-- A choice made before the day was closed or paused stays, and counts again when the day is reopened.
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- Only change from 0010: the two checks for a closed and a paused day. The rights stay as they are.
create or replace function public.choose_drinks(
  p_subscription_id uuid, p_choices jsonb, p_actor uuid, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
  v record;
  v_drink record;
  v_before jsonb := '{}';
  v_after jsonb := '{}';
  v_changed integer := 0;
begin
  perform public.check_drink_chooser(p_actor);
  -- The daily list locks the same row, so a choice and the list cannot miss each other.
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found';
  end if;
  if s.status <> 'active' then
    raise exception 'Drinks can be chosen only for a running subscription';
  end if;

  for v in select c.key::date as day, c.value::uuid as item from jsonb_each_text(p_choices) c order by 1 loop
    select * into v_drink from public.drink_on(s.id, v.day, p_now);
    if v_drink.menu_item_id = v.item and (v_drink.chosen or v_drink.locked) then
      continue;  -- nothing new, such as a second tap
    end if;
    if extract(isodow from v.day) = 7 then
      raise exception 'There are no deliveries on Sundays';
    end if;
    if v.day < (p_now at time zone 'Asia/Kolkata')::date then
      raise exception 'Too late: % has passed', v.day;
    end if;
    if not public.is_delivery_day(s.outlet_id, v.day) then
      raise exception 'Nothing was saved: % is a closed day. Save again for the other days', to_char(v.day, 'FMDy, FMDD Mon');
    end if;
    if exists (
      select 1 from public.subscription_pauses p
      where p.subscription_id = s.id and p.cancelled_at is null and v.day <@ daterange(p.start_date, p.resume_date)
    ) then
      raise exception 'Nothing was saved: deliveries are paused on %. Save again for the other days', to_char(v.day, 'FMDy, FMDD Mon');
    end if;
    if exists (select 1 from public.deliveries d where d.subscription_id = s.id and d.scheduled_date = v.day) then
      raise exception 'The delivery list for % has been made. Change the drink on the Deliveries page', v.day;
    end if;
    if v_drink.locked then
      raise exception 'Too late: the choice for the week of % has closed', v.day;
    end if;
    if not public.plan_covers(s.plan_id, v.item) then
      raise exception 'This plan does not include that drink';
    end if;

    insert into public.drink_choices (subscription_id, choice_date, menu_item_id, chosen_by, chosen_at)
    values (s.id, v.day, v.item, p_actor, p_now)
    on conflict on constraint one_choice_per_day do update
      set menu_item_id = excluded.menu_item_id, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at;
    v_before := v_before || jsonb_build_object(v.day::text, v_drink.menu_item_id);
    v_after := v_after || jsonb_build_object(v.day::text, v.item);
    v_changed := v_changed + 1;
  end loop;

  if v_changed > 0 then
    insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
    values (p_actor, 'drinks_chosen', 'subscriptions', s.id, v_before, v_after);
  end if;
  return v_changed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Undo (staging or local only):
--   run the create function statement for choose_drinks from 0010 again, as "create or replace"
-- ---------------------------------------------------------------------------
