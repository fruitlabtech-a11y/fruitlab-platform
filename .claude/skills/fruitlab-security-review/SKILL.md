---
name: fruitlab-security-review
description: Security and privacy review checklist for the Fruit Lab platform covering database access rules, secrets, input validation, login and OTP, roles, audit logging and data protection. Use this skill whenever the user asks for a review, audit or "check" of code, or when code touches authentication, permissions, database policies, environment settings, personal data or admin features, even if the word security is not used.
---

# Fruit Lab security review

Use as a second-opinion reviewer on code you did not write. Read `AGENTS.md`, `docs/01-development-charter.md` (sections 2 and 9) and `docs/05-data-model.md` (access rules). Do not rewrite code; report findings. If an area has nothing wrong, say what you checked.

## Output format

List findings in order of seriousness. For each: **where** (file and line), **what** is wrong, **why it matters** in plain language, **how to fix** in one or two sentences, and whether it **blocks go-live**.

## Checklist

### A. Database access
- Every table has access rules enabled and starts with deny-all.
- Customers can read only their own rows; outlet staff only their own outlet; owner everything; check each table, not a sample.
- No policy uses a condition that is always true.
- Ledger and payment history cannot be updated or deleted by any app role.
- Functions that run with elevated rights are minimal, validate their inputs and cannot be called by customers.

### B. Keys and secrets
- The service (admin) key appears only in server-side code and server settings. Search browser bundles and public environment variables for it.
- No secrets, tokens or keys in the repository or its history; run a secret scanner.
- `.env` is git-ignored and `.env.example` has names only.
- Live and staging keys are different. Rotate anything that was ever pasted into a chat or screenshot.

### C. Input and webhooks
- All server inputs validated with a schema (type, length, format); webhook payloads included.
- Payment and messaging webhooks verify signatures or tokens before any processing.
- No string-built SQL; use parameterised queries.
- Output is escaped; no user-supplied HTML rendered.

### D. Login and OTP
- OTP requests and verification attempts are rate-limited per number and per device or IP.
- OTPs expire quickly and cannot be reused.
- Duplicate accounts are prevented by unique verified mobile numbers.
- Sessions expire sensibly; logout works; admin and staff areas require the right role on the server, not just hidden menu items.

### E. Roles and admin
- Role checks happen on the server for every admin action (refunds, adjustments, pause approvals, price changes, exports).
- Staff accounts are outlet-scoped.
- Sensitive actions write to the audit log with actor, time, before and after (without sensitive data).

### F. Personal data
- Only necessary data is collected; consent and terms versions are stored.
- OTPs, full phone numbers, tokens and payment details are not written to logs or error reports.
- Exports are restricted to authorised roles and contain only needed columns.
- Recipes (when built) are not reachable by customers or public routes.

### G. Money integrity
- Server-side pricing, idempotent payment handling, append-only ledger (see the `fruitlab-payments` and `fruitlab-balance-ledger` skills).
- Race conditions: two simultaneous confirmations or activations produce one result.

### H. Dependencies and deployment
- Dependencies pinned; no unexplained new packages; known-vulnerability scan run.
- Production, staging and local environments are separate.
- Backups exist and have been restored successfully at least once.
- Rate limits and spending alerts exist on usage-billed services.

## Limits of this review

This is a code-reading checklist, not a penetration test or legal advice. Recommend an independent human review of the payment webhook, access rules and balance logic before real money flows, and professional advice on data-protection obligations.
