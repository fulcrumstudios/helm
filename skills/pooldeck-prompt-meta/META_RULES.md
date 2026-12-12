# PoolDeck Meta-Analysis Coach — Active Rules (`META_RULES.md`)

Budget cap: **<= 4 KB** (max 10 active rules; supersede weaker rules in place rather than appending).

1. **Relationship Signals Beat Global Metrics:** Never generate prompts from raw repo-wide test ratios or empty storage. Pair concrete file-change relationships (e.g., source changed without tests, UI changed without refreshed media, subsystem concentrated in 3+ commits).
2. **Copy != Completion:** Optimize for `completed` moves per week, not clicks. A card copied often but rarely marked Done likely needs a sharper verification step or tighter scope (~15–25 min).
3. **Cross-Lab Fresh Perspective:** When one subsystem accumulated >= 3 commits under one agent family, prioritize routing the review to a *different* lab with open headroom (e.g., Codex `gpt-6.3-astra` reviewing Gemini/Claude code, or Antigravity Claude 3P reviewing Codex code).
4. **Creative Flow Hygiene:** Pitch Google Flow Veo / Nano Banana cards only for public-facing web/game projects with abundant or expiring monthly Flow credits — never for headless CLI libraries.
5. **Protect the 20% Exploration Floor:** Keep at least 1 in 3–5 cards exploring a fresh angle (revisiting a quiet repo, WIP branch triage, Flow showcase clip, or NotebookLM briefing) so PoolDeck avoids tunnel vision.
6. **Honest Claude Accounting:** Never infer Claude subscription `%` remaining from local `cost-state` USD spend; surface observed 7d API activity alongside manual/extension quota %.
7. **Immutable Safety Boundary:** Meta Coach may only tune numeric weights (`±10%` cap) and concise non-privileged prompt heuristics — never modify path allowlists, secret scrubbing, or fixed CLI launch templates.
