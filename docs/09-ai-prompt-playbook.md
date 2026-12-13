# AI Prompt Playbook

Reusable prompts for building with an AI coding tool, plus a one-week plan for choosing the tool. Replace the text in [square brackets].

## 1. Choosing the AI tool: one-week trial

Pick two candidates (for example Claude Code and Codex, or Cursor). Give both the **same** task on the same empty repository, with the same files from this pack.

**Trial task:** "Read AGENTS.md and the docs it points to. Build the subscription ledger and balance module (session 1.4) with tests for the scenarios in `06-testing-and-acceptance.md` numbers 6 to 12."

Score each tool from 1 to 5 on:

| Question | Tool A | Tool B |
|---|---|---|
| Did it ask sensible questions about undecided policies instead of guessing? | | |
| Did it write tests first, and are they readable? | | |
| Did it keep the balance calculation in one place? | | |
| Did it make the change small and reviewable? | | |
| Can it explain its code in plain language? | | |
| How quickly did it hit usage limits? | | |
| Did it handle the duplicate "Delivered" case correctly? | | |

Choose the tool that scores higher for you, not the one with the best benchmark. Keep monthly billing until the decision is final. Use the other tool, or a free tier, as a reviewer for risky code.

## 2. Kick-off prompt (start of any session)

```
Read AGENTS.md and the documents it points to. Today's task is session [number and name] from docs/03-phases-and-build-plan.md.
Before changing any code, tell me in plain language:
1. your plan in 3 to 6 steps,
2. which files you expect to change,
3. which tests you will write first,
4. any business rule that is undecided in docs/04-policy-decisions.md and that you need me to decide.
Wait for my approval.
```

## 3. Feature prompt

```
Implement [feature] following the plan we agreed.
Rules: write the tests first for money, balance and permission behaviour; keep changes small; do not refactor unrelated code; no secrets in code; validate input on the server.
When finished, list what changed, what you tested, what still needs a human check, and any assumption you made.
```

## 4. Test-first prompt for money logic

```
Write tests only (no implementation yet) for [rule, for example "a second Delivered confirmation for the same delivery must not consume a second serving"].
Explain each test in one plain sentence, and show which scenario number from docs/06-testing-and-acceptance.md it covers.
Then wait for my confirmation that the tests match the business rule.
```

## 5. Review prompt for a second AI (risky code)

```
You are reviewing code you did not write. Read AGENTS.md, docs/01-development-charter.md and the relevant skill in .claude/skills/.
Review [files or diff] only for: payment verification and duplicate handling, balance and ledger correctness, access rules, exposed secrets, unvalidated input, and race conditions.
List problems in order of seriousness, each with the file, why it matters in plain language, and a suggested fix. Do not rewrite the code. If you find nothing in an area, say what you checked.
```

## 6. Bug-fix prompt

```
There is a bug: [what I saw, what I expected, steps to repeat it, any error text without secrets].
First write a failing test that reproduces it. Then explain the cause in plain language. Then make the smallest fix. Confirm the new test and all existing tests pass.
```

## 7. Database change prompt

```
I need to change the database: [change].
Write the migration as a file I can review. Do not run it. Explain what it does to existing data, how to undo it, and how we test it on the staging copy first.
Keep ledger and payment history append-only.
```

## 8. Explain-it prompt (when you do not understand the code)

```
Explain [file or function] to a non-programmer. What does it do, what can go wrong, and which business rule from the documents does it enforce? If you cannot tie it to a rule, say so.
```

## 9. End-of-session prompt

```
Summarise this session for NOTES.md: what was done, what is half-finished, what to do next, and any decision I made that should be recorded in docs/04-policy-decisions.md or docs/02-project-brief.md.
```

## 10. Habits that save tokens

- Start a fresh session after each commit instead of continuing a very long one.
- Give the tool the file names it needs instead of asking it to search everything.
- Ask for diffs or small edits, not whole-file rewrites.
- Do not paste long documents into the chat; point to the file in the repository.
- Use the cheaper model for routine work and the strongest model for reviewing payment and balance logic.
- If you hit a usage limit, commit working changes, note where you stopped, and resume after the reset.
