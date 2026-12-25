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
| P1 | Customer may pause any delivery day they are unavailable. Pause is automatic if requested by 8 PM the previous day. No limit on number or length of pauses; the end date moves by the paused delivery days. | Owner | 2026-12-13 | Replaces the suggested 7-day / 2-pause limits. |
| P2 | Servings never expire. The customer always receives the full number purchased (e.g. 24); the end date keeps extending. No grace period, no forfeiture, no outer time limit. | Owner | 2026-12-13 | So there is no automatic "Expired" status from unused servings. |
| P3 | No deliveries on Sundays, holidays or public holidays. Closure days are not delivery days, so the end date moves automatically. Owner marks holidays in the system. | Owner | 2026-12-13 | Matches suggested default. |
| P4 | Customer not available and did not pause in time: the delivery counts as delivered and the serving is consumed. Failure caused by Fruit Lab (late, wrong drink, spoiled): serving not consumed; redelivered on another day. Every failure needs a reason code. | Owner | 2026-12-13 | No "two attempts" rule stated; one attempt is enough to consume when the customer is unavailable. |
| P5 | No refunds. The customer receives all purchased servings instead. | Owner | 2026-12-13 | Confirm consumer-law and Razorpay requirements with a professional before go-live. Refund Pending / Refunded statuses kept for exceptions the owner may approve. |
| P6 | Suggested default accepted: customer picks a start date; first delivery is the next delivery day after payment confirmation if ordered before 8 PM, otherwise the day after. | Owner | 2026-12-13 | |
| P7 | Customer chooses drinks weekly: by Sunday they confirm what they want for the next 6 delivery days (Monday to Saturday). Subscription types: Detox, Protein shakes, Smoothies / fruit blends, Oatmeal / chia pudding. | Owner | 2026-12-13 | Cutoff details in the next row. Open: whether one subscription can mix items from several types. |
| P7 (cutoff) | The weekly choice closes at 8 PM on Sunday; after that the week's items cannot be chosen or changed. If no choice is made, last week's items are repeated; in the customer's first week Fruit Lab chooses. | Owner | 2026-12-20 | Store the day and time as a setting, not in code. Open: what a customer whose subscription starts mid-week picks, and by when. |
| P7 (items) | A subscription covers menu items up to a price ceiling. The customer may pick any covered item, including cheaper ones; each uses one serving and no money is returned. Today the ₹3,816 Drink Subscription covers items priced ₹169 or less, at both the standard and the ₹3,625 new-member price; items above ₹169 are not covered. | Owner | 2026-12-20 | Ceilings, prices and item lists are settings. Open: price of a higher tier (₹189 items); Detox item list. |
| P7 (mixing) | One subscription does not mix types: the customer picks only from the items ticked for that subscription's group. Someone who wants two types buys two subscriptions. | Owner | 2026-12-25 | Closes the open point in P7. |
| P7 (mid-week start) | If a subscription starts mid-week, Fruit Lab chooses until the next Monday. | Owner | 2026-12-25 | Closes the open point in P7 (cutoff). |
| P7 (details) | Repeating is day by day: Monday repeats the last Monday that was chosen. Where there is nothing to repeat, or that drink is no longer covered, Fruit Lab chooses, also after the week has closed, until the drink is prepared. For now the owner enters every choice; customers choose for themselves once they have their own page. | Owner | 2026-12-25 | Approved with the session 1.11b plan. |
| P7 (swap) | Once a delivery is on a list, only the owner can change its drink, with a reason, until it is prepared. Outlet staff see the note but cannot change the drink. A swap counts for that day only and is not repeated the next week. | Owner | 2026-12-25 | Approved with the session 1.11b plan. |
| P7 (days without a delivery) | No drink can be chosen for a closed or paused day, also not from a page that was opened before. A drink chosen before the day was closed or paused is kept and counts again when the day is reopened. | Owner | 2026-12-25 | Approved after session 1.11b. |
| P8 | No offers on renewals. | Owner | 2026-12-13 | Open: can the new-member and payday offers combine on a first purchase? (Suggested: one offer per purchase, the better one.) |
| P8 (combining) | Combining the new-member and payday offers on a first purchase must be possible, switched on or off by a setting. The new-member discount is also a setting for each subscription. | Owner | 2026-12-20 | Open: whether combining starts switched on or off. |
| P8 (definitions) | A new member has never had a paid subscription of any type; an unpaid attempt does not count. A renewal is buying the same subscription type again, even after a gap, and gets no offers. A first purchase of another type gets no new-member price but may get a payday offer. | Owner | 2026-12-20 | Approved with the session 1.4 plan. |
| P3 (late closing) | If a day is closed after its delivery list was made, deliveries that have not left the outlet are skipped and no serving is used. | Owner | 2026-12-20 | Approved with the session 1.5 plan. |
| P3 (reopening) | The owner can reopen today or a later day, not a past one. Deliveries skipped because of the closure go back on the list, except for people who have since paused, finished or used their last serving. A day closed for all outlets reopens for all of them. | Owner | 2026-12-20 | Approved with the session 1.9 part 2 plan. |
| P6 (details) | One serving per subscription per delivery day; someone who wants two a day buys two subscriptions. Each delivery day closes at 8 PM the evening before (a setting per outlet), and its list is made after that. So Monday closes on Sunday at 8 PM. | Owner | 2026-12-20 | Approved with the session 1.5 plan; the Monday case was confirmed with the session 1.6 plan. |
| P4 (steps) | Staff may go straight from scheduled to delivered. Customer not available is recorded as delivered with that reason. Failure reasons: late, wrong item, spoiled, other (with an explanation). Skipping needs a note and uses no serving. | Owner | 2026-12-20 | Approved with the session 1.6 plan; the reason list can be extended. |
| P4 (corrections) | Only the owner can undo a delivery marked delivered by mistake, with a reason. The serving is given back and that day's delivery becomes skipped. The last serving completes the subscription; undoing that delivery opens it again. | Owner | 2026-12-20 | Approved with the session 1.6 plan. |
| P4 (after an undo) | An undone delivery stays skipped and cannot be marked delivered again for that day; the customer gets the serving on another day. The screen warns before undoing. | Owner | 2026-12-20 | Approved with the session 1.9 part 2 plan. |
| P1 (details) | A pause can have a return date or run until the customer chooses to restart. Coming back early, staying away longer and cancelling follow the same 8 PM rule. Each subscription is paused separately. No approval is needed. | Owner | 2026-12-20 | Approved with the session 1.7 plan. Replaces the pause approvals in the first plan. |
| P1 (after 8 PM) | After 8 PM a customer can no longer pause the next day. Only the owner can skip that delivery, with a reason, and no serving is used. Outlet staff can no longer skip deliveries. | Owner | 2026-12-20 | Approved with the session 1.7 plan. Changes the session 1.6 rule. |
| P5 (exceptions) | Only the owner can make a refund, with a reason. It is always the full amount, and the remaining servings are cancelled. | Owner | 2026-12-20 | Approved with the session 1.8 plan. Check the legal position before go-live, as in P5. |
| P8 (unpaid orders) | With two unpaid orders at an offer price, the first one paid keeps the offer. The other is stopped before payment and must be ordered again at the price that then applies. | Owner | 2026-12-20 | Approved with the session 1.8 plan. |
| Payments (unpaid orders) | An unpaid order lapses after 30 minutes (a setting per outlet). Money that arrives later still starts the subscription, unless its offer no longer applies; then it is flagged. | Owner | 2026-12-20 | Approved with the session 1.8 plan. |
| Payments (flags) | A payment of the wrong amount, or for an offer that no longer applies, does not start the subscription. It is flagged, and the owner accepts or refunds it. | Owner | 2026-12-20 | Approved with the session 1.8 plan. |
| Payments (at the outlet) | The owner can record cash or UPI taken at the outlet, and the subscription starts at once. This is the only exception to "the payment company confirms the money". Always the full price, never part. UPI needs its 12-digit reference number, used once; cash needs none. An order that ran out of time cannot be paid this way. | Owner | 2026-12-20 | Approved with the session 1.9 part 3 plan. Who else may record it is decided with the staff screen (session 1.10). |
| P5 (outlet payments) | Money taken at the outlet is returned by the owner. The refund stays open until the owner confirms it. A payment recorded by mistake is not deleted but corrected with a refund and a reason. | Owner | 2026-12-20 | Approved with the session 1.9 part 3 plan. |
| Payments (paid twice) | The owner returns the second payment in the payment company's own dashboard, then marks it as sorted out with a note. Accepting or refunding the first payment does not remove this warning. | Owner | 2026-12-20 | Approved with the session 1.9 part 3 plan. |
| Staff (outlet) | Each staff member has their own login (email and password for now), added and switched off by the owner. They see only their outlet's deliveries, for today and tomorrow, with the customer's name, phone and address. Today they can mark prepared, sent out, delivered or a problem; tomorrow only prepared. They cannot skip, undo, pause, close a day, make the list, or see or record payments. | Owner | 2026-12-25 | Approved with the session 1.10 plan. A login code by text message comes with the messaging session. |
| Downloads | Only the owner can download. CSV files (Excel opens them) for customers, subscriptions, deliveries and payments. Mobile numbers and addresses are only in the customers file. No GST columns until P13 is decided. | Owner | 2026-12-25 | Approved with the session 1.11 plan. Real Excel files can come later if needed. |
| P9 | No address changes during a subscription. Deliveries in a mostly fixed time window. | Owner | 2026-12-13 | Delivery area per outlet still to define. |
| P10 | A customer may hold several subscriptions at once, each with its own balance and schedule. | Owner | 2026-12-13 | Matches suggested default. |
| P11 | Suggested default accepted: decide when the first franchise outlet is agreed; until then all payments go to Fruit Lab. | Owner | 2026-12-13 | |
| P12 | Suggested default accepted: enquiry, quote, 50% advance, balance before delivery, owner-set lead time; Phase 3 module. | Owner | 2026-12-13 | |
| P13 | Not decided yet. | Owner | 2026-12-13 | Must be confirmed with the accountant before real payments (Gate 2). |
| P14 | Suggested default accepted: transactional messages by default; marketing only with consent and easy opt-out. | Owner | 2026-12-13 | |
| P14 (message log) | Practice messages for four events: payment received, delivered, customer not available, delivery undone. One message per event. Only the owner sees the list. A problem with a message never stops a payment or a delivery. No message when a delivery is undone that the customer was never told about. | Owner | 2026-12-25 | Not included: reminders, pauses, closed days, failed and skipped deliveries, refunds, offers. |
| Customer page (prototype) | The owner gives a customer an email login; later this becomes a code sent to their phone. The page only shows: plan, servings left, dates, pauses, and what happened to each delivery in plain words. Internal notes, the reason for a failure, staff names and prices are not shown. | Owner | 2026-12-25 | Not included: choosing drinks, pausing, paying, payment history, changing details, taking a login away. |
| P15 | Suggested default accepted: keep subscription and payment records for the period the accountant advises; delete or anonymise inactive customer data on request within those obligations. | Owner | 2026-12-13 | |

**Rule:** when a decision changes after launch, add a new row with the date; never overwrite the old one, and record which subscriptions it applies to.
