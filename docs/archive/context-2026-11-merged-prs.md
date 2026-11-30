# Context archive: merged PRs and retired CI notes (archived 2026-11-30)

Moved verbatim from `memory-bank/activeContext.md` on 2026-11-30. Reference-only: never auto-read.
The reviewer-composition rule in the first paragraph stays live in `activeContext.md`. Its "Detail
for each: `progress.md`" now means
[the 2026-11 progress archive](progress-2026-11-completed-work.md).

**Merged 2026-10-23: #93, #94, #95, #96 and #92; no PR is open.** #93: calibration oracle runs
reported as unscored, not passed — full-suite `passed` totals are now one lower for identical
behavior. #95: the read-only Ollama server-log check (`calibration/ollamaLogCheck.ts`), PR 1 of the
calibration-envelope contract; PR 2 (per-trial provenance) has not started. #92: the
reviewer-composition contract, kept in `docs/architecture/reviewer-composition.md` behind a pointer
in `systemPatterns.md` — **not auto-read; open it before changing the reviewer set**. Detail for
each: `progress.md`.

- **CI `ai-review` history (runner retired 2026-11-09; applies only if `review.yml` is re-enabled):**
  it was slow, not broken — 8 consecutive runs to 2026-08-27 succeeded (6m43s–44m53s) and it hung
  once (43 min, no step 1; environment-side, `run.cmd` is interactive). It is not a required check,
  and `review.yml` `paths-ignore`s `**/*.md`.
