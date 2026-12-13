# Claude Code Start Guide

Where to put the folders, how to install and open Claude Code, and the exact prompts to use, in order. Replace anything in [square brackets].

> **Verified when written (December 2026):** the install commands and the permission-rule behaviour below come from Claude Code's current documentation. Commands and menus change, so if something does not match, check `code.claude.com/docs`.

## 1. Where to put the folders

### 1.1 The project folder (the repository)

Put **everything from the pack** into one folder called `fruitlab-platform`. The files must sit directly inside it, not inside a second folder.

| System | Recommended location |
|---|---|
| Windows | `C:\Users\YOUR-NAME\Projects\fruitlab-platform` |
| Mac | `~/Projects/fruitlab-platform` (that is, `/Users/YOUR-NAME/Projects/fruitlab-platform`) |

Avoid these places:
- **OneDrive, Google Drive, iCloud Drive, Dropbox or Desktop-synced folders.** Syncing can copy secrets to the cloud and slow or break installs (the `node_modules` folder holds thousands of files).
- Paths with spaces or very long names.
- A USB stick or a shared computer.

### 1.2 What the folder should look like

After unzipping `fruitlab-dev-pack.zip`, open the unzipped `fruitlab-dev-pack` folder and **move everything inside it** (including hidden files) into `fruitlab-platform`. You should end up with:

```
fruitlab-platform/
├── AGENTS.md                 standing instructions for AI tools
├── CLAUDE.md                 tells Claude Code to read AGENTS.md
├── README.md
├── NOTES.md                  where the last session stopped
├── package.json, package-lock.json, tsconfig.json, next.config.ts ...
├── .env.example              names of settings (no secrets)
├── .gitignore, .nvmrc
├── .claude/
│   ├── settings.json         permission rules for Claude Code
│   └── skills/               six skill folders (each with SKILL.md)
├── .github/workflows/ci.yml  automatic checks on GitHub
├── docs/                     00 to 11 guides and plans
├── src/                      the app
└── supabase/                 database migrations and tests
```

Check: open a terminal in the folder and list files (Windows PowerShell: `dir -Force`; Mac: `ls -a`). You must see `AGENTS.md`, `package.json` and `.claude`. If you see only a folder called `fruitlab-dev-pack`, you are one level too high: move its contents up.

Hidden folders (`.claude`, `.github`) can be shown with File Explorer (View, Show, Hidden items) on Windows, or Command+Shift+. (full stop) in Finder on Mac.

### 1.3 Private documents (outside the project)

Keep these in a separate folder that is **never** inside the repository:

```
Documents\FruitLab-Private\          (Mac: ~/Documents/FruitLab-Private)
├── business-documents\              GSTIN, FSSAI, PAN, bank details, ID proofs
├── registers-scans\                 photos or scans of the paper registers
└── (passwords: use a password manager, not a file)
```

Do not sync this folder to shared drives. Do not put these documents or real customer data in the project folder.

### 1.4 Where the secrets live

- `.env.local` inside the project folder (ignored by Git) holds only **staging and test** values during the prototype.
- Production values go only in the hosting platform's secure settings, later.
- The password manager holds the master copy of every key.

## 2. Install and open Claude Code

You need a Claude plan that includes Claude Code (Pro or higher) or a Claude Console account, according to the Claude Code quickstart.

1. **Install Git** (git-scm.com). Git for Windows is recommended on Windows.
2. **Install Node.js 22** (nodejs.org) for the app itself. Check with `node -v`.
3. **Install Claude Code** with the official native installer:
   - Mac, Linux or WSL: `curl -fsSL https://claude.ai/install.sh | bash`
   - Windows PowerShell: `irm https://claude.ai/install.ps1 | iex`
   Check with `claude --version`. If you prefer not to use a terminal, Anthropic also offers a desktop app that includes Claude Code (see the official download page).
4. **Open a terminal in the project folder.**
   - Windows: open the folder in File Explorer, click the address bar, type `powershell`, press Enter.
   - Mac: open Terminal and type `cd ~/Projects/fruitlab-platform`.
5. Type `claude`, press Enter, and follow the browser prompts to log in. You can also type `/login` inside it.
6. Type `/permissions` once to see the rules from `.claude/settings.json` (some commands are allowed, some ask first, secret files are blocked).

## 3. Rules while using Claude Code

