---
name: fruitlab-messaging
description: Rules for Fruit Lab customer messaging and OTP login: WhatsApp Business templates, Indian SMS with DLT, the Supabase Send SMS hook, notification events, opt-outs, retries and cost control. Use this skill whenever code or content touches OTP, SMS, WhatsApp, email, notifications, reminders, delivery messages, templates or message costs, even if the user only says "send a message" or "notify the customer".
---

# Fruit Lab messaging

Read `docs/01-development-charter.md` (rules 14 and 44) and `docs/04-policy-decisions.md` (P14). Provider prices, template rules and limits change; check current provider documentation before implementing and say what you verified.

## Core rules

1. **One `messaging` module** (`sendOtp`, `sendTemplate`, `recordResult`). The rest of the app never calls a provider directly, so providers can be swapped.
2. **Messages are side effects, never part of money logic.** A failed message must not roll back a payment activation or a delivery confirmation. Queue it, retry it, record the result.
3. **Delivery confirmation and balance update come from the same event.** The "delivered" message is sent after the ledger entry is written, so the message and the balance cannot disagree.
4. **Idempotent sends.** Use a unique key (event type + entity ID) so a retry or a duplicate event does not send twice.
5. **Rate-limit OTP** per mobile number and per device or IP; expire codes quickly; never reuse them; never log OTPs or full numbers.
6. **Consent and opt-out.** Transactional messages (payment, delivery, renewal) are sent by default; marketing only with recorded consent and an easy opt-out. Store consent type, version and time.
7. **Use utility templates for transactional messages.** Marketing-category messages cost much more per message and need consent. Do not disguise promotions as utility messages. Check Meta's current category rules.
8. **Templates live in the repository** (name, language, category, text, variables, approval status) so they are not lost if a provider changes.
9. **Keep content short and clear,** in the customer's language where possible, with the Fruit Lab brand voice (friendly, premium, simple).

## Events (configurable, not hardcoded)

| Event | Message | Category |
|---|---|---|
| Registration | Welcome | utility or service |
| Payment success | Payment confirmation | utility |
| Subscription active | Subscription details | utility |
| Delivery completed | Delivery confirmation with drinks left | utility |
| Pause approved or resumed | Confirmation | utility |
| Nearing expiry | Renewal reminder | utility (check category) |
| Subscription completed | Renewal invitation | check category; may count as marketing |
| Payday offer | Offer announcement | marketing, consent required |

Skip low-value messages (for example "delivery scheduled" every day) unless customers ask for them; they add cost without much benefit.

## SMS and OTP in India

- Commercial SMS needs DLT registration (entity, sender ID, templates) with a lead time of days to weeks. Start early.
- Login with Supabase Auth phone OTP needs an SMS provider. Providers not supported directly can be connected through the Send SMS hook, which replaces Supabase's built-in sending and must verify the hook signature and respond within the time limit. Check the current Supabase documentation.
- Test delivery on Jio, Airtel and Vi numbers, and a number with DND.
- Prefer WhatsApp utility messages for non-OTP notifications when cheaper than SMS, with SMS as fallback.

## Cost control

Track messages per type per day. Alert when volume jumps unexpectedly (a loop or an abuse pattern can drain the wallet). Set spending limits. Review monthly against `docs/08-cost-plan.md`.

## Required tests

OTP rate limit blocks repeated requests; expired or reused OTP is rejected; payment activation succeeds when the message provider is down; duplicate event sends one message; opt-out stops marketing; delivered message is sent only after the ledger entry exists; template variables are all filled; no OTP or full number appears in logs.
