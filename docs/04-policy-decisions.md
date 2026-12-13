# Policy Decisions

These are business rules, not technical choices. The software cannot be finished until they are decided, because they change the balance and payment logic. For each one, the **suggested default** is only a proposal for the owner to approve or change. Nothing is decided until it is entered in the decision log at the end.

## Questions and suggested defaults

### P1. Pause rules
**Why it matters:** controls delivery scheduling and the expiry date.
**Options to decide:** maximum pause length per request; maximum pauses per subscription; notice cutoff; whether normal pauses are automatic or need approval.
**Suggested default:** automatic approval if requested before 8 PM the previous day, up to 7 delivery days per pause and 2 pauses per monthly subscription; anything beyond goes to the owner for approval ("exceptional pause").
**Effect on build:** pause approval workflow, expiry recalculation by delivery days (not calendar days).

### P2. Expiry and unused servings
**Why it matters:** decides whether customers can lose unused drinks.
**Options:** unused servings forfeited at the end date; grace period; extension for a fee.
**Suggested default:** expected end date computed from delivery days; a grace period of 6 delivery days after the end date; after that the subscription becomes Expired and unused servings are forfeited unless the owner approves an exception.
**Effect on build:** Expired status job, grace logic, renewal reminders timing.

### P3. Holidays and closed days
**Options:** a holiday pushes the end date out; or holidays are absorbed.
**Suggested default:** the owner marks closure days in the system; closure days are not counted as delivery days, so the end date moves automatically.
**Effect on build:** holiday calendar table, schedule generator.

### P4. Failed deliveries
**Options per cause:** reschedule, consume the serving, or refund.
**Suggested default:** failure caused by Fruit Lab (late, wrong drink, spoiled) is rescheduled with no serving used; customer unreachable or not available after two attempts consumes the serving; every failure needs a reason code.
**Effect on build:** failure reason codes, retry rule, reporting.

### P5. Refunds
**Options:** price paid per serving, standard price per serving, or with a fee.
**Suggested default:** unused servings refunded at the price actually paid per serving (so new-member offers are not over-refunded), minus any payment-gateway cost, within 7 days of purchase for fully unused subscriptions; otherwise at the owner's discretion.
**Effect on build:** refund calculation module, Refund Pending and Refunded statuses, gateway refund call.
**Note:** confirm consumer-law and gateway refund rules with a professional.

### P6. Start date and order cutoff
**Suggested default:** the customer picks a start date; the first delivery is the next delivery day after payment confirmation if ordered before 8 PM; otherwise the day after.
**Effect on build:** schedule generator, checkout date picker, cutoff time setting.

### P7. Drink choice
**Options:** customer picks each day's drink; fixed rotation; owner assigns.
**Suggested default:** the customer picks from the day's menu until 8 PM the previous day; if no pick is made, the previously chosen drink (or a default for the plan) is prepared.
**Effect on build:** choice screen, prep-sheet cutoff, delivery record stores the exact product delivered.

### P8. Offers and stacking
**Questions:** can the new-member offer combine with a payday offer? Do offers apply to renewals? Is an offer's discount shown as a price cut or extra servings?
**Suggested default:** one offer per purchase, the better of the two for the customer; payday offers apply to new and renewal purchases; all offers are date-ranged settings.
**Effect on build:** offer engine, reporting of offer results.

### P9. Delivery windows and addresses
**Questions:** fixed time windows? Can the address change mid-subscription? Delivery radius per outlet?
**Suggested default:** one default window per outlet; address changes allowed up to the same cutoff as drink choice; delivery area defined per outlet.
**Effect on build:** outlet settings, address change history.

### P10. Multiple subscriptions
**Suggested default:** a customer may hold several subscriptions (for example a drink and a fruit bowl) tracked separately; each has its own balance and schedule.

### P11. Franchise money flow (needed before franchise outlets)
**Options:** all payments to Fruit Lab and settled to outlets; or payments direct to each outlet.
**Suggested default:** decide only when the first franchise outlet is agreed; until then all payments go to Fruit Lab. Check with Razorpay whether split settlement is available.
**Effect on build:** none in Phases 1 and 2; large effect in Phase 4.

### P12. Party orders
**Suggested default:** enquiry, written quote, advance payment of 50% to confirm, balance before delivery, minimum lead time set by the owner, handled as a separate module in Phase 3.

### P13. GST and invoicing
**Suggested default:** none; this must be confirmed with the accountant. Questions: tax treatment of prepaid subscriptions, when the invoice is issued, invoice numbering, GSTIN on receipts.
**Effect on build:** receipt and invoice format, report exports.

### P14. Messaging consent and tone
**Suggested default:** transactional messages (payment, delivery, renewal) sent by default; marketing messages only with consent and an easy opt-out.

### P15. Data retention
**Suggested default:** keep subscription and payment records for the period your accountant advises; delete or anonymise inactive customer personal data on request, subject to those obligations.

## Decision log

| ID | Decision | Decided by | Date | Notes |
|---|---|---|---|---|
| P1 | | | | |
| P2 | | | | |
| P3 | | | | |
| P4 | | | | |
| P5 | | | | |
| P6 | | | | |
| P7 | | | | |
| P8 | | | | |
| P9 | | | | |
| P10 | | | | |
| P11 | | | | |
| P12 | | | | |
| P13 | | | | |
| P14 | | | | |
| P15 | | | | |

**Rule:** when a decision changes after launch, add a new row with the date; never overwrite the old one, and record which subscriptions it applies to.
