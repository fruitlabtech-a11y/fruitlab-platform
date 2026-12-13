# Prototype Plan: Build First, Pay and Apply Later

**Decision:** build a working prototype on free tiers with fake data, and apply for paid plans and permissions only after the prototype is accepted.

## 1. What the prototype is, and is not

| The prototype IS | The prototype is NOT |
|---|---|
| A working system the owner and staff can click through end to end | A system that handles real customers, real money or real messages |
| Built on free tiers, test mode and fake data | Something to show real customer data in |
| Real code with tests, meant to grow into the production system | Throw-away code (the money rules, ledger and access rules are built properly from the start) |

## 2. Cost of the prototype

| Item | Cost |
|---|---|
| AI coding plan (about ₹1,800 a month) for 1.5 to 3 months | about ₹2,700 – 5,400 |
| GitHub private repository (free plan; verify) | ₹0 |
| Supabase free plan, one staging project (verify limits and pausing of inactive projects) | ₹0 |
| Hosting free tier, preview only (free tiers can be non-commercial only) | ₹0 |
| Razorpay, DLT, WhatsApp, domain | ₹0 (not applied for yet) |
| **Total** | **about ₹3,000 – 5,500** |

Duration: roughly 4 to 8 weeks part-time (estimate), depending on how many hours a week you can give.

## 3. Prototype scope

### Included (real behaviour)
- Owner and staff login, with outlet-limited staff access (session 1.2, 1.10)
- Customers, plans, prices and offers as data (1.3)
- Subscriptions with the ledger and balance (1.4)
- Daily delivery list for Monday to Saturday (1.5)
- Delivery workflow where only "Delivered" consumes a serving, with correction by reversing entry (1.6)
- Pause and resume with history (1.7)
- Admin dashboard: customers, subscriptions, payments, today's deliveries, pause approvals (1.9)
- CSV exports (1.11)
- A simple read-only customer page showing status, drinks left and delivery history (a trimmed version of 2.4)
- Demo data (about 20 fake customers across two outlets) and a script that loads it

### Simulated (looks real, nothing real happens)
| Part | How it is simulated | Switch |
|---|---|---|
| Payments (1.8) | A "fake" payment provider behind the same `payments` module. A button marks a payment successful or failed. The same idempotent activation code runs. | `PAYMENTS_MODE=fake` |
| Messages (2.7) | A "log" provider writes each message into the notifications table and the log; nothing is sent. | `MESSAGING_MODE=log` |
| Customer login | Email login in the prototype. Phone OTP is added when SMS or WhatsApp is approved; the `auth` module hides the difference. Supabase may offer test phone numbers; check current docs. | `auth` module |

### Excluded until after acceptance
Real payments, SMS and WhatsApp, real customer data migration, the payday offer calendar with real prices (placeholder prices are fine), PWA, notification templates, backups to owner storage, production environment, custom domain, recipes and inventory, party orders.

## 4. Safety guards (already in the starter)

`src/lib/env.ts` refuses to start if:
- `APP_ENV=production` with `PAYMENTS_MODE` other than `razorpay_live`
- `APP_ENV=production` with `MESSAGING_MODE` other than `live`
- live payments are switched on outside production

So the fake modes cannot reach production by mistake. Do not weaken these checks. Tests for them exist in `src/lib/__tests__/env.test.ts`.

## 5. Data rules during the prototype

1. **Fake data only.** No real names, phone numbers, addresses or payment details, even for a quick demo. Use made-up customers, and numbers that are obviously fake.
2. **Why:** free tiers are for building, may be non-commercial only, and may not include the backups and protections you want for real customers.
3. Real data enters only at Gate 2 below, on a paid production-grade plan.
4. Keep real business documents (GSTIN, FSSAI, bank details) out of the repository and out of chats.
5. Use placeholder prices (the ₹3,816 and ₹3,625 monthly drink prices and the fruit bowl prices) as seed data; the real weekly and half-monthly prices go in later as data, not code.
6. Policy decisions P1 to P6: use the **suggested defaults** for the prototype and record them in the decision log as "prototype assumption". Confirm or change them before Gate 2, because changing them later changes the balance logic.

## 6. Prototype is "ready" when

