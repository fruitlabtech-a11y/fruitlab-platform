# Setup Guide

Step-by-step setup of accounts, tools and the starter repository, written for a non-developer. Do the steps in order. Each step says **who** does it, because some things only the owner can do (accounts, identity documents, payments).

> **Never paste real keys, passwords, OTPs, customer phone numbers or bank details into an AI chat, a screenshot or a document in the repository.** Keys go only into the secure settings screens of each service and into your local `.env.local` file, which Git ignores.

> **Prototype-first path.** The plan is to build a working prototype on free tiers with fake data, then apply for paid plans and permissions. In that case do steps 1 to 7, 11 and 12 now, and leave steps 8 (Razorpay), 9 (SMS and WhatsApp) and 10 (domain) until the prototype is accepted. See `docs/10-prototype-plan.md` for the gates, the lead times and what waiting costs. Use `PAYMENTS_MODE=fake` and `MESSAGING_MODE=log` in `.env.local`.

## Overview

| Step | What | Who | Time | Cost |
|---|---|---|---|---|
| 1 | Safety basics: email, password manager, two-step login | Owner | 1 hour | Free to small |
| 2 | Install tools on your computer | Owner | 1 hour | Free |
| 3 | Create the private code repository | Owner | 30 min | Free |
| 4 | Run the starter app and its tests | Owner | 30 min | Free |
| 5 | Create the database project (staging) and apply the first migration | Owner | 1 hour | Free tier while building |
| 6 | Fill in environment settings | Owner | 20 min | Free |
| 7 | Choose hosting; deploy a preview | Owner | 1 hour | Free while building; paid at launch |
| 8 | Payment gateway account (test mode) | Owner (needs business documents) | Days | Free to start |
| 9 | Start SMS (DLT) and WhatsApp registrations | Owner (needs business documents) | Weeks | See cost plan |
| 10 | Domain and addresses | Owner | 30 min | About ₹1,000 a year (estimate) |
| 11 | Set up the AI tool | Owner | 1 hour | About ₹1,800 a month |
| 12 | Final check | Owner | 30 min | Free |

Steps 8 and 9 have lead times, so **start them first** and do the rest while you wait.

---

## Step 1: Safety basics

1. Create a dedicated email for the business systems, such as `tech@yourdomain` (or a separate Gmail the owner controls). Every account below is registered with it. Never register business accounts under a personal, freelancer or friend's login.
2. Install a **password manager** and store every password and key there. Do not keep them in WhatsApp, notes apps or documents.
3. Turn on **two-step login** on the email and on every service as you create it.
4. Write down where each recovery code is stored, and who else (if anyone) can recover the accounts.
5. Make a rule: only the owner is "admin" on every account. Staff and helpers get limited access later.

## Step 2: Install tools

Check each with the command shown (run it in the Terminal on Mac, or in PowerShell or Windows Terminal on Windows).

| Tool | Where to get it | Check |
|---|---|---|
| Git | git-scm.com | `git --version` |
| Node.js version 22 | nodejs.org (the long-term-support release; the repository states version 22 in `.nvmrc`) | `node -v` should start with `v22` |
| A code editor (VS Code is common) or your chosen AI coding tool | its official site | opens a folder |
| GitHub account | github.com, using the business email | can sign in |

If `node -v` shows a different number, install version 22 or use a version manager such as nvm.

## Step 3: Create the private repository

1. On GitHub, create a **private** repository named `fruitlab-platform` under the Fruit Lab account (an organisation is better than a personal account if you plan to add helpers later). Do not add a README or other files.
2. On your computer, unzip the development pack into a folder named `fruitlab-platform`. Make sure the hidden `.claude` folder and `.github` folder came along.
3. In a terminal inside that folder, run:
   ```
   git init
   git add .
   git commit -m "Start from development pack"
   git branch -M main
   git remote add origin https://github.com/YOUR-ACCOUNT/fruitlab-platform.git
   git push -u origin main
   ```
4. In GitHub, check that `.env` files are **not** in the repository (only `.env.example`). If a real key ever gets committed, treat it as leaked and rotate it.
5. Work on a branch for each task (`git checkout -b session-1-4-ledger`), and merge to `main` only after the checks pass.

## Step 4: Run the starter app and its tests

In the repository folder:

