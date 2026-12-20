#!/usr/bin/env bash
# Checks supabase/seed/demo_data.sql. CI only: run on a throw-away database with the migrations and starting
# data and nothing else, because the demo data stays there.
set -euo pipefail

run() { psql -v ON_ERROR_STOP=1 -qtA "$@"; }
demo=supabase/seed/demo_data.sql
expect() { [ "$2" = "$3" ] || { echo "FAIL: $1: got '$2', expected '$3'"; exit 1; }; }

# refuses unless it was switched on
if run -f "$demo" > /dev/null 2>&1; then echo "FAIL: demo data loaded without permission"; exit 1; fi
expect "customers after refusing" "$(run -c 'select count(*) from public.customers')" 0

# twice gives the same as once
for i in 1 2; do run -c "set fruitlab.allow_demo_data = 'yes'" -f "$demo" > /dev/null; done
expect "outlets" "$(run -c 'select count(*) from public.outlets')" 2
expect "customers" "$(run -c 'select count(*) from public.customers')" 20
expect "subscriptions" "$(run -c "select string_agg(status || ' ' || n, ', ' order by status) from (select status, count(*) as n from public.subscriptions group by status) x")" "active 14, pending_payment 4"
expect "payments" "$(run -c "select string_agg(status || ' ' || n, ', ' order by status) from (select status, count(*) as n from public.payments group by status) x")" "failed 2, initiated 2, successful 14"
expect "ledger problems" "$(run -c 'select count(*) from public.subscription_problems()')" 0

# refuses when there is anyone who is not a demo customer
run -c "insert into public.customers (full_name, mobile) values ('Someone else', '+919876500009')"
if run -c "set fruitlab.allow_demo_data = 'yes'" -f "$demo" > /dev/null 2>&1; then
  echo "FAIL: demo data loaded next to other customers"; exit 1
fi

echo "DEMO DATA TESTS PASSED"
