---
name: fruitlab-payments
description: Rules and checklist for Fruit Lab online payments with Razorpay, including order creation, payment links, webhook verification, idempotent subscription activation, refunds and payment records. Use this skill whenever code touches checkout, prices, offers, discounts, payment status, webhooks, refunds or subscription activation, even if the user only says "payment" or "pay".
---

# Fruit Lab payments

Read `docs/01-development-charter.md` (money rules) and `docs/05-data-model.md` (payments, payment_events, refunds). Gateway details change, so check Razorpay's current documentation before implementing and note anything you verified.

## Core rules

1. **The server decides the price.** The browser sends plan, outlet and offer code; the server looks up the price, applies the offer by date, and creates the order. Never trust an amount from the browser.
2. **Money is integer paise.** Record the price actually paid, the discount and the offer on the subscription at purchase.
3. **Activate only on verified confirmation.** A subscription leaves `pending_payment` only after the server verifies the gateway confirmation (signature check plus matching order and amount). Returning to the website after paying is never proof.
4. **Verify webhook signatures first,** before parsing or acting. Use the webhook secret from settings and the raw request body. Reject and alert on a bad signature.
5. **Idempotency.** Store every event's gateway event ID in `payment_events` with a unique constraint. A repeated event is logged and ignored. Activation itself must also be safe to repeat (activating an already active subscription changes nothing and adds no second ledger purchase).
6. **Match amounts.** Reject and flag a payment whose amount or order does not match what the server created.
7. **Handle out-of-order and early events.** A webhook may arrive before the customer's browser returns, or twice, or late. Activation must work from the webhook alone.
8. **Pending subscriptions time out.** Define the timeout (suggest 30 minutes), mark abandoned orders, and allow a fresh attempt.
9. **Keep gateway code in one `payments` module** (`createOrder`, `verifyPayment`, `handleWebhook`, `refund`). The rest of the app calls this module, so the gateway can be swapped.
10. **Never store card details.** Store gateway IDs and statuses only.
11. **Never log secrets, full payment payloads with personal data, or signatures.**

## Activation flow

1. Customer chooses plan. Server calculates price, creates a `pending_payment` subscription and a gateway order, records a `payments` row (`initiated`).
2. Customer pays at the gateway.
3. Gateway sends a webhook. Server verifies signature, checks event ID is new, loads the matching order, checks amount.
4. In one database transaction: mark payment `successful`, set subscription `active`, write the `purchase` ledger entry, set start and expected end dates, record the event as processed.
5. Send the confirmation message through the `messaging` module (failure to send must not undo activation).

## Refunds

Follow the policy in `docs/04-policy-decisions.md` (P5). A refund updates the payment status, writes a `refund` ledger entry, moves the subscription to `refund_pending` then `refunded`, and records the gateway refund ID. Refunds are triggered only by an authorised role and are audit-logged.

## Required tests

Valid signed webhook activates once; same webhook twice activates once; invalid signature changes nothing and raises an alert; webhook before browser return works; pending payment stays pending and times out; failed payment does not activate; amount mismatch is rejected; unknown order is logged and ignored; browser-sent amount is ignored; refund updates all three places consistently.

## Before go-live

Use real small payments (UPI and card, including an abandoned one). Register the webhook on the owner's own domain, not a hosting platform address. Keep live keys only in production settings. Get a second AI and then an independent reviewer to read this module.
