# techContext archive: CPU-heavy timeout data points (archived 2026-11-30)

Moved verbatim from `memory-bank/techContext.md` ("Backend Stack") on 2026-11-30. Reference-only:
never auto-read. The rule they support stays live there: do not raise the per-agent ceiling on them.
"The measurement above" and "the entry above" mean that file's per-agent timeout-ceiling entry.

**A CPU-heavy counter-datum (2026-09-01) — recorded, not acted on.** Two `--profile security` runs
through the real CLI (750 and 943 diff lines) had **both LLM agents hit the ceiling**, at 247.5 s
and 264.9 s, while `secrets` finished in 5 s and `dependencies` in 0 s. `ollama ps` showed devstral
at **70%/30% CPU/GPU**. This does **not** overturn the measurement above, which was taken on GPU: it
lands in the CPU-heavy regime that measurement lists as untested, so it fills that gap rather than
reopening a settled one. **Do not raise the ceiling on it** — n=2 in one environment, and the entry
above exists to stop exactly that kind of re-derivation. What it does establish is that the
deterministic agents are unaffected, so ACR keeps useful coverage on CPU even when the LLM agents
never complete.

**The same 70/30 split reproduced in `ai-review` CI three times in a row (2026-09-26).** **n=1
environment transition, not a fix** — the correlation (CPU-heavy → near/over ceiling;
idle-then-reload → comfortably under) matches the 2026-09-01 datum closely enough to be worth
retrying a timed-out `ai-review` job once Ollama is confirmed idle (`ollama ps`) rather than
immediately reaching for `timeout-minutes` or a config change.
