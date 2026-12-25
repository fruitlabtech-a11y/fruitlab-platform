# AGENTS.md: Standing instructions for AI coding tools

You are helping build the Fruit Lab subscription and operations platform. The owner is not a professional developer, so explain decisions in plain language and keep changes small and reviewable.

## Read first
- `docs/02-project-brief.md` for context and stack
- `docs/01-development-charter.md` for the rules (these are mandatory)
- `docs/04-policy-decisions.md` for business rules; if a rule is undecided, ask instead of guessing
- `docs/05-data-model.md` before changing the database
- Skills in `.claude/skills/` when touching balances, payments, security, migration, messaging or releases

## Stack
TypeScript, Next.js (App Router), Tailwind CSS, PostgreSQL on Supabase, Supabase Auth with mobile OTP, Razorpay for payments, WhatsApp Business Platform and an Indian SMS provider for messages. Tests with Vitest and Playwright. Validation with Zod.

## Non-negotiable rules
1. Subscription balance = purchased servings minus confirmed deliveries, calculated in ONE module. Never recompute it elsewhere.
2. Only a confirmed delivery consumes a serving. Scheduled, prepared, dispatched, skipped or failed deliveries do not.
3. Never edit or delete financial or delivery history. Corrections are new reversing entries with a reason and actor.
4. Every payment and delivery action must be safe to repeat (idempotent). A duplicate event changes nothing.
5. Money is stored as integer paise. The server decides prices, never the browser.
6. A subscription activates only after server-side verification of the gateway confirmation, never because the customer returned to the site. One exception: the owner records cash or UPI taken at the outlet (`docs/04`, Payments at the outlet).
7. Deny by default for database access. Every table needs explicit access rules and tests for each role.
8. No secrets in code. Never expose the database admin (service) key to the browser.
9. Validate all input on the server with Zod, including webhook payloads. Verify webhook signatures first.
10. Keep vendor code behind small modules (`auth`, `payments`, `messaging`) so a provider can be swapped.
11. Every table carries `outlet_id` where relevant, plus `created_at` and `updated_at`.
12. Prices, plans and offers are database settings, never hardcoded.
13. Prototype shortcuts (`PAYMENTS_MODE=fake`, `MESSAGING_MODE=log`) must never run in production; keep the guards in `src/lib/env.ts` and their tests. Use fake data only until the owner says the prototype has passed the real-data gate (`docs/10-prototype-plan.md`).

## How to work
- One small task per session. State a short plan before changing code.
- Write or update tests first for money, balance, pause and permission rules.
- Change as few files as practical. Do not refactor unrelated code.
- Never run migrations or data changes against the live database. Use a staging copy and show the SQL for review.
- Do not add packages without saying why and checking they are well maintained.
- If a requirement is ambiguous or a policy is undecided, stop and ask one clear question.
- After finishing, list: what changed, what was tested, what still needs a human check.

## Commands
- `npm ci` install exact dependencies
- `npm run check` typecheck, tests and production build (run before every commit)
- `npm test` unit tests only; `npm run dev` local app at http://localhost:3000
- Database tests: see `supabase/README.md` (run on staging or local only)

## Where things are
- `src/lib/money.ts` integer-paise money helpers
- `src/lib/ledger/balance.ts` the single balance calculation; `store.ts` reads and changes the ledger in the database
- `src/lib/subscriptions/purchase.ts` creates a subscription waiting for payment
- `src/lib/payments/payments.ts` orders, verified gateway messages and refunds; the only way a subscription starts. `provider.ts` is what a gateway must do; `fake.ts` is the pretend one
- `src/lib/subscriptions/pauses.ts` pauses a subscription for chosen dates, changes or cancels a pause
- `src/lib/schedule/calendar.ts` delivery days, earliest start and expected end date; `schedule.ts` makes the daily lists
- `src/lib/drinks/choices.ts` chooses the drinks for a week and swaps the drink of a delivery; the rules are in migrations 0010 and 0011
- `src/lib/deliveries/workflow.ts` marks deliveries prepared, dispatched, delivered, failed or skipped, and undoes mistakes
- `src/lib/pricing/plans.ts` sets up subscription groups, plans and prices (a new price is a new row)
- `src/lib/pricing/price.ts` the single place that applies offers; `quote.ts` looks up the price on the server
- `src/app/admin/` the owner's screens; every page and action starts with `requireOwner()` from `src/lib/auth/session.ts` (a test checks this)
- `src/app/staff/` the outlet staff screen; every page and action starts with `requireStaff()` (the same test checks this)
- `src/app/my/` the customer's own page, only for looking; it starts with `requireCustomer()` (the same test checks this)
- `src/lib/customers/own.ts` what that page shows, read with the customer's own login so that the database refuses anyone else's records; `src/lib/auth/customer-login.ts` gives a customer a login
- `src/app/form.tsx` the forms: `ActionForm` is always on the page, `MenuForm` opens from a title and closes when its action worked
- `src/lib/auth/owner.ts` finds out who is signed in; `staff.ts` adds staff, switches them off and sets passwords
- `src/lib/deliveries/staff.ts` what staff may do with a delivery
- `src/lib/admin/queries.ts` what those screens show; `src/lib/customers/customers.ts` adds a customer
- `src/lib/messaging/templates.ts` the words of every customer message; the database writes the facts (migration 0012). Nothing is sent yet
- `src/app/admin/downloads/files.ts` the four files the owner can download and their totals; `src/lib/csv.ts` writes the CSV
- `src/lib/rule-error.ts` refusals by our own database rules, whose message may be shown on a screen
- `src/lib/payments/simulate.ts` the pretend Paid and Failed buttons
- `src/lib/env.ts` validated server settings
- `supabase/migrations/` numbered database changes; `supabase/tests/` access-rule tests
- `NOTES.md` where the last session stopped

## Out of scope unless asked
Phases 3 and 4 features, native mobile apps, in-store billing, Petpooja integration.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
