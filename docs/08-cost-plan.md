# Fruit Lab: Digital Subscription Platform
## Cost Plan for the Initial Phases (Development and Maintenance)

**Version:** 1.1 | **Prepared:** December 2026 | **Currency:** INR (₹)
**Changes in 1.1:** build-period hosting line corrected to 4 to 5 months (₹17,000 – 29,000 standard); standard build total corrected to ₹52,000 – 96,000; lean monthly and year-one figures corrected earlier; launch hosting Option A added.
**Scope covered:** Phase 1 (core subscription engine and admin) and Phase 2 (customer website and checkout), one outlet.
**Build approach:** Self-built with an AI coding platform (no agency), on the stack described in the project spec.

> **Status of figures.** Platform, gateway, SMS and WhatsApp prices come from published pricing found in December 2026 and are listed in Section 10. Items marked **(est.)** are my own estimates, not quotes. Prices change, so confirm each one before committing.

---

## 1. Assumptions

| Assumption | Value | Why it matters |
|---|---|---|
| Exchange rate | ₹90 per US dollar | Most platform prices are in dollars |
| Active members at launch | 150 (placeholder) | Drives messaging and payment-fee estimates; replace with the real number |
| Average subscription paid | ₹3,500 per member per month | Based on the ₹3,816 / ₹3,625 monthly drink plans and ₹3,576 / ₹3,397 fruit bowl plans in the spec |
| Outlets | 1 (Puppalaguda or Kompally) | Architecture is multi-outlet from day one |
| AI plan | Claude Pro at ₹1,800 a month ($20) | Starting plan; upgrade only if limits block progress |
| Build duration | 4 to 5 months, part-time | Phase 1 about 2 to 3 months, Phase 2 about 2 months |
| Billing | Monthly, no annual commitments until the platform is chosen | Avoids lock-in before a trial |

**Not included:** your own time, Phases 3 and 4 (recipes, inventory, party orders, WhatsApp automation, analytics, franchise roles), native mobile apps, replacing Petpooja billing, and any tax effects (see Section 9).

---

## 2. Technology stack and what each part costs

| Layer | Technology | Cost model |
|---|---|---|
| Website and admin | Next.js, TypeScript, Tailwind CSS | Free, open source |
| Database and login | Supabase (PostgreSQL, Auth) | $25 a month Pro base plus usage |
| Hosting | Vercel | $20 per user a month on Pro, plus usage |
| Payments | Razorpay | 2% plus 18% GST per successful payment |
| WhatsApp | Meta WhatsApp Business Platform, directly or via a provider | Per delivered message |
| SMS and OTP | Indian provider (for example MSG91 or Fast2SMS), with DLT registration | Per SMS plus yearly DLT fee |
| Code repository | GitHub private repo | Free tier is usually enough |
| Alerts and monitoring | Error tracker and uptime monitor | Free tiers usually enough for one outlet (verify) |
| AI coding tool | Claude Pro (or an equivalent at about $20 a month) | Monthly subscription |

---

## 3. Development cost (one-off, about 4 to 5 months)

### 3.1 By line item

| # | Item | Standard plan | Lean plan | Notes |
|---|---|---|---|---|
| 1 | AI coding plan (Claude Pro, 4 to 5 months) | ₹7,200 – 9,000 | ₹7,200 – 9,000 | ₹1,800 a month. Annual billing is cheaper but commit only after a trial |
| 2 | Hosting and database during the build | ₹17,000 – 29,000 | ₹4,000 – 6,000 | Standard: paid Supabase and Vercel for the full 4 to 5 month build at about ₹4,300 – 5,800 a month. Lean: free tiers for development, paid for one pre-launch month only |
| 3 | DLT registration for SMS | ₹5,900 | ₹5,900 | Yearly fee paid to the DLT portal; allow 2 to 4 weeks for approval |
| 4 | Razorpay KYC fee | ₹199 | ₹199 | One-time |
| 5 | Domain name | ₹1,000 | ₹1,000 | Yearly (est.) |
| 6 | Test messages (SMS and WhatsApp) | ₹500 | ₹500 | (est.) |
| 7 | Independent review of payments, permissions and database security | ₹20,000 – 50,000 | ₹15,000 – 30,000 | (est.) Lean = focused check of the payment webhook, access rules and balance logic only |
| | **Subtotal** | **₹52,000 – 96,000** | **₹34,000 – 53,000** | |

### 3.2 Optional and contingency items (not in the subtotal)

| Item | Cost | Notes |
|---|---|---|
| Upgrade to Claude Max 5x for 1 to 2 heavy months (payment integration, data migration) | up to ₹14,400 extra | Max 5x is ₹9,000 a month, which is ₹7,200 more than Pro |
| Data entry help to digitise paper registers | ₹3,000 – 10,000 | (est.) Depends on how many records and how clean they are |
| Second AI tool as reviewer | ₹0 – 1,800 a month | Free tiers exist; use it to audit payment code |
| Hosting bills above the included usage | ₹0 – 2,000 | Set spending alerts |

