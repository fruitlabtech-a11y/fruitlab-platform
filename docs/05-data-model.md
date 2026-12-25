# Data Model

A starting design for PostgreSQL. It is a guide for the AI tool and the reviewer, not final SQL. Adjust names to your conventions, but keep the principles.

## Principles

- Every table has `id` (system-generated unique), `created_at` and `updated_at`.
- Tables that belong to an outlet carry `outlet_id`.
- Money is stored in **integer paise**. Never use decimals or floats for money.
- History is **append-only**. Corrections are new rows that reverse earlier ones.
- Customers have their **own ID**. The login identity links to the customer in one column (`auth_user_id`), so the login provider can change later.
- Mobile numbers are stored in one normalised format (for example +91XXXXXXXXXX) with a unique constraint.
- Imported records carry `source = 'imported'` and can never trigger deliveries or payment requests.

## Core tables (Phases 1 and 2)

| Table | Key columns | Notes |
|---|---|---|
| `outlets` | name, location, contact, operating_hours, daily_cutoff (8 PM), active | Puppalaguda, Kompally first |
| `customers` | full_name, mobile (unique), whatsapp, email, address fields, outlet_id, auth_user_id (nullable), status, registered_at | One profile per mobile number |
| `staff_users` | auth_user_id, role, outlet_id | Owner, outlet_staff first. The person's name is kept with their login (app_metadata), which only the server can change |
| `subscription_types` | name, description, active | What a customer subscribes to: Drink, Fruit bowl, later others |
| `menu_items` | category, name, ingredients, price_paise (walk-in), active | The menu |
| `subscription_type_items` | subscription_type_id, menu_item_id | Which items belong to a type |
| `plans` | subscription_type_id, name, duration_code (weekly, half_monthly, monthly), servings, max_item_price_paise (nullable), active | Covers the type's items up to the price ceiling |
| `plan_prices` | plan_id, price_paise, valid_from | Append-only; the latest price that has started applies |
| `offers` | name, valid_from, valid_to, month_day_from, month_day_to, new_customers_only, combinable, active | Payday and new-member offers; Indian dates |
| `offer_plans` | offer_id, plan_id, discount_paise or discount_percent | The discount on each plan |
| `drink_choices` | subscription_id, choice_date, menu_item_id, chosen_by, chosen_at | One per subscription per day, only the days somebody chose; a repeated drink is worked out, not stored. Changed only by `choose_drinks` and `set_delivery_drink` (0010, 0011); changes are also in audit_logs. The closing day and time are on `outlets` (P7) |
| `subscriptions` | customer_id, plan_id, outlet_id, status, total_servings, list_price_paise, discount_paise, price_paid_paise, applied_offer_ids, source, activated_at, start_date | Fixed at purchase; only the status can change. The expected end date is worked out each time, not stored. Later: terms_version (checkout), imported source (1.12) |
| `subscription_ledger` | subscription_id, entry_type, quantity, delivery_id (nullable), reason, actor_auth_user_id, created_at | Source of truth for balance; written only by the database functions in 0003 |
| `subscription_pauses` | subscription_id, start_date, resume_date (first day delivered again; empty = until changed), reason, requested_by, cancelled_at, created_at | Changed only by the functions in 0006; every change is also in audit_logs. No approval (P1). The delivery days missed are worked out, not stored, because closed days can change |
| `deliveries` | subscription_id, outlet_id, scheduled_date, menu_item_id (the drink, copied when the list is made; empty = not chosen), status, reason_code, status_reason (internal note), delivered_at | One serving per subscription per day. Changed only by `update_delivery`, `undo_delivery`, `close_day`, `reopen_day` and `set_delivery_drink` (0004, 0005, 0008, 0010) |
| `delivery_status_history` | delivery_id, from_status, to_status, reason_code, note, actor_auth_user_id, created_at | Append-only; visible to the owner and the outlet's staff. The same status twice means that only the drink changed |
| `payments` | subscription_id (unique), customer_id, outlet_id, provider, gateway_order_id, gateway_payment_id, amount_paise, amount_received_paise, method, status, problem, expires_at, paid_at, taken_at_outlet, recorded_by | One order per subscription; changed only by the functions in 0007 and 0009. `taken_at_outlet` means cash or UPI recorded by the owner; gateway_payment_id then holds our own number. The discount is on the subscription |
| `payment_events` | provider, gateway_event_id (unique), event_type, gateway_order_id, gateway_payment_id, amount_paise, payment_id, outcome, created_at | Append-only log of verified messages; prevents double processing. The full message is not stored |
| `refunds` | payment_id (unique), amount_paise, reason, requested_by, status (requested, done), gateway_refund_id | Full refunds by the owner only |
| `holidays` | outlet_id (nullable = all outlets), holiday_date, reason | Closed days; added through close_day() |
| `notifications` | event, customer_id, subscription_id, delivery_id (empty for a payment), facts, created_at | One row per event, written by the database together with the payment or the serving (0012); append-only. Facts only, no name or number; the words are in `src/lib/messaging/templates.ts`. Later, with real sending: channel, status, provider_message_id, sent_at |
| `message_settings` | event, active | Switches each message on or off; no screen yet |
| `consents` | customer_id, type, granted, version, created_at | Marketing and terms |
| `audit_logs` | actor, action, entity, entity_id, before, after, created_at | No sensitive data in payloads |

