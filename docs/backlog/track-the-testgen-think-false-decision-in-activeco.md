---
status: open
created: 2026-12-07
last-reviewed: 2026-12-07
staleness-threshold: 90d
related_plan: null
---

# Track the testGen think:false decision in activeContext.md

`src/core/agents/testGen.ts` passes `{ think: false, signal }` to `provider.chat()`. That breaks
`memory-bank/projectbrief.md`'s "All 9 specialist agents use `think: true`" and the "Use
`think: false` for agents" item under `systemPatterns.md`'s "Never Do This". `OllamaProvider`
also drops a false `think` from the request, so the opt-out may not take effect.

The conflict is recorded in `progress.md` (the Open list of the "\"Agent Thinking Config\"
corrected ... #126" entry) and in `techContext.md`'s "Agent Thinking Config" section, as
"unreconciled". `activeContext.md` does not mention it, so the decision is not among the next
steps. Add it there: fix the code, or record an exception.

Source: finding OPP2-2 of the /code-review in
`docs/review-log/2026-12-07-39fa854-code-review.md` (the #126 record PR, #127).