### 3.3 Spread across the initial phases

| Phase | Main work | Duration | AI plan cost | Other costs falling in this phase |
|---|---|---|---|---|
| **Phase 1: Core engine** | Customers, subscriptions, pause and resume, delivery tracking and confirmation, admin dashboard, payment links, data migration, tests, backups | 2 – 3 months | ₹3,600 – 5,400 | Security review before the first real payments; Razorpay KYC |
| **Phase 2: Customer website** | Registration with OTP, plans and checkout, customer dashboard, renewals, payday offer engine, installable web app | about 2 months | about ₹3,600 | DLT registration and OTP provider; pre-launch hosting month; domain |

---

## 4. Maintenance and running cost after launch (monthly, 150 members)

| Item | Standard | Lean | Notes |
|---|---|---|---|
| Supabase (database and login) | ₹2,500 – 4,000 | ₹2,300 – 3,000 | Base plan is $25; real bills rise with compute and usage |
| Vercel (hosting) | ₹1,800 | ₹1,800 | One seat on Pro |
| Domain, email sending, monitoring | ₹500 – 1,500 | ₹300 – 800 | (est.) |
| WhatsApp messages | ₹800 – 2,000 | ₹500 – 1,200 | Use utility templates only. A provider may add a platform fee (not verified) |
| SMS (OTP and fallback) | ₹200 – 1,500 | ₹100 – 500 | Longer login sessions reduce OTP volume |
| AI plan (Claude Pro, for fixes and updates) | ₹1,800 | ₹1,530 – 1,800 | Annual billing gives the lower figure |
| **Monthly running cost** | **₹7,600 – 12,600 (about ₹8,000 – 13,000)** | **₹6,500 – 9,100** | Excludes payment fees |

**Correction to an earlier figure:** I previously gave the lean monthly range as ₹5,500 – 7,500. That was too low once Supabase, Vercel and the AI plan are all counted. The corrected lean range is ₹6,500 – 9,100.

### 4.1 Your time on maintenance (est.)

| Task | Frequency | Time |
|---|---|---|
| Check dashboards, errors, failed payments, message delivery | Weekly | 1 – 2 hrs |
| Reconcile payments, balances and deliveries | Weekly | 1 – 2 hrs |
| Apply security and dependency updates, test | Monthly | 2 – 3 hrs |
| Restore-test a backup | Quarterly | 2 hrs |
| Review WhatsApp templates, offers, plan prices | Monthly | 1 hr |

Roughly 5 – 9 hours a month once stable. More in the first two months after launch.

**Optional safety net (est.):** a freelance developer on call, about ₹5,000 – 10,000 a month, or paid by the hour for emergencies. Not included in totals.

---

## 5. Payment gateway fees (scale with sales, not with outlets)

Razorpay charges 2% per successful domestic payment plus 18% GST on that fee, an effective rate of about 2.36%. On one ₹3,816 subscription, the fee is about ₹90.

| Active members (avg ₹3,500) | Monthly collections | Gateway fee at 2.36% |
|---|---|---|
| 50 | ₹1.75 lakh | about ₹4,100 |
| 150 | ₹5.25 lakh | about ₹12,400 |
| 500 | ₹17.5 lakh | about ₹41,300 |

- New accounts may get a 0% platform fee for 90 days or ₹5 lakh of volume, whichever comes first. At 150 members you would likely use up the ₹5 lakh in about the first month, so the saving is about ₹12,000 in total.
- Razorpay offers custom pricing above ₹5 lakh a month. Ask for it.
- **To confirm in writing:** whether UPI AutoPay or subscription billing carries an extra fee (sources disagree).
- Payments taken at the counter and recorded as offline payments avoid the fee, but need discipline to keep records accurate.

---

## 6. Year-one summary (one outlet, Phases 1 and 2)

Assumes a 4-month build followed by 8 live months.

| Item | Standard | Lean |
|---|---|---|
| Development (Section 3) | ₹52,000 – 96,000 | ₹34,000 – 53,000 |
| Running cost, 8 live months (Section 4) | ₹61,000 – 1,01,000 | ₹52,000 – 73,000 |
| **Total excluding payment fees** | **about ₹1.1 – 2.0 lakh** | **about ₹0.85 – 1.25 lakh** |
| Payment fees (150 members) | about ₹12,400 a month | about ₹9,000 – 10,500 a month if some payments move to the counter |

The lean year-one total was previously stated as ₹0.75 – 1.1 lakh. It is corrected to ₹0.85 – 1.25 lakh because of the monthly correction above.

---

## 7. How costs change as members and outlets grow

