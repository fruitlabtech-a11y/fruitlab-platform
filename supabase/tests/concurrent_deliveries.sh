#!/usr/bin/env bash
# Two people confirm at the same moment: the same delivery must use one serving, and two deliveries
# must not share the last serving. This needs saved data that cannot be deleted afterwards (the ledger
# is append-only), so it runs ONLY on the throwaway CI database, never on staging.
set -euo pipefail
[ "${CI:-}" = "true" ] || { echo "Refusing to run outside CI"; exit 1; }

run() { psql -v ON_ERROR_STOP=1 -qtA "$@"; }

run <<'SQL'
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000cc');
insert into public.staff_users (auth_user_id, role) values ('00000000-0000-0000-0000-0000000000cc', 'owner');
insert into public.outlets (id, name) values ('10000000-0000-0000-0000-0000000000cc', 'Concurrency Outlet');
insert into public.customers (id, full_name, mobile) values
  ('20000000-0000-0000-0000-0000000000cc', 'Concurrency Customer', '+919876500000');
insert into public.subscriptions (id, customer_id, plan_id, outlet_id, total_servings, list_price_paise, price_paid_paise, start_date)
select '70000000-0000-0000-0000-0000000000cc', '20000000-0000-0000-0000-0000000000cc', id,
       '10000000-0000-0000-0000-0000000000cc', 2, 31800, 31800, '2020-01-01'
from public.plans limit 1;
insert into public.deliveries (id, subscription_id, outlet_id, scheduled_date)
select ('80000000-0000-0000-0000-00000000000' || i)::uuid, '70000000-0000-0000-0000-0000000000cc',
       '10000000-0000-0000-0000-0000000000cc', date '2020-01-01' + i
from generate_series(1, 3) as i;
select public.activate_subscription('70000000-0000-0000-0000-0000000000cc');
SQL

# The first confirmation holds its transaction open for 2 seconds; the second arrives in the middle.
deliver() { echo "select public.update_delivery('$1', 'delivered', null, null, '00000000-0000-0000-0000-0000000000cc')"; }
together() {
  local out; out=$(mktemp -d)
  run -c "begin" -c "$(deliver "$1")" -c "select pg_sleep(2)" -c "commit" > "$out/first" &
  local first=$!
  sleep 1
  run -c "$(deliver "$2")" > "$out/second" 2>&1 || true
  wait "$first"
  echo "$(head -n 1 "$out/first") $(head -n 1 "$out/second")"
}

d1=80000000-0000-0000-0000-000000000001
d2=80000000-0000-0000-0000-000000000002
d3=80000000-0000-0000-0000-000000000003

same=$(together "$d1" "$d1")
[ "$same" = "t f" ] || { echo "FAIL: same delivery twice gave: $same"; exit 1; }

last=$(together "$d2" "$d3")
case "$last" in
  "t "*"No servings left"*) ;;
  *) echo "FAIL: last serving gave: $last"; exit 1 ;;
esac

left=$(run -c "select sum(quantity) from public.subscription_ledger where subscription_id = '70000000-0000-0000-0000-0000000000cc'")
[ "$left" = "0" ] || { echo "FAIL: $left servings left, expected 0"; exit 1; }

echo "SIMULTANEOUS CONFIRMATION TESTS PASSED"
