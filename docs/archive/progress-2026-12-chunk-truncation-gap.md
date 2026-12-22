# Progress archive: the chunk truncation gap (archived 2026-12-22)

Moved verbatim from `memory-bank/progress.md` on 2026-12-22, when the gap was corrected; only relative
link paths changed. Reference-only: never auto-read. The correction is in `CHANGELOG.md`.

## 🔎 `chunkRunner`'s `mergeResults` still drops `truncation` entirely — OPEN (2026-09-01)

Reported by the PMB peer 2026-09-01 and **live-reproduced by them rather than read**: a diff with
one file section larger than `--max-lines`, run `--chunk --format json`, printed the truncation
warning on the console while the emitted JSON carried **no `truncation` key at all** and the run
exited **0**. So `result.truncation?.truncated` can never be true under `--chunk`, and **exit code
3 is unreachable** — the single case it exists to catch degrades silently to exit 0 with nothing in
the body or the code. Repro is cheap: a 35-line file section against `--max-lines 20`. A second,
independent trigger for the same field-drop, the `break` at `chunkRunner.ts:90`, is recorded in
[the progress archive](progress-2026-06-to-2026-11-history.md).
**Deliberately not fixed** — making exit 3 reachable changes what PMB's
`/change-review` Job 7 branches on, an operator decision, not a ride-along on a formatter change.
`context` also remains last-chunk-wins, by the same deliberate simplification. Full detail on the
now-fixed `policy`/`filteredFiles` merge and the `filteredFiles` invisibility investigation that
preceded it: [the progress archive](progress-2026-06-to-2026-11-history.md).