| Active members | Messaging / month | Platform costs / month | Gateway fees / month |
|---|---|---|---|
| 50 | ₹300 – 700 | ₹6,000 – 8,000 | about ₹4,100 |
| 150 | ₹800 – 2,000 | ₹8,000 – 13,000 | about ₹12,400 |
| 500 | ₹2,500 – 6,000 | ₹12,000 – 22,000 | about ₹41,300 |
| 1,500 | ₹8,000 – 18,000 | ₹25,000 – 50,000 | about ₹1.24 lakh |

- The software is built once for all outlets. Adding an outlet costs mainly onboarding (staff accounts, menu setup, training), roughly ₹10,000 – 30,000 each (est.).
- Paid point-in-time database recovery (about $100 a month, around ₹9,000) is worth adding once real money is flowing at higher volumes.
- Franchise royalty and settlement features, if needed later, are a separate build.
- Revisit the setup at about 5 outlets or 1,000 members.

---

## 8. Ways to keep costs down (without risking the money logic)

1. Build and test on free tiers; pay for Supabase and Vercel from go-live.
2. Keep one Supabase project; test locally.
3. Send only utility WhatsApp templates (about ₹0.12 a message with GST versus about ₹0.86 or more for marketing).
4. Use long login sessions to cut OTP SMS volume.
5. Start as an installable web app; defer native apps until rewards are proven.
6. Use a nightly database export to storage you own, and practise restoring it, before paying for point-in-time recovery.
7. Compare gateway quotes in writing once volume grows.
8. **Launch hosting Option A:** keep Supabase for database, login and backups, and host the Next.js website on Railway or Render instead of Vercel. Published prices suggest about $5 to $7 a month for a small web service (about ₹450 – 900) against $20 (₹1,800) for Vercel Pro, saving roughly ₹1,300 a month. Keep the app free of Vercel-specific features so the move stays easy. Cheaper still (everything on Railway or Render with your own login, or a self-managed server) saves about ₹3,000 – 4,500 a month but moves login, access rules and backups onto you; not recommended until volume or technical support justifies it.

**Do not cut:** server-side payment verification with duplicate protection, tested backups, automated tests for balance, pause and payment rules, and the independent security check.

---

## 9. Risks and exclusions

- **Your time is not priced.** Building and supervising AI-written code is real work.
- **AI-written code can look finished but hide flaws** in payment webhooks, access rules and balance logic. This is why the security review is in the budget.
- **Plan limits.** A cheaper AI plan means waiting on usage limits and a longer build. Keep the Max 5x contingency.
- **Taxes.** Some prices may exclude GST or tax on imported software services. Ask your CA whether GST input credit applies and how prepaid subscriptions should be invoiced.
- **Currency.** Dollar-priced services move with the exchange rate.
- **Vendor coupling.** Supabase Auth is the most vendor-specific piece. Keep your own customers table and wrap login in one module so a later move is manageable.

---

## 10. Items to verify before committing

1. Current Claude plan prices and limits (claude.com/pricing); figures here came from third-party trackers.
2. Razorpay: AutoPay or subscription fee, and eligibility for the 90-day offer.
3. WhatsApp: provider platform fee versus connecting directly to Meta.
4. SMS: provider rate after GST, DLT timeline, and OTP integration with Supabase (a Send SMS hook may be needed).
5. Supabase: availability of an India region; current plan limits.
6. Vercel: confirm commercial use requires Pro and the current usage allowances.
7. Free-tier limits of alerting and monitoring tools.

---

## 11. Sources (accessed December 2026)

- Razorpay pricing: https://razorpay.com/pricing and https://razorpay.com/blog/razorpay-payment-gateway-pricing-explained/
- Razorpay 0% offer and KYC fee: https://razorpay.com/blog/?p=27013
- Supabase pricing: https://supabase.com/pricing and https://www.cloudzero.com/blog/supabase-pricing/
- Supabase Send SMS hook: https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
- Vercel Pro plan: https://examples.vercel.com/docs/accounts/plans/pro
- WhatsApp pricing in India: https://www.freepressjournal.in/tech/how-much-does-india-have-to-pay-for-whatsapp-messages-from-october-1 and https://www.indiatodayne.in/lifestyle/story/whatsapp-business-pricing-change-from-october-1-what-businesses-and-users-need-to-know-1457208-2026-09-30
- SMS OTP and DLT costs: https://www.fast2sms.com/help/otp-sms-cost-india/ and https://productgrowth.in/numbers/sms-otp-cost-india/
- Claude plans: https://www.morphllm.com/claude-code-pricing and https://www.superblocks.com/blog/claude-code-pricing
- Hosting alternatives: https://dev.to/comparedge_com/which-cloud-provider-gives-the-best-price-to-performance-in-june-2026-g65 and https://flaviocopes.com/which-platform-to-deploy and https://dev.to/vikasprogrammer/cheapest-nodejs-hosting-with-a-database-5-hosts-compared-2901
