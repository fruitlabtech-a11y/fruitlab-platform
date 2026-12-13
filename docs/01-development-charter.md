# Development Charter

The rules that govern how the Fruit Lab platform is built. Sections 1 to 3 are non-negotiable from Phase 1. Sections 4 and 5 apply before launch. Sections 6 to 9 apply as you go live.

## 1. Money and balance rules

1. **Never edit history, only add to it.** Deliveries, payments, pauses and balance changes are ledger entries. A correction is a new reversing entry with a reason and the person who made it.
2. **One place calculates the balance.** Remaining = purchased − confirmed deliveries, computed in one module that every screen and report calls.
3. **Only a confirmed delivery consumes a serving.** Scheduled, prepared, dispatched, skipped and failed deliveries do not.
4. **Make payment and delivery actions safe to repeat.** The same payment notice or the same "delivered" tap arriving twice must change nothing the second time.
5. **Store money as whole paise (integers).** Record the price actually paid on each subscription so later price changes never alter old records.
6. **The server decides prices.** The browser sends the plan, not the amount; the server looks up the price and applies offers.
7. **Activate only on verified gateway confirmation.** Returning to the website after paying is not proof of payment.
8. **Status changes follow defined paths.** Example: Pending Payment → Active → Paused → Active → Completed. Illegal jumps are rejected and tested.

## 2. Security and privacy rules

9. **Deny by default.** Every table starts with no access; permissions are added deliberately and tested for each role.
10. **No secrets in code.** Keys live in secure environment settings. Rotate any key that appears in a chat, screenshot or commit.
11. **The database admin key never reaches the browser.** Only server code may use it.
12. **Validate every input on the server,** including webhook payloads, and verify webhook signatures before acting.
13. **Collect only the data you need,** keep it only as long as needed, and keep recipes out of any public interface.
14. **Rate-limit OTP and login attempts** to protect your SMS budget and prevent guessing.
15. **Keep an audit log** of admin actions, refunds, recipe edits and balance corrections. Never log full OTPs, full phone numbers or payment details.

## 3. Working with AI tools

16. **Work in small steps.** One feature per session, then test and commit.
17. **Write the test first for money and balance rules,** and have the AI explain each rule in plain language to confirm it matches the spec.
18. **Commit often** so any bad change can be undone in minutes.
19. **Keep the project brief in the repository** and point every new session to it.
20. **Have a second AI review risky code** (payments, permissions, migrations) before a human reviews it.
21. **Never run AI-generated database changes on live data.** Try them on a copy first.
22. **Do not accept code you cannot explain,** especially for payments, permissions and balances. Ask for a simpler version.
23. **Pin dependencies** and review each new package the AI adds. Prefer well-known, maintained packages.

## 4. Testing and release rules

24. **Test in real Indian conditions:** small real UPI payments, failed payments, a payment that stays pending, OTPs to Jio, Airtel and Vi numbers, slow mobile networks.
25. **Use a staging copy** with its own test keys and test database. Live keys never go in staging.
26. **Release in small slices.** Start with a handful of friendly customers.
27. **Every release is reversible.** Know the rollback before deploying, and do not deploy before the morning delivery rush.
28. **Run the paper process in parallel** for a short period after go-live and compare daily totals until they match.

## 5. Data migration rules

29. **Imported history is read-only** and marked as imported, so it can never trigger deliveries or payment requests.
30. **Reconcile before go-live:** customers, active subscriptions, purchased deliveries, completed deliveries, remaining balances and outstanding payments must match the registers.
31. **Fix duplicates and bad numbers in a staging copy first,** keeping a record of every correction.
32. **Keep the original registers** (scans or photos) as the audit source.

## 6. Operations and monitoring rules

33. **Alert on what matters:** failed payments, webhook errors, a delivery list that did not generate, a message batch that did not send.
34. **Check each morning** that the day's delivery list exists and looks right.
35. **Keep a runbook** with a page per emergency (see `07-operations-runbook.md`).
36. **Restore-test a backup every quarter.** An untested backup is not a backup.
37. **Set spending limits and alerts** on every usage-billed service, including the AI plan.

## 7. Cost and scope rules

38. **Decide policy questions before building the feature** (see `04-policy-decisions.md`).
39. **Build only what the current phase needs.** Everything else goes on a "later" list.
40. **Review costs monthly** against `08-cost-plan.md`.
41. **Plans, prices and offers are settings, not code.**

## 8. Compliance and business rules

42. **Confirm GST treatment** with your accountant before taking real payments, including how prepaid subscriptions are invoiced.
43. **Show clear terms** for pauses, expiry and refunds at checkout, and store the version each customer accepted.
44. **Get consent for messages** and honour opt-outs, especially for marketing WhatsApp messages.
45. **Confirm food-licence details** appear where required, and check data-protection obligations with a professional.

## 9. Portability rules (easy to move away from anything)

| Component | Do | Avoid |
|---|---|---|
| Database | Standard Postgres only; nightly export to storage you own; practise restoring elsewhere | Vendor-only features in core tables or money logic |
| Login | Own `customers` table with own customer ID and verified mobile; login user linked in one column; all login logic in one module | Supabase user ID in every table; "who is logged in" checks scattered around |
| Access rules | Plain SQL policies stored in the repository | Rules that exist only in a dashboard |
| Website host | Standard Next.js; all settings as environment variables listed in `.env.example`; occasional test deploy on a second host | Host-specific features (scheduler, image handling) |
| Webhooks | Your own domain (for example `api.fruitlab.in`) registered with Razorpay and WhatsApp | Registering a host's own address |
| Scheduled jobs | Run from the database side | Jobs tied to one hosting platform's scheduler |
| Payments | All payment records in your own format; gateway calls behind one `payments` module | Gateway-specific fields scattered through tables |
| SMS and WhatsApp | One `messaging` module any provider can sit behind; templates documented in the repo | Provider logic spread across the code |
| AI tool | Spec, tests and architecture notes in the repo | Knowledge that lives only in one chat history |
| Accounts | Domain, hosting, database and gateway registered under Fruit Lab with the owner as admin | Accounts under a personal or freelancer login |
| Data | CSV exports for customers, subscriptions, deliveries, payments | Data you can only view inside a dashboard |

**Still hard to move:** UPI AutoPay mandates and saved cards are usually tied to the gateway (verify with Razorpay); WhatsApp template approvals and sender reputation take time to rebuild.

**Checkpoints:** end of Phase 1, do a restore test into a fresh Postgres and a test deploy on a second host. Before launch, confirm webhooks use your own domain and all accounts are owned by Fruit Lab. Every six months, review costs and repeat the restore test.
