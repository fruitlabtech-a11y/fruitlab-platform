---
name: fruitlab-balance-ledger
description: Rules and checklist for Fruit Lab subscription balances, the ledger, delivery confirmation, pause and resume, expiry and status changes. Use this skill whenever code touches subscriptions, remaining servings, deliveries, delivery status, pauses, renewals, expiry, refunds or any "drinks left" calculation, even if the user does not mention the ledger.
---

# Fruit Lab balance and ledger

Read `docs/05-data-model.md` (ledger and status sections) and `docs/04-policy-decisions.md` before changing anything. If a policy is undecided in the decision log, ask the owner; do not invent a rule.

## Core rules

1. **Remaining = sum of ledger quantities** for the subscription (purchase +N, delivery_consumed −1, reversal +1, adjustment ±N, forfeit −N, refund −N). Compute it in ONE module and call that module everywhere. Never recompute in a screen, report or query elsewhere.
2. **Only a confirmed delivery consumes a serving.** Scheduled, prepared, dispatched, skipped, failed and rescheduled deliveries write no consuming entry.
3. **Ledger rows are append-only.** Never update or delete them. Correct a mistake with a reversing entry that records a reason and actor.
4. **Idempotency.** A delivery can have at most one `delivery_consumed` entry (database unique rule). Confirming the same delivery twice, or two taps at once, must produce one entry and no error the user sees as a failure.
5. **The balance never goes below zero.** Reject consumption at zero balance.
6. **Only the delivery-confirmation function writes `delivery_consumed`.** Other code calls that function.
7. **Imported records** (`source = 'imported'`) never create deliveries, ledger consumption or payment requests.

## Status paths

Subscription: pending_payment → active; active ↔ paused; active → completed | expired | cancelled; active | cancelled → refund_pending → refunded. Reject every other jump with a clear error and a test.
Delivery: scheduled → prepared → dispatched → delivered; failed, skipped and rescheduled branch off. Record every change in `delivery_status_history`.

## Pause and resume

- Pausing stops new scheduled deliveries; it writes no ledger rows and keeps the original subscription record and all completed deliveries.
- Resuming restores scheduling with the same remaining balance.
- Count **delivery days**, not calendar days, when recalculating the expected end date (Monday to Saturday, excluding closure days).
- Pauses are dates in `subscription_pauses`, changed only through `src/lib/subscriptions/pauses.ts`. The subscription's status stays `active`. No approval is needed; the cutoff is 8 PM the evening before (P1).

## Workflow when making a change

1. State the rule you are touching and the scenario numbers from `docs/06-testing-and-acceptance.md` it affects.
2. Write failing tests first. Required cases: 24 − 10 = 14; failed and skipped leave balance unchanged; duplicate confirmation consumes once; concurrent confirmation consumes once; reversal restores exactly one; zero balance rejects consumption; pause keeps balance; resume keeps balance.
3. Implement the smallest change.
4. Show the SQL for any migration; do not run it on live data.
5. Report what changed, what was tested, and what needs human review.

## Never do

- Store a running "remaining" number that can drift from the ledger without a check that recomputes and compares them.
- Use floating-point numbers or decimals for money; use integer paise.
- Let the browser send quantities, prices or balances that the server trusts.
- Edit history to make a report match.
