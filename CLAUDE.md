# CLAUDE.md

@AGENTS.md

Claude Code: the standing instructions are in AGENTS.md (imported above). Read them and the documents they point to before starting any task. The skills in `.claude/skills/` apply whenever you touch balances, payments, security, migration, messaging or releases.

Extra rules for Claude Code sessions:
- Work on one build session at a time and start by giving a short plan; wait for approval before changing code.
- Never open, print or paste the contents of `.env`, `.env.local` or any key. To check settings, print only the variable NAMES.
- Never run commands against a production system. Staging and local only until the owner says otherwise.
- Ask before any command that installs software, pushes to GitHub, or changes a database.
- When finished, update NOTES.md with where you stopped and what is next.
