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
- P7: Sunday cutoff time for the weekly drink choice; what is prepared if no choice is made; can one subscription mix items from several types?
- P8: can new-member and payday offers combine on a first purchase?
- The brief lists Drink and Fruit Bowl subscriptions; P7 names four types (Detox, Protein shakes, Smoothies / fruit blends, Oatmeal / chia pudding). Confirm the product list and placeholder prices before session 1.3.
