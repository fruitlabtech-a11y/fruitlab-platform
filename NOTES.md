# NOTES

Session notes. Update at the end of each session (see docs/09-ai-prompt-playbook.md, prompt 9).

## Where we stopped
- Phase 0: starter repository created. Not yet done: accounts, registrations, policy decisions, AI tool trial.
- 2026-12-13: code pushed to GitHub (main). GitHub, Supabase and Vercel accounts created; MCP connectors linked.
- 2026-12-13: `npm ci` and `npm run check` pass locally (typecheck, 27 tests, production build) on Node 26.15.0. CI uses Node 22 (.nvmrc).
- 2026-12-13: first GitHub Actions (CI) run is green. Owner created `.env.local` (not opened by AI).
- 2026-12-13: Supabase project `fruitlab-staging` created in ap-south-1 (Mumbai), free plan, ref `rzvjaxvxnnzrwdflbtft`. The old empty Seoul project (`rcxqbqmauiftkqwpcjqe`) still exists and is to be deleted.
- 2026-12-13 (session 1.2 review): 0001_foundation.sql got `set search_path = ''` on the two trigger functions and an undo comment. Applied to `fruitlab-staging` via the Supabase connector; access-rule tests (supabase/tests/0001_access_rules.sql) PASSED on real Supabase; rollback confirmed (all tables empty).
- Supabase security advisor: 2 warnings that `is_owner()` and `staff_outlet_id()` are callable by signed-in users. Intentional (the access rules need them; they only reveal the caller's own role/outlet). Revisit in session 1.14 (option: move them to a non-exposed schema).
- Note: `next dev` appended a Next.js block to AGENTS.md (not yet committed; decide whether to keep it).
- Vercel: no project yet.
- 2026-12-20 (session 1.3, branch session-1-3-plans-prices-offers): wrote 0002_plans_prices_offers.sql, its access tests, the starting data (supabase/seed), and src/lib/pricing (price rules and server lookup). `npm run check` passes locally. CI passes. 0002 and the starting data were applied to staging on 2026-12-20; both access test files and the seed check pass there, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.3 merged to main (pull request 2).
- 2026-12-20 (session 1.4, branch session-1-4-subscriptions-ledger): wrote 0003_subscriptions_ledger.sql, its tests, a simultaneous-confirmation test (CI only), src/lib/ledger/store.ts and src/lib/subscriptions/purchase.ts. `npm run check` passes locally. CI passes. 0003 was applied to staging on 2026-12-20; its tests pass there, nothing was left behind, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.4 merged to main (pull request 3).
- 2026-12-20 (session 1.5, branch session-1-5-delivery-schedule): wrote 0004_delivery_schedule.sql (closed days, start date, cutoff setting, deliveries, generate_deliveries, close_day), its tests, and src/lib/schedule. A ledger entry must now point to a real delivery of the same subscription, so the 0003 tests create deliveries. `npm run check` passes locally. CI passes. 0004 was applied to staging on 2026-12-20; the 0003 and 0004 tests pass there, nothing was left behind, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.5 merged to main (pull request 4).
- 2026-12-20 (session 1.6, branch session-1-6-delivery-workflow): wrote 0005_delivery_workflow.sql (update_delivery, undo_delivery, failure reasons, delivery_status_history), its tests, and src/lib/deliveries/workflow.ts. The server can no longer call consume_delivery or reverse_delivery directly, so their helpers were removed from store.ts and the 0003, 0004 and simultaneous tests were adapted. `npm run check` passes locally. CI passes. 0005 was applied to staging on 2026-12-20; the 0003, 0004 and 0005 tests pass there, nothing was left behind, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.6 merged to main (pull request 5).
- 2026-12-20 (session 1.7, branch session-1-7-pauses): wrote 0006_pauses.sql (subscription_pauses, pause_subscription, change_pause, cancel_pause; the daily list leaves out paused subscriptions; only the owner can skip a delivery), its tests, and src/lib/subscriptions/pauses.ts. The expected end date counts paused days. `npm run check` passes locally. CI passes. 0006 was applied to staging on 2026-12-20; the 0004, 0005 and 0006 tests pass there, nothing was left behind, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.7 merged to main (pull request 6).
- 2026-12-20 (session 1.8, branch session-1-8-payments): wrote 0007_payments.sql (payments, payment_events, refunds, order expiry setting), its tests, and src/lib/payments with a pretend provider. A subscription now starts only through a verified payment: the server lost direct use of activate_subscription, its helper was removed from store.ts, and the 0003, 0005 and simultaneous tests were adapted. `npm run check` passes locally. CI passes, including the same-moment payment tests. 0007 was applied to staging on 2026-12-20; the 0003, 0005 and 0007 tests pass there, nothing was left behind, and the security advisor shows only the 2 known warnings from 0001.
- 2026-12-20: session 1.8 merged to main (pull request 7).
- 2026-12-20 (session 1.9 part 1, branch session-1-9a-dashboard): owner login (email and password, new package @supabase/ssr 0.12.7), customers, new subscription, payments, and the pretend Paid and Failed buttons. No migration. `npm run check` passes. The screens were tried on this computer against a stand-in with made-up data, and on 2026-12-20 the owner logged in against staging (other screens still to be tried there). CI passes. demo_data.sql was loaded on staging on 2026-12-20 (it cannot be deleted there, because payments and the ledger are permanent).
- 2026-12-20 (session 1.9, plans and prices, branch session-1-9b-plans, built on part 1's branch, added at the owner's request before part 2): a screen to create subscription groups, choose their menu items, add plans, set a price from now or a later day, and stop or restart selling. No migration, no new package. `npm run check` passes. Reading was tried on staging; saving only against a stand-in on this computer, so saving on staging is still to be tried. Not built: changing a plan's name, length, servings or item limit; removing a scheduled price (set the old price again for that day instead); menu items; offers (session 2.6). New plans get no offers, so the new-member discount does not apply to them yet.
- 2026-12-20 (session 1.9 part 2, branch session-1-9c-deliveries): screens for deliveries (make the list, steps, problems, undo), pauses on the customer page with the expected last delivery, and closed days (close and reopen). New migration 0008_reopen_day.sql: CI passes, applied to staging on 2026-12-20, its tests pass there and left nothing behind. `npm run check` passes. The screens were tried only against a stand-in on this computer.
- 2026-12-20: session 1.9 part 2 merged to main (pull request 10).
- 2026-12-20 (session 1.9 part 3, branch session-1-9d-payments): payments waiting for the owner (accept, refund, sort out a double payment), refunds, and cash or UPI taken at the outlet; pretend "Wrong amount" and "Paid twice" buttons. New migration 0009_outlet_payments.sql with tests: CI passes (all database tests). Applied to staging on 2026-12-22; its tests pass there and left nothing behind; the security advisor shows only the 3 known warnings. It also corrects accept_flagged_payment, which lost the paid_twice warning. `npm run check` passes. The screens were tried only against a stand-in on this computer.
- 2026-12-25: session 1.9 part 3 merged to main (pull request 11). Session 1.9 is finished.
- 2026-12-25 (session 1.10, branch session-1-10-staff): outlet staff login, a phone screen with their outlet's deliveries for today and tomorrow, and a Staff page for the owner (add, switch off and on, set a new password). The owner's delivery list shows who made the last change. No migration, no new package. `npm run check` passes. The screens were tried only against a stand-in on this computer; on staging only the needed database rights were checked.
- 2026-12-25: session 1.10 merged to main (pull request 12).
- 2026-12-25 (session 1.11, branch session-1-11-downloads): a Downloads page for the owner with four CSV files (customers, subscriptions, deliveries, payments), an outlet and date filter, and totals from the same rows as the file. Every row is read, in parts of 1000. Each download is noted in the audit log. No migration, no new package. `npm run check` passes. Tried only against a stand-in on this computer.
- 2026-12-25: session 1.11 merged to main (pull request 13).
- 2026-12-25: test address online: https://fruitlab-staging.vercel.app (Vercel project fruitlab-staging, free plan, server in Mumbai). It uses the staging database, APP_ENV=staging, pretend payments and no real messages. Vercel calls this address "Production", but it is NOT our production. Every merge to main updates it by itself. The two Supabase keys were typed in by the owner, for that address only, so test copies of other branches cannot log in.
- 2026-12-25 (owner review, branch owner-review): the UPI reference number is shown on the payment's page and in the payments file. The owner's delivery list and the staff screen refresh by themselves (src/app/auto-refresh.tsx): about every 20 seconds, at once when someone comes back to the page, and not while the screen is being used.
- 2026-12-25: pull request 14 (UPI number, automatic refresh) merged and on the test address.
- 2026-12-25: session 1.11b built on branch session-1-11b-drink-choice: the owner enters each customer's drinks for the week on the customer's page; the new Drinks page shows per outlet who still needs a drink; both delivery lists show the drink and what is still to make; the deliveries file has a Drink column. Migration 0010 is on staging (2026-12-25); its tests passed in GitHub's checks and on staging.
- 2026-12-25: session 1.11b merged (pull request 15) and on the test address.
- 2026-12-25 (owner review, branch owner-review-menus): one drink can be put on every day of a week that can still change. Menus close after a good answer, which stays under the title; they stay open when something is wrong (MenuForm in src/app/form.tsx). The customer's page shows the drinks of the week without opening a menu. No migration, no new package. Merged (pull request 16) and on the test address.
- 2026-12-25 (branch drink-closed-days): no drink can be chosen for a closed or paused day, also not from a page that was opened before. Migration 0011 replaces only choose_drinks. It is on staging (2026-12-25); its tests passed in GitHub's checks and on staging. Merged (pull request 17) and on the test address.
- 2026-12-25 (branch message-log): a Messages page for the owner shows what customers would get when a payment starts a subscription, a delivery is marked delivered, the customer was not available, or a delivery is undone. Nothing is sent. The database writes each message by itself (migration 0012, on staging since 2026-12-25); the words are in src/lib/messaging/templates.ts. No new package. `npm run check` passes. Its database tests passed in GitHub's checks and on staging. The page was tried only against a stand-in on this computer. Merged (pull request 18) and on the test address.
- 2026-12-25 (branch customer-page): a customer can log in on the same login page and see their own page (/my): plan, servings left, dates, pauses and deliveries, nothing to change. The owner makes the login on the customer's page. The page reads with the customer's own login, so the database access rules decide. No migration, no new package; supabase/tests/0012_customer_page.sql checks those rules for exactly what the page reads. `npm run check` passes. Tried with two customers against a stand-in on this computer; the new database test has not run yet (it runs in GitHub's checks).

## Next
- Branch customer-page: push, wait for GitHub's checks, open the pull request and merge it.
- Then the owner tries the customer page on the test address (check 10), and does the full demo run from a phone (check 14) and ticks off the 14 checks in docs/10.
- Payments and deliveries from before 0012 get no message.
- A second subscription of the same customer does not take over the drinks of the first one: Fruit Lab chooses its first week. Look at this again when renewals are built.
- The owner reviews the merged version by hand on the test address. Building waits until then. Fix what comes out of it first.
- Before real customers: a paid hosting plan and a separate production project (docs/10, Gate 2).
- Session 1.11: the owner downloads the four files on staging, opens them in Excel and compares the totals (prototype check 11).
- The note column of the deliveries file is free text, so it can hold whatever was typed there.
- Session 1.10: the owner adds a practice staff member on staging and tries the phone screen (prototype checks 5, 9 and 14).
- Staff who move to another outlet: not built. Changing an email or a name is not built either.
- The app reads each staff member's name from the login service one by one. Fine for a small team; store the name in staff_users if the list grows.
- Session 1.9 part 3 is merged; the payment screens are still to be tried on staging by the owner (practice data only).
- The type check keeps a cache (tsconfig.tsbuildinfo) that once hid an error on 2026-12-20. If in doubt: `npx tsc --noEmit --incremental false`. The production build and CI check from scratch.
- Owner: reset the `fruitlab-staging` database password in the Supabase dashboard and store it in the password manager; delete the Seoul project.
- service_role has full rights on the 0001 tables on staging, including update, delete and truncate on audit_logs (triggers block update and delete). Check truncate and tighten in the session 1.14 security review.
- Session 1.9 part 1 and plans and prices are merged; saving from those screens is still to be tried on staging by the owner.
- Session 1.9 part 2 is merged; the screens are still to be tried on staging by the owner.
- For the session 1.14 review: how long a login lasts (the cookie lasts up to 400 days; set a limit in Supabase), switch off public sign-ups, and two-step login for the owner. Also switch on Supabase's check against leaked passwords (its security check warns about it).
- For Razorpay (after Gate 1): add razorpay.ts behind provider.ts, the public webhook address, an alert for bad signatures and unknown orders, and refunds that finish later. Compare orders that got no message with Razorpay once a day.
- If one order is paid twice, it is flagged (paid_twice), but the app can only refund the first payment. Return the second one in the gateway's own dashboard, then mark it as sorted out on the payment's page.
- A subscription whose servings are all used cannot be refunded in the app.
- Nobody is reminded about a pause without a return date. Decide later whether to send a message (messaging session).
- Session 1.5 left for later: the automatic nightly run of the lists (a database job after the cutoff).
- The nested database reads in src/lib/schedule/schedule.ts and src/lib/subscriptions/purchase.ts are tested only with a stand-in; try them against staging when the first screen uses them.
- Decided 2026-12-20: an undone delivery stays skipped for that day (docs/04, P4 after an undo).
- Complete docs/00-setup-guide.md step 12 checklist.
- Fill docs/04-policy-decisions.md (P1 to P6 first).

## Decisions made (copy to docs/04-policy-decisions.md decision log)
- 2026-12-13: owner answered P1 to P15; recorded in docs/04-policy-decisions.md (P13 GST still open).

## Open questions
- Real subscriber counts per outlet; weekly and half-monthly prices.
- P7: weekly choice cutoff decided 2026-12-20 (8 PM Sunday; no choice = repeat last week, Fruit Lab chooses in the first week). Mixing types and mid-week starts decided 2026-12-25.
- P8: combining offers is a setting (2026-12-20). Open: does it start on or off?
- Pricing (2026-12-20, see docs/12-menu-reference.md): subscriptions cover items up to a price ceiling. Drink ₹3,816 covers items up to ₹169; Fruit bowl ₹3,576 / ₹3,397. The ₹3,625 new-member price has the same ₹169 ceiling. Weekly / half-monthly placeholders agreed: Drink ₹954 / ₹1,908, Fruit bowl ₹894 / ₹1,788. Still needed (not blocking 1.3): real weekly and half-monthly prices; price of a ₹189 tier (if wanted); Detox item list; whether Oatmeal / chia and Protein shakes are sold as subscriptions now; can subscribers buy add-ons.
- Payday offer is set up but switched off: discount amount not decided.
