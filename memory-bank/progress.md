---
authority: accumulating
review-cycle: 30d
retention: archive-after-6m
staleness-threshold: 90d
tags:
  - work/completed
  - work/in-progress
  - work/backlog
last-reviewed: 2026-12-22
compaction_generation: 0
source_type: canonical
confidence: high
lineage: []
---

# Progress Tracker

**Last Updated**: 2026-12-22

> Older completed work lives in
> [the progress archive](../docs/archive/progress-2026-06-to-2026-11-history.md) and
> [the 2026-11 progress archive](../docs/archive/progress-2026-11-completed-work.md).

## 🔄 2.0.2 prepared: diff sections and file names are read more strictly (2026-12-22)

Two readers in `src/core/diffSplit.ts` with opposite jobs; do not merge them. `readNames` lists generously the files a
part of a diff may be about, for findings and tools. `readOwnText` alone decides what an exclude rule may remove, only
text proven to belong to the file, and returns the rest. An agent is skipped only if that leaves nothing
(`hasContent`), never because of a list of names. For `--diff <file>`, `limitExclusions` in `src/cli/index.ts`
switches the built-in excludes off: ACR did not read that diff from git and excludes nothing on its own.
`normalizeHeaders` runs only in `applyIgnoreFilter` and must be safe to run twice, because `--chunk` does.
`extractTouchedPaths` lists what a finding may name; `extractChangedFiles` lists only files a tool can open.
**Limits:** gitleaks `used` still does not prove that every changed file was scanned. `filteredFiles` can miss a file
that one patch of a packet excludes and another keeps. Comments in `orchestrator.ts` still name `extractChangedFiles` as
the source of its file list. Exclusions on a `--diff` file have accepted exceptions: README, "Limits of exclusions on a
`--diff` file". They were accepted by the owner as limits; they are not proof that the rule holds.
**Next, each separately authorized:** push, merge, tag, publish, operational install.

## ✅ Partial `--chunk` reviews say so (2026-12-22)

`mergeResults` dropped `truncation`, so a `--chunk` run with a cut file section looked complete and could exit 0.
It now carries whole-diff line counts and exits 3 unless 2 or 1 applies; every report format already read the field.
Parked since 2026-09-01 because PMB branches on exit 3; PMB's row 3 has since been corrected to fit. Consumer
effects: `CHANGELOG.md`; history: [the archived entry](../docs/archive/progress-2026-12-chunk-truncation-gap.md).
Merged as #136 (`eee6c16`); to be released in 2.0.2, so the installed 2.0.1 still has the gap. The runner counts the newline that ends a file
section as a line. So for every cut section that ends in one, its stderr line counts one more than the `--chunk`
summary and the report. A section of exactly `--max-lines` lines is called cut there, and exits 3 without `--chunk`.

The same change carries two owner decisions of 2026-12-22: the rewritten `projectbrief.md` (independent,
risk-appropriate assurance: intended, not yet delivered) and the closeout after a merge
(`docs/architecture/git-workflow-lessons.md`). The handoff-rule alignment before it merged as #135 (`80a28c7`).

**Gaps against the new brief, with the owner's dispositions of 2026-12-22; none started:**

- **Model findings can still fail a run (T1b).** A later narrow rebuild must establish genuine tool provenance,
  that the finding applies to the candidate, and that the tool ran properly. A tool label alone is not enough.
- **Every run needs Ollama,** also for checks that use only tools. Deferred.
- **The report does not identify the diff it is about.** Deferred; the README says so.
- **Nothing judges the evidence as a whole.** This stays an intended capability of ACR and is not handed to PMB
  or to the person for good.
- **Accessibility is not examined.** The README says so; stating the limit is preferred to adding an agent.

## ✅ VS Code extension retired (2026-12-20)

