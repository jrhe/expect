---
"expect-cli": patch
---

Rename `README.md` to `SKILL.md` when copying the expect skill into each agent's skill directory. The skill source on GitHub uses `README.md` (so the website's llms.txt route can serve it), but Claude Code, Codex, GitHub Copilot, Gemini CLI, and Cursor all look for `SKILL.md`. Without the rename, `expect init` failed with `copied skill is missing SKILL.md` for every agent. Fixes #102.
