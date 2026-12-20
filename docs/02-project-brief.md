# Project Brief

A living document. Update it whenever a decision changes. Every AI session should start by reading it.

## 1. The business

Fruit Lab is a healthy food and drink business in Hyderabad selling smoothies, fresh juices, protein shakes, detox drinks, fruit bowls, oat meals, chia puddings and protein snacks. Initial outlets: Puppalaguda and Kompally. The owner's goal is to become "the Starbucks of juices", with a franchise-ready model and, later, a rewards app.

**Core philosophy:** one customer, one digital record, every transaction traceable.

## 2. What we are building

A web platform that replaces paper registers and WhatsApp/sheet tracking for the subscription business:

- Customer website (mobile-first): register, buy a subscription, pay online, see drinks left, see delivery history, request pauses and renewals.
- Owner admin dashboard: customers, subscriptions, payments, daily deliveries, pause approvals, reports and exports.
- Outlet staff screen: today's delivery list; mark Prepared, Dispatched, Delivered.
- Notifications: payment confirmation, delivery confirmation, renewal reminders.

## 3. Subscription facts (reference configuration, not hardcoded)

| Plan | Servings | Schedule |
|---|---:|---|
| Weekly | 6 | 1 week |
| Half Monthly | 12 | 2 weeks |
| Monthly | 24 | 4 weeks |

Delivery days: Monday to Saturday.

| Monthly product | Standard price | New-member offer |
|---|---:|---:|
| Drink Subscription | ₹3,816 | ₹3,625 |
| Fruit Bowl Subscription | ₹3,576 | ₹3,397 |

**Update 2026-12-20 (owner):** both prices in the table above are current. A subscription covers menu items up to a price ceiling: the ₹3,816 Drink Subscription covers items priced ₹169 or less. The ₹3,625 new-member price has the same ₹169 ceiling (confirmed). Items above ₹169 are not covered today; a higher tier (for example ₹189) can be added later. Prices, ceilings and discounts must all be settings. This supersedes the ₹169-a-serving price (₹4,056 monthly) given on 2026-12-13. Placeholder prices for the prototype (owner agreed 2026-12-20, real prices to follow): Drink weekly ₹954, half-monthly ₹1,908; Fruit bowl weekly ₹894, half-monthly ₹1,788. Menu items are listed in `12-menu-reference.md`. Payday offers run between the 26th and 5th of each month (salary period). Party orders are a profitable line that needs its own simple flow (later phase).

Statuses: Pending Payment, Active, Paused, Completed, Expired, Cancelled, Refund Pending, Refunded.

## 4. Scope by phase (short form)

| Phase | Content |
|---|---|
| 0 | Decisions, accounts, registrations, data collection |
| 1 | Core engine: customers, subscriptions, pause/resume, deliveries, admin, payment links, migration |
| 2 | Customer website: OTP login, checkout, dashboard, renewals, offer engine |
| 3 | Products, recipes, inventory, outlet reports, party orders |
| 4 | WhatsApp automation, analytics, franchise roles, points and wallet |
| Later | Native apps, in-store billing (move off Petpooja), aggregator integration |

Details are in `03-phases-and-build-plan.md`.

## 5. Technology stack

| Layer | Choice |
|---|---|
| Language | TypeScript |
| Website | Next.js (App Router), Tailwind CSS, shadcn/ui |
| Database and login | Supabase (PostgreSQL, Auth with mobile OTP) |
| Hosting | Vercel at launch; the app must stay portable to Railway or Render |
| Payments | Razorpay |
| Messaging | WhatsApp Business Platform; an Indian SMS provider with DLT registration |
| Testing | Vitest, Playwright |
| Validation | Zod |
| Source control | Private GitHub repository owned by Fruit Lab |

## 6. Brand

| Colour | Hex | Use |
|---|---|---|
| Soft Strawberry | #FDA2AC | Main backgrounds |
| Vibrant Crimson Red | #CB0E31 | Typography and branding |
| Lime Green | #BAD62C | Accents |

Premium, friendly, minimal navigation, mobile-first. The original Fruit Lab logo must not be altered. The site should feel like a beverage brand, not an accounting tool.

## 7. Existing systems

- **Petpooja** is used for billing only. It is not integrated with Swiggy or Zomato. The plan is to move off it gradually; in the first phases subscription revenue is reconciled with Petpooja through a daily export.
- Aggregator orders live outside this system for now; inventory figures will be incomplete until they are captured (see Phase 3).

## 8. Assumptions (replace with real numbers)

- Active subscribers at launch: 150 (placeholder)
- Average subscription paid: ₹3,500 a month
- One outlet at launch, multi-outlet design from day one
- Build by the owner with an AI coding tool, part-time, 4 to 5 months for Phases 1 and 2

## 9. Roles

| Role | When | Access |
|---|---|---|
| Owner | Phase 1 | Everything |
| Outlet staff (limited) | Phase 1 | Own outlet's delivery list and confirmation only |
| Customer | Phase 2 | Own records only |
| Outlet manager, franchise owner, delivery staff | Phase 4 | Defined per role, outlet-scoped |

## 10. Open items

See `04-policy-decisions.md` for undecided business rules. Other open items: real subscriber and outlet counts, weekly and half-monthly prices, franchise money flow, WhatsApp provider choice, GST invoicing format.
