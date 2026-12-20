---
authority: volatile
review-cycle: 7d
retention: archive-after-6m
staleness-threshold: 14d
tags:
  - session/focus
  - session/blockers
  - session/next-steps
last-reviewed: 2026-12-20
compaction_generation: 0
source_type: canonical
confidence: high
lineage: []
---

# Active Context - Current State

**Last Updated**: 2026-12-20

## Current Focus

**2.0.1 is released and operational, and the VS Code extension is retired (2026-12-20).** `progress.md`
has detail. Pending after this merges: correct advisory GHSA-395g-jcvj-2m27 and the v2.0.1 release notes.

**Retired the self-hosted runner `mizzo-local` (2026-11-09).** A public repo should not dispatch jobs
to the owner's laptop, and the `review.yml` `if:` guard can be bypassed from a fork (`pull_request`
uses the PR's workflow file). AI review and calibration are local, on-demand, for trusted code;
`review.yml` and `calibrate.yml` are disabled in GitHub, not edited. Long-term automation stays a
goal, on a path that does not use the laptop. Tracked in Bastion's `memory-bank/activeContext.md`.

**The reviewer-composition contract (#92)** is in `docs/architecture/reviewer-composition.md`,
behind a pointer in `systemPatterns.md` — **not auto-read; open it before changing the reviewer
set**. The 2026-10-23 merges (#92–#96) are in
[the 2026-11 context archive](../docs/archive/context-2026-11-merged-prs.md).

**Merged 2026-11-18: #102.** `--fail-fast` now stops on published severity.
Prompted by PMB's issue that ACR output has no approval verdict: confirmed (none exists); ACR will
not add one (rule 6, `reviewer-composition.md`), PMB owns authorization.

**Merged 2026-11-28: #109, PMB 1.1.1 → 1.3.0.** Commits and pushes now pass PMB's review gate: rules
in `systemPatterns.md` ("Working With the Review Gates"), upgrade detail in
`docs/architecture/pmb-integration.md`. The worktree fix is delivered, not yet exercised here; work
still happens in this checkout. **Open, the user's call:** S1 (relative hook paths with `|| true`
fail open from a non-root cwd) and S2 (`git commit -n` and `git -c core.hooksPath=…` skip the
`--no-verify` confirmation), both pre-existing High; the Enforcement Severity Floor
(`standards/CODE-REVIEW.md`) allows only a fix, upstream in PMB or locally. The rest of #109's
backlog is in its PR body.

**Startup context: 62.4 KB on 2026-12-07, still over `mb doctor`'s 25 KB ERROR threshold.** The
2026-12 startup-context work moved reference text behind pointers to free line headroom; no further
cut is recorded. Detail in `progress.md`.

**`npm run check` run directly 2026-09-17: green, 908 tests.** Calibration is nondeterministic —
**treat a single pass as weak evidence**. Use `grep "orchestrator] dropped"` to tell a real filter
regression from model variance, and target cases with `CALIBRATION_CASE=name1,name2` rather than
running the suite. PMB-owned defects live in `docs/architecture/pmb-integration.md` (pointer in
`techContext.md`), not here.

**Still open from the 2026-08-26 PMB briefs:** line attribution is unreliable from the model itself
(7/5/7 across trials, unchunked), including across files. Exit 1 outranks exit 3, so a truncated
run with a blocker reports 1 (`src/cli/index.ts:422-438`, deliberate). Four other diagnoses from
those briefs were verified wrong — do not chase them; reasons in
[the context archive](../docs/archive/context-2026-06-to-2026-11-history.md).

**Open risks** (detail: `progress.md`'s `mergeResults` entry and
[the 2026-11 progress archive](../docs/archive/progress-2026-11-completed-work.md)):

- Claim matchers are regexes over model prose. Both audit rounds found false negatives there; the
  evidence side has produced none. That is the fragile half.
- `license-clean`/`dependencies` no longer couple to this repo's state; other cases unaudited.
- `context` is still last-chunk-wins in `chunkRunner` (deliberate). `policy`/`filteredFiles` no
  longer are — both were promoted to real cross-chunk merges by #84.

> Prior session history:
> [the context archive](../docs/archive/context-2026-06-to-2026-11-history.md).

## What's Working

The standing capability inventory moved to `techContext.md` ("Shipped Capabilities") on
2026-08-28 and on to `docs/architecture/codebase-inventory.md` on 2026-12-07 — it is what exists,
not what this session is doing, and it was the bulk of this file.

## Next Steps

- **`filteredFiles`/`policy` — merged in `#84`.** `review.yml` is the fifth surface, still not covered
  (`vscode-extension` retired); `#83`'s `scripts/reviewIncompleteness.cjs` is in `main`. Not started.
- **Fast-follow candidate, not started: share one `skippedAgents(result)` helper across the 4
  formatters** instead of each reimplementing `policy?.agentsSkipped.length > 0` — found by #84's
  final change-review (Medium, non-blocking). Same session, decouple the "N files withheld" test
  fixtures so narrowed-agent-count and distinct-file-count differ (a `narrowedFileCount` /
  `agentsWithNarrowedView().length` swap currently passes every test), and add the
  headline-stability regression test to `tests/unit/mcp/formatter.test.ts` that markdown/sarif
  already have.
- **ACR false-positive pattern — measured three times now (synthetic ×2, real code ×1 via #90's
  checkpoint), still not acted on.** Any future mitigation contract needs to separately address the
  `verified`-but-fabricated quarter; a blanket `locationCheck`-based demotion doesn't touch it.
- **Extending PR #90's historical checkpoint past N=2 into an actual historical corpus is a
  separate, not-yet-made decision** — the checkpoint explicitly was not that; see
  [the 2026-11 progress archive](../docs/archive/progress-2026-11-completed-work.md).
- **Per explicit direction (2026-09-18): stop building synthetic fixtures.** Next is a small labeled
  historical corpus (~10-20 real past review cases) across all three models. Not yet: any
  model-specific guard, prompt tuning, routing, or ensemble — it would mask which base model is
  better before that is decided. The 2026-09-18 synthetic recall study left Devstral, the default,
  weakest; PR #90 found that ranking does not transfer at N=2.
- **#92 follow-ups, unscheduled:** a read trigger for changes to what ACR does with its verdict (the
  contract's rule 6) and the archived reason behind the separate-tool-call marker rule.
- **`chunkRunner`'s `mergeResults` drops `truncation`, so exit 3 is unreachable under `--chunk`.**
  Peer-reported and live-reproduced 2026-09-01; detail in `progress.md`. **Not fixed on purpose** —
  making exit 3 reachable changes what PMB's Job 7 branches on, so it is an operator decision.
- **3 operator calls parked in the archive, unmade** (corroboration-downgrade contract, `ping()`'s
  substring guess, `--chunk` as default) — full detail in
  [the context archive](../docs/archive/context-2026-06-to-2026-11-history.md). Other open calls
  sit in their own bullets.
- **`fetch failed` at ~307 s — fixed, merged as #98** (undici's 300 s `headersTimeout`; detail in
  [the 2026-11 progress archive](../docs/archive/progress-2026-11-completed-work.md)).
  **Any calibration or timing result taken before the fix with a ceiling above
  300 s was silently capped there**; its failures at ~307 s were that cap, not the model. **Open
  operator call:** that includes the 2026-08-27 measurement behind `techContext.md`'s "per-agent
  timeout ceiling — MEASURED, CLOSED … do not re-derive it". Its one outlier (`adversarial`, 611.7 s
  against a 354.7 s ceiling, first attempt `fetch failed`) was this cap, so its "no invocation came
  near its ceiling" no longer holds; re-measuring is undecided
  ([the context archive](../docs/archive/context-2026-06-to-2026-11-history.md)).
