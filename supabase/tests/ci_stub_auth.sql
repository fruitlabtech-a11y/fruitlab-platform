-- ci_stub_auth.sql
-- Used ONLY by the automated database tests on a plain Postgres (GitHub Actions, or a local test database).
-- It creates minimal stand-ins for the parts of Supabase that the migrations rely on:
-- the roles anon, authenticated, service_role, the auth.users table, auth.uid(), and Supabase's
-- default table privileges. DO NOT run this on a real Supabase project (it already has all of this).

do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);

create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- Supabase grants everything on new public tables and functions to these roles by default;
-- the migrations must remove what is not needed (deny by default).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
