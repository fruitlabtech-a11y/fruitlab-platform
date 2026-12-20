-- 0008_reopen_day.sql
-- Phase 1, session 1.9 part 2: reopening a day that was closed by mistake.
-- Rules (docs/04-policy-decisions.md, P3 reopening):
--   * only the owner can reopen, and only today or a later day
--   * deliveries skipped because of the closure go back on the list; those skipped for another reason do not
--   * a customer who paused, finished or used the last serving in the meantime is not put back
--   * a day closed for all outlets is reopened for all of them; an outlet's own closure stays until it is reopened
--   * repeating it changes nothing
--
-- Review this file before running it. Run on the staging project first, never on live data first.

-- Tells a closure apart from a skip the owner made, whatever the note says.
alter table public.deliveries
  add column skipped_by_closure boolean not null default false,
  add constraint closure_means_skipped check (status = 'skipped' or not skipped_by_closure);

-- Only change from 0005: marks the deliveries it skips.
create or replace function public.close_day(p_outlet_id uuid, p_date date, p_reason text, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_skipped integer;
begin
  if p_date < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Cannot close a past day';
  end if;
  perform 1 from public.outlets o
  where p_outlet_id is null or o.id = p_outlet_id
  order by o.id for no key update;

  insert into public.holidays (outlet_id, holiday_date, reason)
  values (p_outlet_id, p_date, p_reason)
  on conflict on constraint holidays_once_per_outlet do nothing;

  with affected as (
    select id, status from public.deliveries
    where scheduled_date = p_date and status in ('scheduled', 'prepared')
      and (p_outlet_id is null or outlet_id = p_outlet_id)
    for update
  ), changed as (
    update public.deliveries d
    set status = 'skipped', status_reason = 'Closed: ' || p_reason, skipped_by_closure = true
    from affected a where d.id = a.id
    returning d.id, a.status as from_status
  )
  insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
  select id, from_status, 'skipped', 'Closed: ' || p_reason, p_actor from changed;
  get diagnostics v_skipped = row_count;

  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, after_data)
  values (p_actor, 'day_closed', 'outlets', p_outlet_id,
          jsonb_build_object('date', p_date, 'reason', p_reason, 'deliveries_skipped', v_skipped));
  return v_skipped;
end;
$$;

-- Returns how many deliveries went back on the list. Returns 0 if the day was not closed.
create function public.reopen_day(p_outlet_id uuid, p_date date, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_restored integer;
begin
  if not exists (
    select 1 from public.staff_users u
    where u.auth_user_id = p_actor and u.active and u.role = 'owner'
  ) then
    raise exception 'Only the owner can reopen a day' using errcode = 'insufficient_privilege';
  end if;
  if p_date < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Cannot reopen a past day';
  end if;
  -- The same locks in the same order as the daily list: outlets, then subscriptions.
  perform 1 from public.outlets o
  where p_outlet_id is null or o.id = p_outlet_id
  order by o.id for no key update;

  delete from public.holidays h
  where h.holiday_date = p_date and h.outlet_id is not distinct from p_outlet_id
  returning h.reason into v_reason;
  if not found then
    return 0;
  end if;

  perform 1 from public.subscriptions s
  where s.id in (
    select d.subscription_id from public.deliveries d
    where d.scheduled_date = p_date and d.skipped_by_closure
      and (p_outlet_id is null or d.outlet_id = p_outlet_id)
  )
  order by s.id for update;

  with restored as (
    update public.deliveries d
    set status = 'scheduled', status_reason = null, skipped_by_closure = false
    from public.subscriptions s
    where s.id = d.subscription_id
      and d.scheduled_date = p_date and d.skipped_by_closure
      and (p_outlet_id is null or d.outlet_id = p_outlet_id)
      and public.is_delivery_day(d.outlet_id, p_date)
      and s.status = 'active'
      and not exists (
        select 1 from public.subscription_pauses p
        where p.subscription_id = s.id and p.cancelled_at is null
          and p_date <@ daterange(p.start_date, p.resume_date)
      )
      and public.subscription_balance(s.id) > (
        select count(*) from public.deliveries x
        where x.subscription_id = s.id and x.status in ('scheduled', 'prepared', 'dispatched')
      )
    returning d.id
  )
  insert into public.delivery_status_history (delivery_id, from_status, to_status, note, actor_auth_user_id)
  select id, 'skipped', 'scheduled', 'Day reopened', p_actor from restored;
  get diagnostics v_restored = row_count;

  insert into public.audit_logs (actor_auth_user_id, action, entity, entity_id, before_data, after_data)
  values (p_actor, 'day_reopened', 'outlets', p_outlet_id,
          jsonb_build_object('date', p_date, 'reason', v_reason),
          jsonb_build_object('deliveries_restored', v_restored));
  return v_restored;
end;
$$;

revoke all on function public.reopen_day(uuid, date, uuid) from public, anon, authenticated, service_role;
grant execute on function public.reopen_day(uuid, date, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Undo (staging or local only):
--   drop function if exists public.reopen_day(uuid, date, uuid);
--   run the create function statement for close_day from 0005 again, as "create or replace"; then
--   alter table public.deliveries drop constraint if exists closure_means_skipped,
--     drop column if exists skipped_by_closure;
-- ---------------------------------------------------------------------------