1. **Read every permission prompt** before pressing yes. Say no to anything you do not understand. Be extra careful with "yes, and don't ask again".
2. **Staging and local only.** Never link it to a production database or give it live payment keys.
3. **Secrets.** Never paste a key into the chat. Permission rules that block reading `.env` files help, but they apply to Claude's built-in file tools and may not stop a shell command such as `cat`, and there have been bug reports of deny rules not applying in some versions. So keep only staging and test values in `.env.local`, and tell Claude to check setting **names** only.
4. **One task per session.** Finish a build session, run `npm run check`, commit, update `NOTES.md`, then quit and start a fresh session for the next task.
5. **Commit often** (`git commit`), so a bad change can be undone.
6. **Watch usage.** Inside Claude Code, `/usage` shows where you stand against your plan.
7. **Review the diff.** After each session, ask Claude to show what changed and explain it in plain language.
8. **Use fake data only** until the real-data gate in `docs/10-prototype-plan.md`.

## 4. The prompts, in order

Copy each prompt into Claude Code. Wait for the answer, read it, and only then continue.

### Prompt 0: Orientation (reads only)

```
Read CLAUDE.md, AGENTS.md, README.md, docs/02-project-brief.md, docs/03-phases-and-build-plan.md and docs/10-prototype-plan.md.
Do not change any files and do not run any commands yet.
Then tell me, in plain language and under 300 words: what we are building, what the prototype includes, which build sessions are already drafted in the starter, and what you think I should do first.
```

### Prompt 1: Check my computer and run the starter

```
I am not a developer and I use [Windows / Mac]. Follow docs/00-setup-guide.md steps 2 to 4.
First check whether Git and Node 22 are installed and tell me what is missing. Do not install anything without telling me exactly what it does and asking first.
If everything is present, run `npm ci` and then `npm run check`, and explain the result in plain language.
If something fails, explain the cause before fixing it, and make the smallest fix.
```

### Prompt 2: Put the project on GitHub

```
Help me put this folder on GitHub as a private repository. I have already created an empty private repository at [https://github.com/YOUR-ACCOUNT/fruitlab-platform].
Initialise git if needed, make the first commit, and add the remote.
Before pushing, show me the full list of files that will be committed and confirm that no .env file or key is included. Then ask me before you push to main.
```

### Prompt 3: Database project (staging) and first migration

```
Walk me through docs/00-setup-guide.md steps 5 and 6, one small step at a time. Tell me when I need to do something in my browser and wait for me.
I will create the free Supabase project 'fruitlab-staging' myself. Never ask me to paste keys into this chat. Tell me which file to put them in (.env.local).
Do not open or print .env.local. To check that the settings exist, run a command that prints only the variable names, not the values.
Then apply supabase/migrations/0001_foundation.sql to the STAGING project only, using the easiest method for a beginner, and run supabase/tests/0001_access_rules.sql. Show me the SQL before it runs, and explain the result.
If the test needs a change because of Supabase internals, explain exactly what and why before changing it.
```

### Prompt 4: Policy assumptions for the prototype

```
Open docs/04-policy-decisions.md. For the prototype, I accept the suggested defaults for P1 to P6 [or: I accept the defaults except [list your changes]].
Record them in the decision log as 'prototype assumption' with today's date, and add a short note at the top of the file that these must be confirmed before real data is loaded.
Do not change anything else.
```

### Prompt 5: Session 1.3, plans, prices and offers (plan first)

```
Start session 1.3 from docs/03-phases-and-build-plan.md: plans, prices and offers as data.
Read docs/05-data-model.md, docs/04-policy-decisions.md and the skills fruitlab-balance-ledger and fruitlab-payments.
Do not write code yet. Give me: (1) a plan in 3 to 6 steps, (2) the files you will create or change, (3) the tests you will write first, and (4) any business rule that is undecided and that you need me to decide.
Seed data (placeholders only, never hardcoded in the app): Drink monthly ₹3,816 (new-member ₹3,625); Fruit Bowl monthly ₹3,576 (new-member ₹3,397). Weekly and half-monthly prices are unknown, so use clearly marked placeholder values. Prices are stored in integer paise.
Wait for my approval.
```

After you approve the plan:

```
Plan approved. Write the tests first (price lookup by date, offer date ranges including the 26th to 5th payday window across a month boundary, versioned prices that never overwrite, and the database access-rule tests for the new tables). Show me the tests in plain language and wait.
After I confirm, write migration 0002 and the code, run `npm run check` and the database tests, and summarise what changed, what was tested and what needs my check.
```

### Prompt 6: Session 1.4, subscriptions and the ledger

```
Start session 1.4: subscriptions and the ledger. Plan first, and wait for my approval.
Read the fruitlab-balance-ledger skill and docs/05-data-model.md. Connect the existing pure logic in src/lib/ledger/balance.ts to the database.
The database itself must enforce: the ledger is append-only (no update or delete), a delivery can have only one consumption entry, the balance can never go below zero, and only the delivery-confirmation function can write a consumption entry.
Tests first, including two simultaneous confirmations of the same delivery producing one entry, and a check that compares a subscription's stored status with its ledger sum.
Prices come from the server; the browser never sends an amount.
```

