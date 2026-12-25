# Phases and Build Plan

Each phase is split into small **build sessions**. A session is one focused task (a few files changed) that can be finished, tested and committed in one sitting, which suits a limited AI plan. Durations assume part-time work and are estimates.

**Prototype first:** the owner has chosen to build a prototype on free tiers with fake data before applying for paid plans and permissions. Phase 0 tasks 0.4 and 0.5 (Razorpay, DLT, WhatsApp, domain) therefore move to Gate 1 in `10-prototype-plan.md`, and sessions 1.8, 2.1 and 2.7 are built first with fake and log providers.

**Rule for every session:** state a short plan, write the tests for money, balance and permission rules first, make the change, run the tests, commit, then update `02-project-brief.md` if a decision changed.

---

## Phase 0: Preparation (weeks 0 to 2, mostly no code)

| # | Task | Done when |
|---|---|---|
| 0.1 | Fill in `04-policy-decisions.md` (at least pause, expiry, failed delivery, refund) | Owner has signed off each default or chosen another |
| 0.2 | Record the real numbers: active subscribers per outlet, past subscriptions, expected growth | Numbers entered in the brief and cost plan |
| 0.3 | Supply weekly and half-monthly prices and the offer calendar (new-member, payday 26th to 5th) | Price table complete |
| 0.4 | Create accounts under Fruit Lab ownership: GitHub, Supabase, hosting, domain, Razorpay, WhatsApp, SMS provider | Owner is admin on every account; credentials stored safely |
| 0.5 | Start Razorpay KYC, DLT registration (SMS) and WhatsApp Business approval (these have lead times) | Applications submitted |
| 0.6 | Export Petpooja data (menu, prices, tax settings, past sales) | Files saved |
| 0.7 | Photograph or scan the paper registers and gather the sheets | Originals preserved |
| 0.8 | Run the AI tool trial (see `09-ai-prompt-playbook.md`) and choose a tool | One tool chosen, monthly billing |
| 0.9 | Set up the repository with this pack, `.env.example` and a staging project | First commit made |

---

## Phase 1: Core subscription engine (about 2 to 3 months)

> **Starter status:** the starter repository already contains a first draft of session 1.1 (app skeleton, brand colours, health check, checks in CI), session 1.2 (`supabase/migrations/0001_foundation.sql` with access-rule tests) and the pure balance logic for session 1.4 (`src/lib/ledger/balance.ts`). Treat these as starting points to review, not finished work: the database parts have been tested on a local PostgreSQL with a stand-in for Supabase's login, but not yet on a real Supabase project.

Goal: the owner and outlet staff run subscriptions, deliveries and balances in the system, replacing paper registers. Customers do not log in yet; the owner can create subscriptions and send payment links.

| Session | Build | Tests and done-criteria |
|---|---|---|
| 1.1 | Project skeleton: Next.js, TypeScript, Tailwind, Supabase connection, environment settings, brand colours, CI running tests | App deploys to staging; one passing test; no secrets in code |
| 1.2 | Database foundation: outlets, customers (own ID, unique verified mobile), staff users and roles, audit log | Migrations run on staging; duplicate mobile rejected; policies deny by default |
| 1.3 | Plans, prices and offers as data (product × duration × offer, date ranges) | Price lookup by server only; payday offer switches on and off by date in tests |
| 1.4 | Subscriptions and the ledger: create subscription, balance module, status paths | Balance example passes (24 − 10 = 14); illegal status jumps rejected |
| 1.5 | Deliveries: generate the daily schedule for Monday to Saturday, outlet delivery list | List matches active subscriptions; paused ones excluded |
| 1.6 | Delivery workflow: Prepared, Dispatched, Delivered, Failed, Skipped; only Delivered consumes a serving; correction by reversing entry | Duplicate "Delivered" tap changes nothing; failed delivery leaves balance unchanged |
| 1.7 | Pause and resume with pause history and expiry recalculation by delivery days | Pause stops scheduling; resume keeps balance; history stored |
| 1.8 | Payments: Razorpay order creation, payment links, webhook with signature check, idempotent activation, payment records | Failed payment does not activate; same webhook twice activates once (see payments skill) |
| 1.9 | Admin dashboard: customers, subscriptions, payments, today's deliveries, pauses | Owner can complete each task without the database console |
| 1.10 | Limited outlet-staff login and mobile delivery-confirmation screen | Staff see only their outlet; unauthorised access test passes |
| 1.11 | Exports (CSV and Excel) for customers, subscriptions, deliveries, payments | Totals match the screen |
| 1.11b | Weekly drink choice: entered by the owner, repeated when nothing is chosen, shown on the delivery lists (added 2026-12-25) | A chosen drink appears on that day's list; a closed week cannot be changed; a swap is recorded |
| 1.12 | Data migration: import script, imported-data flag, reconciliation report (see migration skill) | All reconciliation counts match the registers |
| 1.13 | Backups: nightly export to owner-owned storage, restore test into a fresh Postgres | Restore works and balances match |
| 1.14 | Security review of payments, access rules and balance logic (second AI, then independent reviewer) | Findings fixed and retested |
| 1.15 | Parallel run with the paper process for one to two weeks | Daily totals match for 10 working days |

