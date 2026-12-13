# Testing and Acceptance

Tests protect the money logic. Write the test first for balance, pause, payment and permission rules, then the code. A test that passes only because it was written to match wrong code is worthless, so have the AI explain each test in plain language and check it against the spec.

## 1. Acceptance scenarios (from the project spec)

| # | Scenario | Expected result |
|---|---|---|
| 1 | New customer registers | One unique customer created |
| 2 | Same mobile number registers again | Rejected or merged to the existing customer |
| 3 | Successful online payment | Subscription becomes Active |
| 4 | Failed online payment | Subscription is not activated |
| 5 | Customer returns to the site without paying | Subscription stays Pending Payment |
| 6 | 24-serving subscription created | Balance starts at 24 |
| 7 | Successful delivery | Balance reduces by one |
| 8 | Failed delivery | Balance unchanged |
| 9 | Skipped delivery | Balance unchanged |
| 10 | Same "Delivered" action sent twice | Balance reduces once |
| 11 | Subscription paused | Scheduling stops, no servings deducted |
| 12 | Subscription resumed | Remaining balance preserved; expiry recalculated by delivery days |
| 13 | Customer holds two subscriptions | Tracked separately |
| 14 | Subscription reaches its end date | Status updates per policy P2 |
| 15 | Delivery completed | Correct product recorded for that date |
| 16 | Historical import | No duplicate records and no accidental deliveries or payment requests |
| 17 | Export of records | Totals match the screen |
| 18 | Outlet staff opens another outlet's data | Access denied |
| 19 | Customer opens another customer's data | Access denied |

(Phase 3 adds: recipe-based consumption deducts the correct stock using the recipe version for the delivery date.)

## 2. Money and balance tests (must exist before Phase 1 go-live)

- Balance formula: 24 purchased, 10 delivered gives 14 remaining.
- A reversal restores exactly one serving and records the reason and actor.
- The ledger never goes negative; an attempt to consume with zero balance is rejected.
- Two simultaneous "Delivered" requests for the same delivery produce one ledger entry.
- Price lookup ignores any amount sent by the browser.
- Offer applies only inside its date range; payday window 26th to 5th works across month and year boundaries.
- Price paid on an old subscription does not change when the plan price changes.
- Refund amount follows policy P5.

## 3. Payment tests

| Case | Expected |
|---|---|
| Valid signed webhook, payment captured | Activate once |
| Same webhook delivered twice | Second one logged and ignored |
| Webhook with invalid signature | Rejected, nothing changes, alert raised |
| Webhook arrives before the browser returns | Activation works without the browser step |
| Payment stays pending | Subscription remains Pending Payment; timeout rule applies |
| Payment fails after retry | Failure recorded; customer can try again |
| Amount mismatch between order and payment | Rejected and flagged |
| Refund issued | Payment and subscription statuses update; ledger entry written |
| Webhook for an unknown order | Logged, ignored, alerted |

## 4. Security tests

- Each role can read and write only what it should (use a test for every table).
- The service key does not appear in any browser bundle.
- No secrets in the repository history (run a secret scanner).
- OTP rate limits block repeated requests; wrong codes are limited.
- Inputs that are too long, malformed or malicious are rejected by validation.
- Recipe data cannot be fetched by any customer or public route (Phase 3).

## 5. Real-world checks before launch

- Small real UPI and card payments, including one the customer abandons halfway.
- OTP delivery on Jio, Airtel and Vi numbers, plus a number with DND enabled.
- Slow mobile network and low-end Android phone.
- Outlet staff using the delivery screen on the phone they will actually use.
- Receipt and invoice checked by the accountant.
- Backup restored into a fresh database; balances compared.

## 6. Migration reconciliation (see migration skill)

Customer count, active subscription count, total purchased deliveries, completed deliveries, remaining deliveries and outstanding payments must match the registers exactly, or each difference must be explained and recorded.

## 7. Go-live checklist

- [ ] All acceptance scenarios pass on staging
- [ ] Policy decisions P1 to P6 recorded in the decision log
- [ ] Security review findings fixed and retested
- [ ] Webhooks registered on the owner's own domain
- [ ] Live keys set only in production settings
- [ ] Backups running; restore tested
- [ ] Alerts set for failed payments, webhook errors, missing delivery list, message failures
- [ ] Spending limits set on every usage-billed service
- [ ] Accountant has approved the receipt format
- [ ] Terms shown at checkout; accepted version stored
- [ ] Rollback steps written down
- [ ] Release timed away from the morning delivery rush
- [ ] Paper process still running in parallel
- [ ] First customers are friendly and few

## 8. After each release

Check payments, today's delivery list, the staff screen and message sending within the first hour. Compare the first day's totals against the paper process.