### Prompt 7: Session 1.5, daily delivery schedule

```
Start session 1.5: generate the daily delivery schedule. Plan first, and wait for my approval.
Rules: Monday to Saturday only; skip closure days from the holidays table; skip paused subscriptions; one list per outlet; the generator must be safe to run twice (no duplicate deliveries); imported records never create deliveries.
Tests first, including a run on a Sunday, a closure day, a paused subscription and a double run.
```

### Prompt 8: Session 1.6, delivery workflow

```
Start session 1.6: delivery workflow (Prepared, Dispatched, Delivered, Failed, Skipped, Rescheduled). Plan first, and wait for my approval.
Only Delivered consumes a serving. A second Delivered action on the same delivery changes nothing. Failed and Skipped leave the balance unchanged. A wrongly confirmed delivery is corrected with a reversing entry that needs a reason and records the actor. Record every status change in the status history.
Outlet staff may change deliveries only for their own outlet. Tests first, covering acceptance scenarios 7 to 10 and 18 in docs/06-testing-and-acceptance.md.
```

### Prompt 9: Session 1.7, pause and resume

```
Start session 1.7: pause and resume. Plan first, and wait for my approval.
Use the prototype assumptions for P1 to P3 in docs/04-policy-decisions.md. Pausing stops new scheduled deliveries and writes no ledger rows. Resuming restores scheduling with the same remaining balance. Count delivery days, not calendar days, when recalculating the expected end date. Store each pause with request date, start date, resume date, delivery days paused, reason and approval status.
Tests first, including acceptance scenarios 11 and 12.
```

### Prompt 10: Fake payments (session 1.8, prototype version)

```
Start session 1.8 in prototype form: the payments module with a fake provider only (PAYMENTS_MODE=fake). Plan first, and wait for my approval.
Read the fruitlab-payments skill. The module must expose createOrder, verifyPayment, handleWebhook and refund behind one interface, so Razorpay can be added later without changing the rest of the app. The fake provider lets an admin button mark a payment successful or failed. Activation must run through the same idempotent code the real webhook will use: the same event twice activates once, a failed payment never activates, and the amount must match what the server created.
Do not add any real gateway keys or calls. Tests first.
```

### Prompt 11: Review, in a different AI tool or a new session

```
You are reviewing code you did not write. Read AGENTS.md, docs/01-development-charter.md and the skill .claude/skills/fruitlab-security-review/SKILL.md.
Review [the files or the diff for session X] only for: payment verification and duplicate handling, balance and ledger correctness, access rules, exposed secrets, unvalidated input and race conditions.
List problems in order of seriousness, each with the file, why it matters in plain language, and a suggested fix. Do not rewrite code. If you find nothing in an area, say what you checked.
```

### Prompt 12: End of every session

```
Summarise this session for NOTES.md: what was done, what is half-finished, what to do next, and any decision I made that should be recorded in docs/04-policy-decisions.md or docs/02-project-brief.md.
Then run `npm run check` and tell me whether it passes. Do not commit; show me `git status` and a plain-language summary of the changes, and wait for my instruction.
```

### Prompt 13: Something went wrong

```
There is a problem: [what I saw, what I expected, the steps, and any error text with secrets removed].
First write a failing test that reproduces it if possible. Then explain the cause in plain language. Then make the smallest fix and confirm the new test and `npm run check` pass.
```

### Prompt 14: I do not understand this

```
Explain [file or function] to a non-programmer: what it does, what can go wrong, and which business rule from the documents it enforces. If you cannot tie it to a rule, say so.
```

## 5. Habits that keep the prototype safe and cheap

- Start each task with the plan prompt and approve it before code is written.
- Do not accept code you cannot follow in plain language; ask for a simpler version.
- If you hit a usage limit, commit what works, write one line in `NOTES.md`, and continue after it resets.
- Use the cheaper model for routine work, and the strongest one for reviewing payment, balance and permission code.
- Re-run `npm run check` yourself before committing.
- Keep a second AI or a human reviewer for payments and access rules before real money flows.

## 6. First-day checklist

- [ ] Project folder at the recommended location, files directly inside it
- [ ] `claude --version` works and you are logged in
- [ ] Prompt 0 answered and understood
- [ ] Prompt 1: `npm run check` passes
- [ ] Prompt 2: repository on GitHub, no secrets committed, CI green
- [ ] Private documents folder created outside the project
- [ ] Prompt 3 started once the free Supabase project exists