| # | Demonstration | Pass |
|---|---|---|
| 1 | Owner logs in, creates a customer, creates a monthly subscription; the price comes from the server | [ ] |
| 2 | "Pay" with the fake provider; subscription becomes Active exactly once even if the button is pressed twice | [ ] |
| 3 | A failed fake payment leaves the subscription Pending | [ ] |
| 4 | The next delivery day's list shows the right customers for each outlet; paused ones are missing | [ ] |
| 5 | Staff (limited login) marks Prepared, Dispatched, Delivered; the balance drops by one, and a second tap changes nothing | [ ] |
| 6 | Failed and Skipped deliveries leave the balance unchanged | [ ] |
| 7 | Owner reverses a mistaken delivery with a reason; the balance goes back by one and the history shows it | [ ] |
| 8 | Pause then resume keeps the remaining balance; pause history is stored | [ ] |
| 9 | Staff at outlet A cannot see outlet B's customers; a customer cannot see another customer | [ ] |
| 10 | Customer page shows drinks left and delivery history | [ ] |
| 11 | CSV export totals match the screen | [ ] |
| 12 | A "message" appears in the notifications log for payment and delivery events (nothing is sent) | [ ] |
| 13 | `npm run check` and the database tests pass; CI is green | [ ] |
| 14 | Demo run by the owner and one staff member from a phone, without the developer's help | [ ] |

## 7. Decision gates: when to apply and pay

| Gate | Trigger | Do at this gate | Lead time | Paid? |
|---|---|---|---|---|
| **0. Now** | Starting | GitHub, free Supabase staging, free hosting preview, AI tool trial and monthly plan | same day | AI plan only |
| **1. Prototype accepted** | All items in section 6 pass and the owner signs off | Start the Razorpay application (test keys first, then live KYC); start WhatsApp Business verification; start DLT registration or choose WhatsApp OTP; buy the domain; find the independent security reviewer; confirm policies P1 to P6 and decide P7 to P10 | Razorpay days; WhatsApp days to weeks; DLT about 2 to 4 weeks (one source) | DLT fee about ₹5,900 a year; domain about ₹1,000 a year (estimate); Razorpay ₹199 KYC fee |
| **2. Ready for real data** | Real Razorpay test payments work on staging; accountant has seen the receipt format; policies confirmed | Move to a paid database plan and production project; import real data to staging first and reconcile; switch to paid hosting if needed; security review; set up backups to owner storage | days | Supabase and hosting paid plans; review ₹15,000 – 50,000 (estimate) |
| **3. Go-live** | Reconciliation matches; review findings closed; backups restored; messaging templates approved | Production keys in production settings only; `APP_ENV=production`, `PAYMENTS_MODE=razorpay_live`, `MESSAGING_MODE=live`; webhooks on your own domain; soft launch with 5 to 10 friendly customers; parallel run with paper | days | Running costs begin (see `08-cost-plan.md`) |

### The cost of waiting until Gate 1
Applying after the prototype means the approval waits come **after** the build, so expect a gap of about 3 to 6 weeks between "prototype accepted" and "ready for real payments and messages", unless you start earlier. If a faster launch matters more than deferring spend, start the Razorpay application when the prototype is about two-thirds done (around session 1.7). That costs almost nothing, because only DLT and the domain carry fees. It is your decision; the default plan above follows your instruction to wait.

While waiting for approvals you can still use the system for staff-recorded work: payments received by UPI QR or cash can be entered as offline payments in the admin dashboard.

## 8. Your business documents (you have the GSTIN and FSSAI number)

Keep them in one folder outside the repository. They are typically asked for at Gate 1:

| Document | Likely uses |
|---|---|
| GSTIN | Razorpay KYC, invoices and receipts, DLT and WhatsApp business verification |
| FSSAI licence number | Printed on invoices and records as required; may be asked for in business verification |
| PAN of the business or owner | Razorpay KYC, DLT entity registration |
| Bank account details and a cancelled cheque or statement | Razorpay settlements |
| Address proof and owner identity documents | KYC |
| Business registration proof | KYC (what is needed depends on your business type) |

The exact documents each service asks for can change; follow the checklist each one shows. You do not need to send any of these to me.

## 9. Converting the prototype into production

1. Create the production Supabase project on a paid plan; run migrations in order; run the access tests.
2. Set production settings in the hosting platform only: live keys, `APP_ENV=production`, `PAYMENTS_MODE=razorpay_live`, `MESSAGING_MODE=live`.
3. Replace the fake payment and log messaging providers with the real ones behind the same modules; keep the fake ones for tests.
4. Add phone OTP login through the `auth` module.
5. Import real data into staging, reconcile, then into production (see the migration skill).
6. Register webhooks on your own domain; test with small real payments.
7. Run the release check skill and the go-live checklist in `06-testing-and-acceptance.md`.
8. Delete or reset all demo data; never ship demo customers.

## 10. Risks of the prototype-first approach

| Risk | Reduce it by |
|---|---|
| Prototype shortcuts leak into production | Mode switches enforced by `env.ts`; delete demo data; release check skill |
| Policies decided late force rework of balance logic | Confirm P1 to P6 before Gate 2; keep rules as data where possible |
| Approvals delay launch after the build | Consider starting Razorpay early (section 7) |
| Free-tier limits or non-commercial terms get in the way | Fake data only; move to paid plans at Gate 2 |
| The prototype looks finished so real data goes in early | Gate 2 is a rule: no real data before it |
| Staff and owner never try it | Item 14 in section 6 is mandatory |