**Phase 1 go-live gate:** acceptance tests in `06-testing-and-acceptance.md` pass, reconciliation matches, backups restore, and the security review is closed.

---

## Phase 2: Customer website (about 2 months)

Goal: customers buy, pay, track and renew on their own.

| Session | Build | Tests and done-criteria |
|---|---|---|
| 2.1 | OTP login through the `auth` module and Send SMS hook (provider choice recorded) | OTP arrives on Jio, Airtel and Vi test numbers; rate limits work; duplicate accounts impossible |
| 2.2 | Product and plan pages in brand style | Mobile layout reviewed on real phones |
| 2.3 | Checkout: choose plan, outlet and address, show server-calculated price, pay with Razorpay | Browser never sends an amount; abandoned pending subscriptions time out |
| 2.4a | Read-only customer page: plan, servings left, pauses and deliveries, with an email login the owner makes (prototype part of 2.4, added 2026-12-25) | A customer sees only their own records and nothing internal |
| 2.4 | Customer dashboard: status, drinks left, delivered products, payment history, due and renewal dates | Customer sees only own records (permission tests) |
| 2.5 | Pause and renewal requests, with approval flow for exceptions | Rules follow the policy decisions |
| 2.6 | Offer engine in admin: payday window, new-member offer, stacking rules | Offer results reportable |
| 2.7a | Pretend message log: what customers would get for payments and deliveries; nothing is sent (prototype part of 2.7, added 2026-12-25) | One message per event; the servings left in it are right; a problem with a message stops nothing |
| 2.7 | Notifications through the `messaging` module: payment confirmation, delivered, renewal reminder | Templates approved; opt-out honoured; delivery confirmation and balance update cannot disagree |
| 2.8 | Terms shown at checkout and the accepted version stored | Version recorded per subscription |
| 2.9 | Installable web app (PWA) basics | Installs on Android and iPhone home screens |
| 2.10 | Staging end-to-end test with small real payments; second security review of checkout | All Phase 2 acceptance tests pass |
| 2.11 | Soft launch with 5 to 10 friendly customers, then widen | No payment or balance discrepancy for two weeks |

---

## Phase 3: Operations (outline)

Products and recipe versions (restricted access), ingredient database, stock movements, automatic consumption on confirmed deliveries, **capture of walk-in and aggregator sales** (otherwise stock figures drift), outlet-wise reports, party orders (enquiry, quote, advance, event date, quantities, balance, prep, delivery).

## Phase 4: Automation and growth (outline)

WhatsApp automation at scale, retention analytics, procurement forecasting, franchise and manager roles, points ledger and wallet. Consider UPI AutoPay renewals (verify fees and mandate portability first).

## Later

Native iOS and Android apps on the same database, in-store billing to move off Petpooja, direct aggregator integration, franchise royalty and settlement.

---

## Sizing for a limited AI plan

- Keep each session to one task and one area of the code.
- Start a new session after each commit; point it at `AGENTS.md`.
- Use the cheaper model for routine work and the strongest model only to review payment, balance and permission logic.
- If you hit the usage limit mid-task, commit what works, write one line in a `NOTES.md` file about where you stopped, and continue after the reset.
- Budget two heavy months (payments in 1.8 and migration in 1.12) for a possible temporary upgrade; see `08-cost-plan.md`.
