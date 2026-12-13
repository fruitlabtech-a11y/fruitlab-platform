---
name: fruitlab-release-check
description: Pre-release, go-live and rollback checklist for the Fruit Lab platform, including staging tests, migrations, backups, webhooks, host switches and post-release checks. Use this skill whenever the user is about to deploy, release, go live, change hosting or domain settings, run a database migration on live data, or asks "is it ready", even if they do not say "release".
---

# Fruit Lab release check

Read `docs/06-testing-and-acceptance.md` (go-live checklist) and `docs/07-operations-runbook.md`. Work through the list and report each item as done, not done, or not applicable, with evidence. Do not declare a release ready if a blocking item is open.

## Before any release

1. All tests pass in CI and on staging; money, balance, payment and permission tests included.
2. The change was tried on **staging** with test keys and a copy of data, not on live data.
3. Database migrations are reviewed files, reversible where possible, with a written undo; ledger and payment history stay append-only.
4. A fresh backup exists immediately before the release, and a restore has been tested recently.
5. Rollback steps are written down and someone knows how to run them.
6. The release is not timed within two hours before morning deliveries, and not on a day when a payday offer starts unless tested.
7. Environment settings are complete in production (compare with `.env.example`); live keys only in production.
8. Alerts are active: failed payments, webhook errors, missing delivery list, message failures, site down.
9. Spending limits are set on every usage-billed service.

## Extra checks by change type

**Payments or checkout:** small real test payments (success, failure, abandoned); signature verification works; duplicate webhook test; the `fruitlab-payments` skill reviewed.
**Login or messaging:** OTP on Jio, Airtel and Vi numbers; rate limits; template approvals current; the `fruitlab-messaging` skill reviewed.
**Permissions or database policies:** every role tested on every changed table; the `fruitlab-security-review` skill run.
**Balances, deliveries, pauses:** the `fruitlab-balance-ledger` skill reviewed; reconciliation query compares stored balances with ledger sums.
**Data migration:** staging dry run, reconciliation report matches, backup before import (`fruitlab-migration` skill).

## Switching host, domain or provider

1. Deploy to the new place and test with test payments and a test OTP.
2. Webhooks must use the owner's own domain; confirm gateway and messaging dashboards point there.
3. Copy settings exactly from `.env.example` names; check each one.
4. Lower DNS cache time a day beforehand; switch during a quiet hour.
5. Confirm scheduled jobs run from one place only (no doubling, no gap).
6. Keep the old environment running for one to two days and watch payments and messages.
7. Only then shut the old one down.
Do this at least two weeks before launch or after launch once things are stable, never in the last days before launch.

## After the release (first hour, then first day)

- A test purchase works end to end; a test delivery confirmation updates the balance once.
- Today's delivery list exists for each outlet.
- Staff screen works on the staff phones.
- Messages are being sent and received.
- Error tracker and logs show no new serious errors.
- Compare the first day's totals with the paper or previous process.

## If something is wrong

Stop, decide: roll back or fix forward. If money or balances are affected, roll back first, then investigate using `docs/07-operations-runbook.md`. Record what happened and add a test that would have caught it.