Owner's decision after the 2.0.1 release: it was never on the Marketplace, Open VSX or a release, no local
install or consumer existed, and both its forms are affected (the committed `.vsix` bundled ACR 1.1.0, a source
build 1.15.0). `vscode-extension/`, `test:extension` and the release workflow's extension step are removed;
history and old release archives keep them. Shared code was untouched: the extension imported nothing from
`src/` and nothing imported it. Merged as #134 (`d5e5461`); the advisory and the v2.0.1 release notes were then
corrected: the `.vsix` is in the tags of v1.2.0-v2.0.1, the source in v0.4.0-v2.0.1.

## ✅ Release 2.0.1 published and accepted (2026-12-20): security patch for 2.0.0

Tag `v2.0.1` at `66b996b` (#133); npm `latest`, package byte-identical to the reviewed candidate, provenance
naming the tag and commit. Advisory GHSA-395g-jcvj-2m27, High (CVSS 3.1 7.8); every version below 2.0.1
(0.3.0-2.0.0, 25) deprecated by the owner. Accepted 2026-12-20 as the operational install: npm global with
`--ignore-scripts`, then `/ai-review` copied by hand (npm 12 blocks install scripts; check the command file's
hash, not the install). The pre-push evidence gate admits an approving whole-branch record only in a
record-only commit right after the reviewed head; the first push was refused for that and the branch rebuilt.

A reviewed project could choose programs that ACR, or npm audit, starts: `CHANGELOG.md`, 2.0.1. Based on
2.0.0 alone, so nothing else from later work is in it; the same correction exists on the branch of the next
major version, which must be brought together with this one. Only here, because 2.x reviews a subfolder of a
repository and the next version refuses to: `repositoryOf` in `src/utils/toolPath.ts`, and in `runGit` the
`safe.bareRepository` setting, with git 2.38 as the minimum (the owner's decision, 2026-12-17: no support for
older versions). Also only here: `/ai-review` without its build step.

## ✅ Release 2.0.0 published (2026-12-14), operational 2026-12-15 until 2.0.1

First release since 1.15.0; contents and consumer effects are in `CHANGELOG.md`. Major because
`undici` 7 needs Node 20.18.1, which `^1` ranges would otherwise deliver to Node 18 users. npm has it
from the tag; the operational ACR has been the npm package since 2026-12-15, never `npm link`. **Open:** the
lockfile's production advisories (on 2026-12-14 fresh npm installs resolved past them; this checkout does not).

## ✅ Genuine npm-audit findings no longer discarded (2026-12-13): merged as #131 (`d6608f5`)

Stacked on T1a because it trusts `source`. `deduplicate()` keeps npm-audit findings that share a
file and line with a higher-priority agent's; `filterNonexistentFiles` keeps an npm-audit finding on
`package.json` when the root `package-lock.json` changed (not a general tool exemption); and
`chunkRunner.ts` publishes an audit finding repeated by several chunks once, before the cap. The
first `/code-review` round returned Request Changes for those repeats. Consumer effects:
`CHANGELOG.md`. The installed tool and npm users get this only after a separately approved build and
release. **Open, separately scoped:** a chunk's own finding cap runs before the merge, which cannot
recover what it removed; the cap can still drop tool findings; same-rule gitleaks
findings on one line still collapse to one.

## ✅ T1a: LLM finding provenance assigned by code (2026-12-12): merged as #131 (`d6608f5`)

`validateAndNormalizeFindings` (`src/core/parsing.ts`) now always sets `source: 'llm'`. It used to
keep the model's own label, so a finding claiming `gitleaks` or `npm-audit` skipped the checks
`DETERMINISTIC_SOURCES` exempts real tool output from. Prompts still ask for a label; it is ignored.
Consumer effects: `CHANGELOG.md`. **Open, separately scoped:** T1b (blocking authority, fail-fast,
aggregation, applicability and reporting, including model-supplied `blocking` and
`corroboratingAgents`); and a candidate fix, read from the code and not yet reproduced: when
gitleaks scans some files and fails on others, `SecretsAgent.run()` discards the findings it already
has and returns only the LLM's. That one needs a deterministic reproduction and its own approval.

## ✅ Git binary patches omitted from prompts (2026-12-10): merged as #130 (`124a8ed`)

`src/core/diffSplit.ts` replaces recognised `GIT binary patch` data with one line before the
`--max-lines` limit and the chunk split, and `--chunk` no longer claims full coverage. Detection
limits and consumer effects: `CHANGELOG.md`.

## ✅ "Agent Thinking Config" corrected (2026-12-07): merged as #126 (`b79c19b`)

`techContext.md`'s paragraph described the model-name guess #80 replaced. It now describes the
`/api/show` capability probe, says default `devstral` lists no `thinking` so default runs send none,
and names `testGen`'s `think: false` as unreconciled with the rule. Documentation only;
`techContext.md` 198 → 199 lines (`memory-bank-size.yml` warns above 200). **Open:** #126's PR
records (merged as #127); `testGen.ts:66` passes `think: false` against `systemPatterns.md`'s
"Use `think: false` for agents" (Never Do This), and `OllamaProvider.chat()` drops a false `think` from the request, so
Ollama's own default applies and the opt-out may not take effect: fix the code or record an
exception; separately, `calibration/responseTruncationDiagnostic.ts` still gates `think` on the
old `qwen`/`deepseek-r1` name check.

## ✅ `techContext.md` inventory behind a pointer (2026-12-07): merged as #124 (`5590c15`)

PR 3, the last of the startup-context work. "Key Source Files", "Plan & Spec Documents" and
"Shipped Capabilities" moved to `docs/architecture/codebase-inventory.md` word for word except one
heading level and four stale lines corrected on the way: the `runner.ts` timeout row, the CLI flag
list (now `README.md`'s Usage table), a dead "Verified state" pointer, and "`main` and npm are in
sync", which was false. The open VS Code distribution call stays in `techContext.md`.
`techContext.md` 238 → 198 lines; startup context 62.4 KB (`mb doctor`), still over its 25 KB
ERROR threshold, and no further cut is recorded. **Open:** #124's PR records (merged as #125);
`main` has unreleased fixes since `v1.15.0` (`git log v1.15.0..main -- src`), and releasing is the
owner's call; the stale "Agent Thinking Config" was corrected by #126.

## ✅ ACR raster logo (2026-12-06): merged as #122 (`5c50601`)

`README.md` shows the owner-approved raster logo (`assets/branding/logo-original.png`),
`emblem-crop-960.png` is added, and `icon-128.png` is replaced with the approved export; #106's
vector adaptations stay, marked superseded, in `assets/branding/README.md`. Documentation and media
only. ACR is not counted as coverage in its reviews: not run in `/code-review`, killed by the
low-memory reaper in `/change-review`. **Open:** the GitHub social preview was not set on
2026-12-05; a raster-matched one is a follow-up.

## ✅ `systemPatterns.md` lessons behind a pointer (2026-12-06): merged as #121 (`8efda79`)

PR 2 of the startup-context work. The "Stacked PRs, and Fields That Must Reach Every Formatter"
section moved word for word, except the heading level and two link paths, to
`docs/architecture/git-workflow-lessons.md`; `systemPatterns.md` keeps a pointer saying when to read
it, and its "archive, never compress" bullet stays as a "Never Do This" entry. `systemPatterns.md`
293 → 257 lines (CI cap 300, README target 100-180); startup context 65.7 KB (`mb doctor`).
**Open:** #121's PR records (merged as #123); PR 3 merged as #124.

## ✅ Project `CLAUDE.md` trim (2026-12-05): merged as #119 (`a29bdfe`)

PR 1 of the startup-context work. Token Budget now points at the global `~/.claude/CLAUDE.md`
and the settings keys instead of copying them, and compaction recovery re-reads the five listed
files. `CLAUDE.md` 176 → 156 lines, 10,707 → 9,871 bytes; startup context 67.9 KB. **Open:**
#119's PR records; PR 2 merged as #121.

## ✅ Review-gate lesson and stamping corrections (2026-12-03): merged as #117 (`386c6b0`)

`systemPatterns.md` 297 → 293 lines, bytes essentially unchanged (19,035 → 18,966), so the
startup context budget is untouched: Mutation Proof folded into "Falsify Before You Trust It",
exact duplicates removed, the Approve-completion review-gate rule added, and the "never stamped"
claims corrected there and in `docs/architecture/pmb-integration.md`. Integrity status is no longer
tracked here: every memory-bank merge leaves `mb verify-integrity` due, and the pre-push check
reports the mismatch. **Open** (#117's PR records): keep the per-PR stamp list in one place
(`systemPatterns.md` and `docs/architecture/pmb-integration.md` both carry it); note the
same-fingerprint case in `systemPatterns.md`'s non-Approve sentence; bump `systemPatterns.md`'s
body "Last Updated"; say in `docs/review-log/README.md` that superseded Approve completions cannot
be committed. #121 settled the size call as headroom under the 300 cap; the file is still above
the README's 100-180 target.

## ✅ Finished history moved out of the live files (2026-11-30): merged as #114 (`8493066`)

History-only trim: startup context 90,498 → 68,808 bytes (`mb doctor` 67.2 KB), still over 25 KB;
going further means moving `systemPatterns.md` lessons or trimming `CLAUDE.md`, not started. What
moved: "Archived 2026-11-30" below. **Lesson:** #114 had to be recut; the rule is the "Of
`/code-review` Approve completions, commit only the final round's" bullet in `systemPatterns.md`'s
review-gate section.

## ✅ History archive moved to `docs/archive/` (2026-11-30): merged as #112 (`f9e43af`)

`mb doctor` and `memory-bank-size.yml` count every `.md` under `memory-bank/`, so the four running
histories (287,932 bytes) counted as startup context. #112 left startup context (the live files
and `CLAUDE.md`) at 89,328 bytes, still over PMB's 25 KB ERROR threshold; a history-only trim of
the live files followed on 2026-11-30 ("Archived 2026-11-30" below). The histories are frozen
under dated names (`docs/archive/README.md`). #112's
`/change-review` ACR run exited 1 with 4 of 9 chunks truncated in stderr and no `truncation` in the
merged JSON — a live case of the gap corrected on 2026-12-22. **Open** (#112's PR records): report
PMB's recursive `find memory-bank`; CI's pointer check skips `docs/archive/`;
`docs/review-log/README.md` cites an undelivered `scripts/ci-review-containment-check.sh`.

## ✅ PMB 1.1.1 → 1.3.0 (2026-11-28): merged as #109 (`4ae5b61`)

`mb upgrade` from an isolated clone of PMB `main` (`c9859c8`), then re-installed from `63a8542`,
whose sync-merge acceptance was needed to push past the GitHub "Update branch" merge on the branch.
Delivers the commit/push review gate (rules: `systemPatterns.md`), the worktree fix and the
`settings.json` permissions merge. `.prettierignore` skips PMB-delivered Markdown and
`docs/review-log/`. The first pass (PMB `b6ca0aa`) shipped `.githooks/pre-commit` calling
undelivered scripts, so every commit in this checkout failed 2026-11-19 → PMB #190. **Open:** S1/S2
(user's call; see `activeContext.md`), plus the backlog in #109's PR body: gate-script tests,
`HOOKS-GUIDE.md`/`CONTRACTS-GUIDE.md`/`CLAUDE.md` still describe the raw-hash marker,
`memory-bank-size.yml` counts every `memory-bank/` subfolder (see #112), reports to PMB.

## 📦 Archived 2026-11-30

Moved verbatim to
[the 2026-11 progress archive](../docs/archive/progress-2026-11-completed-work.md), under these
headings:

- ✅ `--fail-fast` stops on published severity (2026-11-18): merged as #102 (`81dce80`)
- ✅ `techContext.md` first archive pass (2026-10-23): 155 lines moved out of 399
- ✅ `fetch failed` fixed — merged as #98 (`2aa8c0b`, 2026-10-24): undici's 300 s cap removed
- ✅ PR #92 merged (2026-10-23): reviewer-composition contract, kept in docs
- ✅ PR #95 merged (2026-10-23): read-only Ollama server-log check
- ✅ Oracle log is now formatted at write time; NS-58 reference filed (2026-10-23)
- ✅ PR #93 merged (2026-10-23): calibration oracle runs are unscored, not passed
- 🔎 Historical checkpoint (PR #90): the synthetic ranking does not transfer at N=2 (2026-09-21)
- 🔧 Timeout plumbing bug (2026-09-19): fixed, merged as #88 — archived
- 🔎 Recall measurement: a real precision-recall-runtime frontier, no winner (2026-09-18)

## 📌 Still live from archived entries

- **#95: PR 2 of the calibration-envelope contract (per-trial provenance in
  `calibrate.ts`/`ollamaProvider.ts`) has not started.** Its checkpoint comes first: a deliberately
  created queue wait MUST be classified queue-bound by `calibration/ollamaLogCheck.ts`, or stop and
  report before PR 2 (announce the live check to the PMB session first). Deferred items are listed
  in #95's PR description.
- **Still needs `npm run format`:** hand-saved output, CLI `--out` captures, `active-task.json`,
  plan docs. #96 formats only the oracle log.
- **Since #93, a full-suite calibration `passed` total is one lower** than before for identical
  model behavior.
- **`tsconfig.json` covers only `src/**`,** so CI's typecheck never sees `calibration/`; typecheck
  it standalone.
- **`calibrate.ts`'s own call site has no test coverage (#88):** an edit that drops its
  `AbortSignal.timeout(agentTimeoutMs)` argument would bring back the ~300 s ceiling unnoticed.
  Every calibration batch before #88 ran under that ceiling.
- **`lizard` attribution is not reliable provenance on its own (#90):** the tool can run while the
  number attached to it did not come from it.

## ✅ Two shipped invariants worth not re-deriving

Moved here from `activeContext.md` on 2026-08-31: shipped behaviour is what this file is for, and
holding it in the volatile file was costing the headroom that file most needs.

- **The evidence-location check (v1.14.0) flags — never corrects or drops** — a finding whose quoted
  evidence is not at its cited `file:line`, on all four **formatters** — which is four of the SIX
  surfaces that render a verdict. Verified 2026-08-31: `locationCheck` and `toolAvailability` each
  appear in all four formatters and **zero times** in `.github/workflows/review.yml` or
  `vscode-extension/src/` (retired 2026-12-20). So a misplaced-evidence finding is flagged on four surfaces and silently
  unflagged on the PR comment, which is the most-read of them. Not fixed; recorded because the
  six-surface rule in `systemPatterns.md` makes it visible for the first time.
- **Four hallucination classes have deterministic backstops rather than prompt wording**, because
  prompt-only fixes were measured across three agents and failed every time. Detail in
  [the progress archive](../docs/archive/progress-2026-06-to-2026-11-history.md).

> The `earlyExit` invisibility investigation (2026-08-31) that preceded its fix (PR #83) is archived
> in [the progress archive](../docs/archive/progress-2026-06-to-2026-11-history.md), along with
> completed work through 2026-08-28 (PMB corrections, #77/#78, the four "known, not fixed"
> follow-ups, and the 2026-08-28 session close).

## 📊 Metrics

### Test Coverage

- **Unit Tests**: 839 passing across 47 test files, verified 2026-08-31 (run `npm test` for current
  count — this line has been stale twice, so trust the command over it)
- **Integration Tests**: 1 file, 5 tests — skip without INTEGRATION=1, run with live Ollama

### Implementation Progress

- **Tasks complete**: 16 / 16 (100%) ✅ + Phase 2 (8 tasks) ✅ + v0.8.0 (5 new agents) ✅
- **Agents implemented**: 17 / 17 (16 specialists + orchestrator) ✅
- **TypeScript errors**: 0
- **GitHub**: https://github.com/unyieldingclaw-dev/ai-code-review-agent

## 🎯 Milestones and 📈 Version History

Moved verbatim on 2026-11-30 to
[the progress reference sections](../docs/archive/progress-reference-sections-2026-11-30.md):
Phases 1-3 (2026-06-04 to 2026-06-06) and versions 0.1.0 to 1.15.0. `CHANGELOG.md` is
authoritative per version.
