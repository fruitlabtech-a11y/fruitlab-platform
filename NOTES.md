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

## Next
- Owner: reset the `fruitlab-staging` database password in the Supabase dashboard and store it in the password manager; delete the Seoul project.
- Commit the migration fix and NOTES.md.
- Session 1.3: plans, prices and offers (0002_plans_prices_offers.sql). Placeholder prices are fine for the prototype.
- Complete docs/00-setup-guide.md step 12 checklist.
- Fill docs/04-policy-decisions.md (P1 to P6 first).
- Session 1.3: plans, prices and offers (needs real prices).

## Decisions made (copy to docs/04-policy-decisions.md decision log)
- 2026-12-13: owner answered P1 to P15; recorded in docs/04-policy-decisions.md (P13 GST still open).

## Open questions
- Real subscriber counts per outlet; weekly and half-monthly prices.
- P7: weekly choice cutoff decided 2026-12-20 (8 PM Sunday; no choice = repeat last week, Fruit Lab chooses in the first week). Still open: can one subscription mix items from several types; how the first pick works when a subscription starts mid-week.
- P8: combining offers is a setting (2026-12-20). Open: does it start on or off?
- Pricing (2026-12-20, see docs/12-menu-reference.md): subscriptions cover items up to a price ceiling. Drink ₹3,816 covers items up to ₹169; Fruit bowl ₹3,576 / ₹3,397. The ₹3,625 new-member price has the same ₹169 ceiling. Weekly / half-monthly placeholders agreed: Drink ₹954 / ₹1,908, Fruit bowl ₹894 / ₹1,788. Still needed (not blocking 1.3): real weekly and half-monthly prices; price of a ₹189 tier (if wanted); Detox item list; whether Oatmeal / chia and Protein shakes are sold as subscriptions now; can subscribers buy add-ons.
- Session 1.3 design: docs/05-data-model.md links a plan to one product; it needs subscription types, menu items, a price ceiling / item list per plan, and weekly selections.