```
npm ci
npm run check
npm run dev
```

- `npm ci` installs the exact dependency versions recorded in `package-lock.json`.
- `npm run check` runs type checking, the tests and a production build. You should see the tests pass (money, settings and ledger tests, 27 in all) and the build finish.
- `npm run dev` starts the app. Open `http://localhost:3000` and you should see a strawberry-pink page that says "Fruit Lab". Open `http://localhost:3000/api/health` and you should see `{"status":"ok",...}`.

Stop the app with Ctrl+C. Push a small change to GitHub and confirm the **CI** checks (Actions tab) turn green. They run the same checks plus the database tests.

## Step 5: Database project (staging)

1. Create a Supabase account with the business email and an organisation named for Fruit Lab.
2. Create **one project** called `fruitlab-staging`. Use the free plan while building. Choose the region closest to Hyderabad that is offered (check whether an India region is available). Choose a strong database password and store it in the password manager.
3. In the project settings, find: the **project URL**, the **anon (public) key** and the **service role key**. The service role key is a master key: it goes only in server-side settings, never in the browser or in chats.
4. Apply the first migration, in either way:
   - **Simplest:** open the project's SQL editor, paste the contents of `supabase/migrations/0001_foundation.sql`, and run it. Read it first; it creates the outlets, staff, customers and audit tables with locked-down access rules.
   - **Command line:** `npx supabase login`, then `npx supabase link --project-ref YOUR_PROJECT_REF`, then `npx supabase db push` (check Supabase's current CLI instructions, which can change).
5. Run the access-rule tests on **staging only**: with the database connection string from the project settings,
   ```
   psql "YOUR_STAGING_CONNECTION_STRING" -v ON_ERROR_STOP=1 -f supabase/tests/0001_access_rules.sql
   ```
   It should end with `ALL ACCESS TESTS PASSED`. The test runs inside a transaction that is rolled back, so nothing is kept. If your Supabase version needs more columns when creating test users, adjust the first insert in the test file (see the note at its top).
6. Create the production project later, close to launch (an extra project can add cost; see the cost plan).

## Step 6: Environment settings

1. Copy `.env.example` to a new file named `.env.local` (this file is ignored by Git).
2. Fill in only the settings you have so far: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and set `APP_ENV=local`.
3. Leave the payment, SMS and WhatsApp settings empty until those accounts exist. Use **test** keys only for now.
4. Keep a list in the password manager of which setting lives where (local file, hosting settings).
5. Production values are entered later in the hosting platform's secure settings. Live and staging keys must always be different.

## Step 7: Hosting (preview only for now)

Do not deploy a production site yet. For a preview:

1. Create the hosting account with the business email. For the standard plan use Vercel; the cost plan also describes a cheaper option (Railway or Render for the website while keeping Supabase). The app is written so it can move between them.
2. Connect the GitHub repository. Set the environment settings in the platform's settings screen, using the staging values.
3. Deploy and open the preview address. The pink "Fruit Lab" page and `/api/health` should work.
4. Remember that free hosting tiers may not allow commercial use (Vercel's free plan is for non-commercial use). Use them for building only, and move to a paid plan before taking real payments.
5. Do not use any feature that exists only on one host. Keep `next.config.ts` simple.

## Step 8: Payment gateway (Razorpay)

1. Start the Razorpay account application with the business details. You will typically need: legal business name and type, PAN, GSTIN if registered, FSSAI licence number, bank account details, address proof, and the owner's identity documents. Requirements can change, so follow the checklist Razorpay shows.
2. Work in **test mode** first. Generate test keys and put them in `.env.local` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
3. The webhook secret and the live keys come later, when the webhook address on your own domain exists (step 10).
4. Ask Razorpay in writing: whether recurring or UPI AutoPay billing has an extra fee, and whether split settlements are available (for future franchise outlets).

## Step 9: SMS (DLT) and WhatsApp

Start these now because approvals take time.

**SMS and OTP (India)**
1. Choose an Indian SMS provider that supports DLT (for example MSG91 or Fast2SMS; compare current prices after GST).
2. Register on a DLT portal: the business entity, a sender ID (header) and the OTP message template. Some providers help with this.
3. Note how the provider connects to Supabase login (a Send SMS hook may be needed; see `fruitlab-messaging` skill).

**WhatsApp Business**
1. Decide between connecting directly to Meta or through a provider (a provider is easier but may add a platform fee).
2. Complete business verification and add a phone number that is not already used on a personal WhatsApp.
3. Prepare the message templates in the repository (`docs`), submit them for approval, and choose the **utility** category for transactional messages.

## Step 10: Domain and addresses

1. Buy the domain under the business email (for example `fruitlab.in`). Make sure the owner, not a freelancer, is the registrant and holds the login.
2. Plan the addresses: `www` or the root for the customer site, `app` for the owner and staff dashboard, `api` for webhooks (Razorpay and WhatsApp will call `api.yourdomain`, so switching hosts later only means changing where it points).
3. Keep DNS access in the password manager.

## Step 11: Set up the AI tool

1. Run the one-week trial in `docs/09-ai-prompt-playbook.md` if you have not chosen a tool. Use monthly billing.
2. Open the repository folder in the tool. `CLAUDE.md` already imports `AGENTS.md` for Claude Code. See `docs/11-claude-code-start-guide.md` for where to put the folders and the exact prompts.
3. Start every session with the kick-off prompt in the playbook. Work in the order of `docs/03-phases-and-build-plan.md`.
4. If you use the API instead of a subscription, set a monthly spending limit. If an API key is set in your computer's environment, some tools bill that key instead of your subscription.

## Step 12: Final check ("setup complete")

- [ ] Business email, password manager and two-step login in place
- [ ] Git, Node 22 and the editor or AI tool installed
- [ ] Private repository on GitHub with the pack; `.env` files not committed
- [ ] `npm run check` passes locally and CI is green on GitHub
- [ ] Staging Supabase project created; first migration applied; access tests print `ALL ACCESS TESTS PASSED`
- [ ] `.env.local` filled with staging values only; nothing secret in the repository
- [ ] Preview deployment works and `/api/health` responds
- [ ] Razorpay application submitted; test keys in use
- [ ] DLT and WhatsApp registrations started
- [ ] Domain bought and owned by Fruit Lab
- [ ] AI tool chosen (or trial scheduled) and first session prompt ready
- [ ] `docs/04-policy-decisions.md` in progress

When this list is complete, Phase 0 is done and Phase 1 session 1.3 (plans, prices and offers) can start. Sessions 1.1 and 1.2 are already covered by the starter (app skeleton and the foundation migration), but still need your review.

## What the starter already includes

| Item | Where | Status |
|---|---|---|
| App skeleton with brand colours and a health check | `src/app` | Built and tested to compile |
| Money helpers (integer paise) and tests | `src/lib/money.ts` | 5 tests pass |
| Environment settings validation, with guards that stop fake payments and log-only messaging from running in production | `src/lib/env.ts` | 7 tests pass |
| Subscription ledger and balance logic (starting point) | `src/lib/ledger/balance.ts` | 15 tests pass; still to be wired to the database and reviewed |
| Database foundation (outlets, staff, customers, audit log) with locked-down access | `supabase/migrations/0001_foundation.sql` | Applied and tested on a local Postgres 16 using a stand-in for Supabase's login system; **not yet run on a real Supabase project** |
| Database access-rule tests | `supabase/tests/0001_access_rules.sql` | Pass locally; a deliberately weakened rule made them fail, as intended |
| Automated checks on every push | `.github/workflows/ci.yml` | Commands verified locally; first run on GitHub still to be seen |

## Troubleshooting

| Problem | Likely cause and fix |
|---|---|
| `npm ci` fails or says the Node version is wrong | Install Node 22 (`node -v`) |
| Page does not open at `localhost:3000` | Another program uses port 3000; stop it or run `npm run dev -- -p 3001` |
| App says "Missing or invalid environment settings" | A value in `.env.local` is empty; the message names the missing settings |
| Migration fails on Supabase | The error text names the line; do not edit live data to work around it; fix the file and rerun on staging |
| Access test fails on Supabase but passes in CI | The test's first insert into `auth.users` may need extra columns on that version; adjust that insert only |
| CI fails but local passes | Different Node version or a missing lockfile change; run `npm ci` and `npm run check` again |
| A key was committed by mistake | Rotate the key immediately; deleting the file is not enough because Git keeps history |
