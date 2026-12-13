-- 0001_access_rules.sql
-- Tests for the foundation migration: access rules, constraints and append-only audit log.
-- Run on a LOCAL or STAGING database only, after 0001_foundation.sql:
--     psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/0001_access_rules.sql
-- Everything runs inside one transaction that is rolled back at the end, so nothing is kept.
-- Any failed check raises an error and stops the script. On success it prints "ALL ACCESS TESTS PASSED".
--
-- Note: the test creates rows in auth.users with only an id. If your Supabase version requires more
-- columns there, add them below; this is the only part that depends on Supabase internals.

begin;

-- Fixed ids so the checks are readable
-- users: owner, staff A, staff B, customer 1, customer 2
insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2');

insert into public.outlets (id, name, active) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Outlet A', true),
  ('10000000-0000-0000-0000-00000000000b', 'Test Outlet B', true),
  ('10000000-0000-0000-0000-00000000000c', 'Test Outlet Closed', false);

insert into public.staff_users (auth_user_id, role, outlet_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', null),
  ('00000000-0000-0000-0000-0000000000a2', 'outlet_staff', '10000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-0000000000a3', 'outlet_staff', '10000000-0000-0000-0000-00000000000b');

insert into public.customers (id, auth_user_id, full_name, mobile, outlet_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'Customer One', '+919876543210', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c2', 'Customer Two', '+919876543211', '10000000-0000-0000-0000-00000000000b');

insert into public.audit_logs (action, entity) values ('test', 'test');

-- ---------------------------------------------------------------------------
-- Constraint tests (as the database owner)
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    insert into public.customers (full_name, mobile) values ('Bad', '9876543210');
    raise exception 'FAIL: mobile without +91 was accepted';
  exception when check_violation then null;
  end;

  begin
    insert into public.customers (full_name, mobile) values ('Dup', '+919876543210');
    raise exception 'FAIL: duplicate mobile was accepted';
  exception when unique_violation then null;
  end;

  begin
    insert into public.staff_users (auth_user_id, role) values ('00000000-0000-0000-0000-0000000000c1', 'outlet_staff');
    raise exception 'FAIL: outlet staff without an outlet was accepted';
  exception when check_violation then null;
  end;

  begin
    update public.audit_logs set action = 'changed';
    raise exception 'FAIL: audit log update was allowed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  begin
    delete from public.audit_logs;
    raise exception 'FAIL: audit log delete was allowed';
  exception when raise_exception then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Access tests, one role at a time
-- ---------------------------------------------------------------------------

-- anonymous visitors: no access at all
do $$
begin
  execute 'set local role anon';
  begin
    perform 1 from public.customers;
    raise exception 'FAIL: anon could read customers';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.outlets;
    raise exception 'FAIL: anon could read outlets';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.is_owner();
    raise exception 'FAIL: anon could call is_owner()';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
end $$;

-- customer one
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1"}', true);
  execute 'set local role authenticated';

  select count(*) into n from public.customers;
  if n <> 1 then raise exception 'FAIL: customer sees % customers, expected 1', n; end if;

  select count(*) into n from public.staff_users;
  if n <> 0 then raise exception 'FAIL: customer sees % staff rows, expected 0', n; end if;

  select count(*) into n from public.audit_logs;
  if n <> 0 then raise exception 'FAIL: customer sees % audit rows, expected 0', n; end if;

  select count(*) into n from public.outlets;
  if n <> 2 then raise exception 'FAIL: customer sees % outlets, expected 2 active ones', n; end if;

  update public.customers set full_name = 'Customer One Renamed' where id = '20000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: customer could not edit own name'; end if;

  update public.customers set full_name = 'Hacked' where id = '20000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: customer edited someone else'; end if;

  begin
    update public.customers set mobile = '+919999999999' where id = '20000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: customer changed mobile number';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.customers set status = 'blocked' where id = '20000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: customer changed own status';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.customers (full_name, mobile) values ('Self made', '+919000000001');
    raise exception 'FAIL: customer inserted a customer';
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.customers;
    raise exception 'FAIL: customer deleted customers';
  exception when insufficient_privilege then null;
  end;

  execute 'reset role';
end $$;

-- outlet staff A: only outlet A's customers; cannot see other outlets' customers
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2"}', true);
  execute 'set local role authenticated';

  select count(*) into n from public.customers;
  if n <> 1 then raise exception 'FAIL: staff A sees % customers, expected 1', n; end if;

  select count(*) into n from public.customers where outlet_id = '10000000-0000-0000-0000-00000000000b';
  if n <> 0 then raise exception 'FAIL: staff A can see outlet B customers'; end if;

  select count(*) into n from public.staff_users;
  if n <> 1 then raise exception 'FAIL: staff A sees % staff rows, expected only their own', n; end if;

  select count(*) into n from public.audit_logs;
  if n <> 0 then raise exception 'FAIL: staff A can read the audit log'; end if;

  begin
    update public.customers set full_name = 'Staff edit' where id = '20000000-0000-0000-0000-000000000001';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: staff edited a customer from the browser role'; end if;
  end;

  execute 'reset role';
end $$;

-- owner: sees everything
do $$
declare n int;
begin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true);
  execute 'set local role authenticated';

  select count(*) into n from public.customers;
  if n <> 2 then raise exception 'FAIL: owner sees % customers, expected 2', n; end if;

  select count(*) into n from public.staff_users;
  if n <> 3 then raise exception 'FAIL: owner sees % staff rows, expected 3', n; end if;

  select count(*) into n from public.outlets;
  if n <> 3 then raise exception 'FAIL: owner sees % outlets, expected 3 including inactive', n; end if;

  select count(*) into n from public.audit_logs;
  if n <> 1 then raise exception 'FAIL: owner sees % audit rows, expected 1', n; end if;

  execute 'reset role';
end $$;

select 'ALL ACCESS TESTS PASSED' as result;

rollback;