## Ledger and balance

`subscription_ledger.entry_type` values:

| Type | Quantity | Meaning |
|---|---:|---|
| `purchase` | +N | Servings bought (for example +24) |
| `delivery_consumed` | −1 | A confirmed delivery |
| `delivery_reversal` | +1 | Correction of a wrongly confirmed delivery |
| `adjustment` | ±N | Owner-approved goodwill or fix; reason required |
| `forfeit` | −N | Unused servings forfeited at expiry |
| `refund` | −N | Servings refunded |

**Remaining = sum of ledger quantities for the subscription.**

Constraints that protect the balance:

- A unique rule so a given `delivery_id` can have only one `delivery_consumed` entry (idempotency).
- A check that the sum never goes below zero.
- Ledger rows cannot be updated or deleted (enforced by database rules, not only by the app).
- Only the delivery-confirmation function may insert `delivery_consumed` rows.

Worked example: purchase +24, ten delivery_consumed (−10) gives remaining 14. A pause adds no ledger rows; it only stops new scheduled deliveries.

## Status values

**Subscription:** pending_payment, active, paused, completed, expired, cancelled, refund_pending, refunded.
Allowed paths: pending_payment → active; active ↔ paused; active → completed | expired | cancelled; cancelled | active → refund_pending → refunded; paused → completed; completed → active only after a delivery is undone. Everything else is rejected.
Pauses are dates in `subscription_pauses`, so a paused subscription keeps the status `active`. Nothing sets the status `paused` today; screens should show "Paused" from the dates.

**Delivery:** scheduled, prepared, dispatched, delivered, failed, skipped, rescheduled. Only `delivered` writes a consuming ledger entry.

**Payment:** initiated, failed (can be tried again), successful, flagged (money received, owner must decide), refunded. An unpaid order past `expires_at` has lapsed; this is worked out, not stored.

## Access rules (deny by default)

| Role | Can read | Can write |
|---|---|---|
| Customer | Own customer row, subscriptions, deliveries, payments, notifications | Pause and renewal requests; profile and address changes |
| Outlet staff | Deliveries and subscriptions for own outlet only | Delivery status for own outlet only |
| Owner | Everything | Everything, with audit logging |
| Server (service role) | As needed | Payment activation, ledger writes; never exposed to the browser |

Test each role by trying to read and write what it should not be able to.

## Later tables (Phases 3 and 4)

| Table | Purpose |
|---|---|
| `product_categories`, `recipes`, `recipe_ingredients` | Recipe versions by effective date; restricted access; never exposed publicly |
| `ingredients`, `suppliers`, `inventory`, `stock_movements` | Stock with purchases, consumption, wastage, adjustments; consumption uses the recipe version in force on the delivery date |
| `sales_log` | Walk-in and aggregator sales so stock stays accurate |
| `party_orders`, `party_order_items`, `party_payments` | Enquiry, quote, advance, balance, event date |
| `points_ledger`, `wallet_ledger` | Rewards and prepaid balance, append-only |
| `roles`, `role_permissions` | Franchise and manager access |

## Indexes and performance notes

Index `deliveries(outlet_id, scheduled_date)`, `subscriptions(customer_id)`, `subscriptions(status)`, `payments(gateway_order_id)`, `payment_events(gateway_event_id)` and `subscription_ledger(subscription_id)`. For heavy reports later, consider summary tables or a read-only copy rather than slowing the daily screens.