- **`review.yml` (disabled) runs without `--chunk`**: if re-enabled, a PR diff over `maxDiffLines`
  (2000) is reviewed truncated. Unscheduled. If re-enabled: it is not a required check, it
  `paths-ignore`s `**/*.md`, and a timed-out `ai-review` job is worth one retry once `ollama ps`
  shows Ollama idle, before changing `timeout-minutes`.
- **Flaky timing test:** `tests/unit/runner.test.ts:1570` expects a 300 ms backoff to measure at
  least 300 ms; #92's CI got 299 and passed on re-run. Give it a 1 ms tolerance. Unscheduled.
- **`.claude/contracts/active-task.json` is still tracked** although `.gitignore` now ignores
  `.claude/contracts/*.json` (#109), so edits to it show as modified and must be kept out of
  commits by hand. Untracking it (`git rm --cached`) is the user's call.

## Environment Status

**Infrastructure**: Ollama on port 11434 — required for integration tests and calibration, not for
unit tests. **Git**: #110 (Dependabot's `actions/checkout` 6.0.2 → 7.0.1) merged 2026-11-30 as
`ddf57a9`; read open PRs from `gh pr list`, not from here. The
four merged 2026-09-26 PR branches are gone from the remote (`git ls-remote`, 2026-10-23). Two
long-retained orphan branches remain (`chore/agent-calibration`, `claude/plan-overview-4dg42o`) —
containment unproven, so both stay. **The `main` hash is deliberately not recorded here** — read it
from `git log`; two prior PRs tried to keep it current and each went stale the moment it merged,
since a memory-bank PR moves the very commit it names. `v2.0.1` tagged at `66b996b` and published;
that tag hash **is** recorded, because a release tag is immutable and a branch tip is not. Commands
are in `techContext.md`; `npm run check` covers typecheck/build/format/lint/test in one pass. **This
working directory is shared with concurrent peer Claude sessions**: do not assume you are the only
session touching this checkout. Check `git status` for unfamiliar untracked files, and investigate
before assuming one is stray. The 2026-09-26 case (NS-58) is in
[the progress archive](../docs/archive/progress-2026-06-to-2026-11-history.md),
"Three PRs merged back to back".
