# Database (Supabase / PostgreSQL)

## Layout

- `migrations/` numbered SQL files, applied in order. Never edit a migration that has run on a shared database; add a new one instead.
- `seed/` starting data (menu, plans, prices, offers). Run after the migrations; safe to run twice. `demo_data.sql` is practice data (two outlets, 20 made-up customers) for local and staging ONLY; it refuses to run unless switched on, and never next to other customers.
- `tests/` SQL tests. `seed_check.sql` checks the starting data on an empty database (used by CI). `0*.sql` files are access-rule tests that run inside a transaction and roll back. `ci_stub_auth.sql` is only for plain-Postgres test databases (CI), never for Supabase.

## Rules for every migration

1. Deny by default: revoke browser-role privileges on new tables, then grant only what is needed, and enable row-level security with explicit policies.
2. Money in integer paise. History tables append-only (no update or delete from any app role).
3. Customers have their own id; the login id is one nullable link.
4. Show the SQL for review. Run on staging first, never on live data first.
5. Every new table needs a test in `tests/` for each role (customer, outlet staff, owner, anonymous).
6. Keep the undo steps in a comment at the bottom of the file.

## Migrations planned by session

| File | Session | Content |
|---|---|---|
| 0001_foundation.sql | 1.2 | outlets, staff_users, customers, audit_logs (done, to be reviewed) |
| 0002_plans_prices_offers.sql | 1.3 | subscription types, menu items, plans, append-only prices, offers (applied to staging 2026-12-20) |
| 0003_subscriptions_ledger.sql | 1.4 | subscriptions, append-only ledger with one-consumption-per-delivery rule, status steps (applied to staging 2026-12-20) |
| 0004_delivery_schedule.sql | 1.5 | closed days, start dates, daily delivery lists (applied to staging 2026-12-20) |
| 0005_delivery_workflow.sql | 1.6 | delivery steps, failure reasons, corrections and status history (applied to staging 2026-12-20) |
| 0006_pauses.sql | 1.7 | pause dates, owner-only skipping (applied to staging 2026-12-20) |
| 0007_payments.sql | 1.8 | payments, payment_events (unique event id), refunds (applied to staging 2026-12-20) |
| 0008_reopen_day.sql | 1.9 | reopen_day, and a mark on deliveries skipped by a closure (applied to staging 2026-12-20) |
| 0009_outlet_payments.sql | 1.9 | cash or UPI taken at the outlet, returning it, clearing a double payment (applied to staging 2026-12-22) |
| 0010_drink_choice.sql | 1.11b | weekly drink choice, the drink on each delivery, swapping it (applied to staging 2026-12-25) |
| 0011_no_drink_without_delivery.sql | after 1.11b | no drink can be chosen for a closed or paused day (applied to staging 2026-12-25) |
| 0012_message_log.sql | 2.7 (prototype part) | which messages a customer would get for a payment or delivery; nothing is sent (applied to staging 2026-12-25) |

## Running the tests locally

With a local Supabase (`npx supabase start`), or a staging project, run:

    psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/0001_access_rules.sql

Use staging or local only.
