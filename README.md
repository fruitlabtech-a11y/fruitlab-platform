# Fruit Lab: Development Pack

A starter repository: documents, rules, AI skill files, a working app skeleton and a tested database foundation for building the Fruit Lab subscription and operations platform with an AI coding tool.

**Version:** 1.1 | **Prepared:** December 2026

## How to use this pack

**Start with `docs/00-setup-guide.md`**, which walks through accounts, tools, the repository, the database and hosting step by step.

1. Create a private GitHub repository under the Fruit Lab account.
2. Copy this whole folder into the repository root (including the hidden `.claude` folder).
3. `CLAUDE.md` already points Claude Code to `AGENTS.md`; with another AI tool, point it to `AGENTS.md` yourself.
4. Start every AI session by telling it: "Read AGENTS.md and the docs it points to, then work on [one task]."
5. Fill in `docs/04-policy-decisions.md` **before** building the features that depend on it.

## What is in the pack

| File | Purpose | Use it when |
|---|---|---|
| `AGENTS.md` | Short standing instructions for any AI coding tool | Every session (it is read automatically by most tools) |
| `docs/00-setup-guide.md` | Step-by-step setup of accounts, tools, repository, database, hosting | First |
| `docs/01-development-charter.md` | The rules: money, security, AI working, portability, release | Before and during all development |
| `docs/02-project-brief.md` | Business context, scope, stack, assumptions | Orienting a new AI session or developer |
| `docs/03-phases-and-build-plan.md` | Phases broken into small build sessions with done-criteria | Planning each week of work |
| `docs/04-policy-decisions.md` | Open business rules with suggested defaults and a decision log | Before building pause, expiry, refund, delivery logic |
| `docs/05-data-model.md` | Tables, ledger design, statuses, constraints | Designing the database |
| `docs/06-testing-and-acceptance.md` | Test scenarios, go-live checklist | Before each release |
| `docs/07-operations-runbook.md` | Daily checks and emergency pages | After launch |
| `docs/08-cost-plan.md` | Build and running costs | Budget reviews |
| `docs/09-ai-prompt-playbook.md` | Reusable prompts and the AI tool trial plan | Working with the AI tool |
| `docs/11-claude-code-start-guide.md` | Where to put the folders, installing Claude Code, and the prompts in order | Starting the build |
| `docs/10-prototype-plan.md` | Prototype-first plan: free tiers and fake data now; decision gates for when to apply and pay | Now |
| `.env.example` | List of settings (names only, no secrets) | Setting up a new environment |
| `src/`, `package.json`, `tsconfig.json` | Starter app: brand theme, health check, money helpers, settings validation, ledger logic, tests | Phase 1 sessions 1.1 and 1.4 start from here |
| `supabase/` | First migration (outlets, staff, customers, audit log) with deny-by-default access rules, and SQL tests | Session 1.2; see `supabase/README.md` |
| `.github/workflows/ci.yml` | Automatic checks on every push | Always on once the repo is on GitHub |
| `NOTES.md` | Where the last session stopped | End and start of each session |
| `.claude/skills/*/SKILL.md` | Six skill files covering balance ledger, payments, security review, migration, messaging, release checks | Loaded automatically by Claude Code; other tools can read them as plain instructions |

## Important notes

- **Nothing here is legal, tax or compliance advice.** Confirm GST invoicing, food-licence details and data-protection obligations with a qualified professional.
- **Prices and vendor details change.** Anything marked "verify" must be checked against the vendor's current documentation before you rely on it.
- **Skills format.** The skill files follow the common folder-and-`SKILL.md` convention used by Claude Code. If you choose another AI tool, keep them as ordinary reference documents and point the tool to them from `AGENTS.md`.
- **Suggested defaults are suggestions.** Where a business rule is undecided, the pack proposes a default for the owner to approve; nothing is decided until it appears in the decision log.

## What was verified when this starter was built

- `npm run typecheck`, `npm test` (27 tests) and `npm run build` pass on Node 22.
- The database migration was applied to a local PostgreSQL 16 and its access-rule tests passed. A deliberately weakened rule made a test fail, as intended.
- The database tests used a small stand-in for Supabase's login system, so they have **not yet been run on a real Supabase project**.
- The GitHub workflow's commands were run locally, but the workflow itself has not yet run on GitHub.
- Dependency versions were the latest available when the starter was built and are pinned in `package-lock.json`. Review them, and prefer releases that have been out for a couple of weeks.
