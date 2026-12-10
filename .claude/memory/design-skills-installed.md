---
name: design-skills-installed
description: Six third-party design skills are installed locally in ESM .claude/skills (git-excluded); ESM UI conventions override them
metadata:
  type: project
---

On 2026-12-07 the user asked to install these design skills for ESM: frontend-design, impeccable, hallmark, ui-ux-pro-max, taste-skill and getdesign-md.

They live in `.claude/skills/` and are listed in `.git/info/exclude`, so they exist on this machine only and are not committed.

**Why:** taste-skill alone is 39 MB of assets, too much to put into the repo.

**How to apply:** Use them for critique and direction only. `docs/UI-CONVENTIONS.md`, `docs/UI-STANDARD.md` and the shared components win over their "bold aesthetic" advice. The web loop (smf01) does not have them. Do not run hallmark's `install-hook.mjs` without asking. Related: [[read-design-rules-first]]

07/12/2026 (later): also added, git-excluded — webapp-testing (anthropics/skills), 8 Superpowers skills (brainstorming, dispatching-parallel-agents, executing-plans, finishing-a-development-branch, receiving-code-review, using-git-worktrees, verification-before-completion, writing-skills) + SDD scripts/ folder; the repo's own hermes writing-plans/TDD/debugging/SDD/requesting-code-review were NOT overwritten. Context7 MCP added at local scope (~/.claude.json, not in repo). Claude-Mem and business-case not installed (see chat).
