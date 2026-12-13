---
name: fruitlab-migration
description: Process for importing Fruit Lab's existing paper registers, WhatsApp records and spreadsheets (active and past subscriptions, customers, payments, deliveries) into the new system and reconciling the result. Use this skill whenever the user mentions importing, migrating, cleaning or loading existing customer or subscription data, opening balances, registers, sheets or historical records, even if they do not say "migration".
---

# Fruit Lab data migration

Read `docs/01-development-charter.md` (section 5) and `docs/05-data-model.md`. Work only on a staging copy until reconciliation passes. Never run an import on live data first.

## Two categories

**A. Active subscriptions:** customer details, start date, plan, amount paid, total deliveries, completed deliveries, remaining deliveries, pause history, next delivery date, assigned outlet.
**B. Historical subscriptions:** previous customers, completed subscriptions, past payments, previous deliveries, product history where available.

## Rules

1. **Everything imported is marked `source = 'imported'`** and is read-only history unless it is an active subscription being carried forward.
2. **Imports never trigger actions.** No deliveries scheduled from imported history, no payment requests, no customer messages, no offers.
3. **Active subscriptions enter through the ledger,** not by setting a number. Create a `purchase` entry for the total purchased and `delivery_consumed` entries (or a single clearly labelled opening-balance entry, per owner decision) so remaining equals the register's remaining.
4. **Idempotent import.** Running the script twice must not duplicate customers, subscriptions or ledger rows. Use a stable source key (for example register page and row) with a unique constraint.
5. **Normalise mobile numbers** to one format and merge duplicate customers deliberately, recording each merge.
6. **Keep a correction log** for every fix made to messy data (what, why, who approved).
7. **Preserve originals.** Scans or photos of the registers stay as the audit source.

## Steps

1. **Inventory** the sources: registers, sheets, WhatsApp lists. Count rows per source.
2. **Define the template** (a spreadsheet with fixed columns for each category) and have the owner or staff fill it; do not parse free-form chat text without review.
3. **Validate** each row: mobile format, valid plan, dates in order, completed ≤ purchased, remaining = purchased − completed, outlet exists, amounts in rupees convertible to whole paise.
4. **Report problems** in a list for the owner to fix; do not guess missing values silently.
5. **Import to staging** with the idempotent script.
6. **Reconcile** (below). Investigate every difference.
7. **Dry-run the go-live** with a fresh staging copy.
8. **Import to production** during a quiet period; take a backup immediately before.
9. **Parallel run** with the paper process for one to two weeks and compare daily.

## Reconciliation report

Produce a table of: customer count, active subscription count, total purchased deliveries, completed deliveries, remaining deliveries, outstanding payments, for the source (registers) versus the system. Every mismatch needs a row-level explanation. The platform goes live only after the active balances are verified, as the project spec requires.

## Required tests

Duplicate import adds nothing; imported subscriptions create no scheduled deliveries or messages; bad rows are reported not silently dropped; remaining equals purchased minus completed after import; merged customers keep all history; a customer with two subscriptions stays separate.
