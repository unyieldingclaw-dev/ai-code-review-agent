---
authority: stable
review-cycle: 90d
retention: permanent
staleness-threshold: 180d
tags:
  - architecture/decisions
  - patterns/code
  - anti-patterns
last-reviewed: 2026-09-26
compaction_generation: 0
source_type: canonical
confidence: high
lineage: []
---

# System Patterns & Architecture Decisions

**Last Updated**: 2026-11-28

## Architecture Patterns

### Agent Swarm

**Decision**: One abstract `BaseAgent`, a set of concrete specialist subclasses (`testGen` is
opt-in), one `Orchestrator`, driven by `SwarmRunner`. The canonical list is
`DEFAULT_CONFIG.agents` — read it there, never from a copy here.

**Rationale**: each specialist sees only the diff and its own system prompt, so they do not read
each other's findings; the `Orchestrator` deduplicates and cross-references afterwards. **The
independence that buys is weaker than it looks and is under measurement** — every specialist is
the same model behind a different prompt, so their errors correlate far more than separate
reviewers' would. See the open corroboration contract before relying on agreement between them.

### Reviewer Composition, Routing, and Lifecycle (2026-10-15)

This contract governs the reviewer set and how its output is combined: utilities vs orchestrator,
deliberate overlap, orthogonal axes, trust by replay, the reviewer lifecycle, the decision
boundary, and the routing-collision audit. **Read it before adding, changing or retiring a reviewer
or its prompt, adding a policy or filter, or changing the orchestrator's fan-in:**
[`docs/architecture/reviewer-composition.md`](../docs/architecture/reviewer-composition.md).

### Sequential Execution

**Decision**: Agents run one-at-a-time by default. `--parallel` is available as an explicit,
off-by-default opt-in for hardware that's been verified to benefit from it.

**Rationale**: Ollama serializes `devstral:latest` inference on this hardware — measured, not
assumed.

Load-bearing premise: no Anthropic/Claude integration, so every run is local inference and there is
no token-cost pressure to trade reliability for a hardware-dependent speedup. `--parallel` stays
available for setups verified to benefit. Measurements:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

### Option B — Coexistence with PMB `/code-review`

`/ai-review` is a separate slash command that does **not** replace `/code-review`: PMB's spawns
cloud subagents, ours is local-only. Different tradeoffs; keep both. Final — see **Never Do This**.

## Code Patterns

### BaseAgent — 4-Stage JSON Parse (2026-07-25)

LLMs produce messy output, so `BaseAgent.parseFindings` degrades through four stages: whole-response
parse, wrapped-object parse, balanced-bracket extraction, then truncation recovery that salvages
whatever complete `{...}` objects exist even if no enclosing array ever closed. Stage mechanics and
the two shared `src/core/parsing.ts` helpers:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

The rules that govern the behaviour are what matter here, and they are not optional.

Every stage's recovered/parsed items still go through the same schema validation
(`validateAndNormalizeFindings`) before being accepted. **Never** silently resolve to "0
findings, clean run" on a response that didn't actually parse — if nothing recoverable passes
validation, throw `ParseFailureError` (see `AgentStatus`/exit-code-2 reporting above). A
trivially-parseable-but-empty response (e.g. `"{}"` for `BaseAgent`'s array-shaped schema) must
still throw, not be treated as a successful zero-finding recovery — validate before checking
`recovered.length > 0`, not after.

All JSON-emitting agents (`BaseAgent` subclasses, `CoverageAnalystAgent`) also request Ollama's
`format: 'json'` grammar-constrained decoding. This guarantees syntactic JSON validity but does
**not** extend the model's generation budget — calibration testing found it actually _increases_
truncation frequency on `devstral:latest` (1/16 → 11/16 cases in one run), which is precisely why
stage 4 exists and why every `format:'json'` call site needs equivalent recovery. Not applied to
`TestGenAgent`, which intentionally outputs raw test code, not JSON.

### OllamaProvider — Think-Tag Stripping

`devstral` emits `<think>...</think>` blocks before the JSON answer. Strip these before any
parse attempt.

## Data Flow

`ai-review` on a diff → `SwarmRunner` pings Ollama (fail fast) → each specialist gets the diff plus
its own system prompt → `OllamaProvider`, think-tag strip, 4-stage parse → `Orchestrator` dedups,
caps, escalates cross-references → renderers (all six — see the formatter rule below).

## Git & Version Control

Conventional commits (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `style`). `main` is the
default branch and the target for every PR; all work lands via PR, squash-merged.

### Working With the Review Gates (learned 2026-08-19, rewritten for PMB 1.3.0 2026-11-28)

Since PMB 1.3.0 (#109) the `PreToolUse` hook classifies the command text with a parser
(`_review-gate-classify.*`) and only **peeks** at the marker; the native Git hooks
(`pre-commit-check.*`, `pre-push-check.*`) consume it, after every blocking check passes. The parser
still reads some mentions of a gated verb as the command itself, including bare words and any
heredoc line that starts with one, even in a heredoc inside `"$(…)"`. A phrase wholly inside one
pair of quotes usually is not; the list is not exhaustive, so do not rely on the edge cases. The
pre-1.3.0 substring matcher:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

- **Keep the literal gated verbs out of command text.** A mention the parser reads as the command
  is denied or checked for a marker. Write the text to a file and run the file. Commit messages
  go in a file passed with `-F`, never inline.
- **A stale PR branch is updated with `gh pr update-branch`, never a rebase.** Force-push is
  hard-blocked here, so rebasing an already-pushed branch is a dead end. Merging `main` in
  locally also works.
- **Write the marker in a separate tool call from the gated command.**
- A tag-only push of a commit already in `origin/main` needs no marker when the classifier
  matches its `TAG_PUSH` shape (rationale in the header comment of `review-reminders.sh`).
- **The two markers are not interchangeable.** `.claude/.code-review-ok` (from `/code-review`,
  gates the commit) holds `v2 commit <parent> <patch-sha256>`; `.claude/.change-review-ok` (from
  `/change-review`, gates the push) holds `v2 push <base> <diff-sha256> <content-digest>`. Each is
  written only after the user's chat message names the review's exact manifest, fingerprint and
  result hashes; each review leaves records in `docs/review-log/`. The push review runs **after**
  the last content commit, and its records go in an evidence-only commit (records alone).
- **A GitHub "Update branch" sync merge is accepted** only when
  `_review-evidence-check.py sync-merge` proves it adds nothing beyond a clean merge of the base;
  it needs git >= 2.40. Before the push, `review-evidence-check.sh contain origin/main HEAD` must
  report every content commit and the final fingerprint covered.
- **A marker survives a gated command that a blocking check refused**, since consumption happens
  last; one consumed by a command that then fails (a network error on push) is gone.
- **Do not patch these scripts here.** `review-reminders*`, `pre-commit-check*`, `pre-push-check*`,
  `_review-gate-*`, `*review-evidence-check*`, `dangerous-commands*`, `check-contract*` and
  `update-reviewed*` are `TEMPLATE_OWNED` (PMB `scripts/mb.sh`) and overwritten by `mb upgrade`.
  Report upstream. **The converse also holds:** `ADVISORY_CREATE` files are copied **only when
  absent**, so an upgrade can land a rule change without its rationale — mechanics in
  `techContext.md`.
- **`last-reviewed` is never stamped, so `mb doctor`'s staleness check reads a dead sensor.**
  Arrives with `mb upgrade`, never a local edit.
- **Do not "fix" this by loosening the matcher without measurement.** Anchoring to command position
  would cut false trips, but the failure direction is _missing a real push_ — silently disabling a
  security gate. Measure, don't inspect.

### Verifying Your Own Edits to Prose Files (learned 2026-08-31)

- **Prettier reflows blocks after every write**, so a literal string match against text written one
  step earlier is unstable: the line breaks move under you between the write and the next match.
  Anchor on **line ranges**, or on text that was already committed and formatted.
- **Verify prose whitespace-normalised.** Line-wise `grep` reports false _absences_ on wrapped
  markdown, because the phrase spans a line break. `grep -c` reports false _presences_ when the
  string survives inside a note that records its own deletion. Both directions fail; normalise
  whitespace before believing either.
- **Subagents mutate the repo.** Tell review agents explicitly not to edit, and read `git status`
  before staging rather than assuming a review was read-only.
- Corollary to the gated-verb rule above: **write the script to a file and run the file.**

### Stacked PRs, and Fields That Must Reach Every Formatter (learned 2026-08-26)

- **Never `--delete-branch` while a stacked child exists.** GitHub closes a PR whose _base_ branch
  is deleted rather than retargeting it (this killed #56). Merge the parent bare, retarget the
  child with `gh pr edit N --base main`, then delete the branch. **Such a PR can then be neither
  reopened nor retargeted** — open a fresh PR on `main` and merge `main` in.
- **A stacked PR never runs `test`** — `ci.yml` fires on `pull_request: branches: [main]` only, so
  green on one means the check never ran, not that it passed.
- **A new `Finding`/`ReviewResult` field must reach every surface that renders a verdict — SIX,
  and the count is the point.** Four formatters (`cli/formatter.ts`,
  `cli/formatters/{sarif,githubAnnotations}.ts`, `mcp/formatter.ts`) plus two that are **not**
  formatters and were therefore invisible to this rule's own earlier wording: `review.yml`, which
  renders the PR comment and the Step Summary from two hand-written inline scripts, and
  `vscode-extension`, a separate package holding its own copy of the envelope. Check MCP first
  (its reader is an LLM with no terminal to cross-check) and remember the workflow renderer is the
  highest-visibility of the six. Which fields missed which surfaces:
  [the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).
- **Release tagging: tag only after the release PR merges, verify the version first, and re-check
  a cleanup command against current state before re-running it** (2026-08-27, three incidents).
  Carries a separate rule worth stating on its own: **a remediation correct five minutes ago is not
  self-evidently correct now.** Narrative:
  [the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).
  Tag with the guard, which covers the version but not the delete:

  ```powershell
  git checkout main; git pull; if ((node -p "require('./package.json').version") -eq "X.Y.Z") { git tag vX.Y.Z; git push origin vX.Y.Z } else { "ABORT: main is not at X.Y.Z" }
  ```

- **Squash-merge blinds git's own merged-detection** (2026-08-27). `git branch --merged` listed
  **0 of 11** landed branches, so a cleanup trusting it does nothing and the obvious fix
  (force-delete) drops the verification that made forcing safe. Verify the local tip equals the
  merged PR's `headRefOid`, and when one differs check **both** directions.

- **`gh pr merge` is denied to Claude** (`permissions.deny` in `.claude/settings.json`) and this is
  intentional. The user merges. Do not route around a denial; stop and ask.

- **`.claude/contracts/active-task.json` is single-slot, so two long-lived branches collide on it**
  (2026-09-26, hit twice in one session: PR #88 vs #90, then #85 vs #90). Resolution: keep the
  newer completed record. The file is scratch state, not an audit trail — each task's durable
  record already lives in `progress.md`/`CHANGELOG.md`/the PR body, so the older side is never
  actually lost by discarding it here.
- **Merging one PR pushes every other open PR to `BEHIND` again, not just once** (2026-09-26).
  Budget for N merges when N PRs are open together.

- **Memory-bank line caps are CI-enforced** (`ci.yml`, "Memory bank size limits"), so an
  overflowing edit fails the build. Archive the evidence, keep the rule, and **leave headroom** —
  rationale in [`README.md`](README.md).

### Falsify Before You Trust It (2026-08-21, reconfirmed through 2026-08-27)

One principle: **a claim you have not tried to disprove is not evidence.** It applies to filters,
to prompts, and to the tests meant to protect both. (Deliberately uncounted — see the stale-list
rule below, which this heading violated first.)

**Assert from the thing, not from a proxy for it** (2026-08-30). Every instance so far has been
wrong, and **none was caught by re-reading one's own work** — each came from a measurement or the
peer. [Instances](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

**A probe proves the idea, not the wiring.** Case:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

- **Replay real captured output through the real entry point.** `gh run download <run-id>` retrieves
  the `ai-review-findings` artifact — the highest-value test input this project has, because it is
  what the tool produced rather than what a fixture author imagined.
- **Test at the wiring seam, not only the predicate.** A predicate's whole unit suite can pass
  while the call site is wired so it can never fire.
- **Distrust a probe that agrees with you.** If a scratch script and the real pipeline disagree, the
  pipeline is right. Import the actual exported function rather than reimplementing it.
- **`grep` over prose reports false _absences_ AND false presences** (2026-08-27, extended
  2026-08-31). Hand-wrapped markdown splits a phrase across lines, so the text is present and the
  pattern misses; and `grep -c` counts a string that survives only inside a note recording its own
  deletion, which reads as "still there". Verify whitespace-normalised, and read the line, not the
  count.
- **Record the delta, not the level** (2026-08-27, from PMB). Same root as the duration lesson
  below: a figure recorded without the frame that makes it meaningful.
- **A rule that enumerates its own members is a stale-list bug waiting to fire** (2026-08-31,
  named by PMB — the sharper sibling of the above). The guard keeps passing while the family
  grows, so nothing signals the drift. The fix is always the same: point at the source of truth
  rather than restate it. Instances:
  [the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).
- **A memory-bank file must never record the `main` hash** (2026-08-28) — self-invalidating rather
  than merely decaying, because a memory-bank PR _moves the commit it names_. Read it from
  `git log`. **Immutable identifiers are the exception** — a release tag like `v1.15.0` at `6e2ed34`
  is safe precisely because nothing can move it. Two PRs both shipped stale trying to keep it
  current: [instances](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).
- **When a review round's findings are mostly defects introduced by the previous round's fixes, the
  change has had enough passes** (named by PMB). Getting a thing wrong from **opposite directions**
  while fixing it is the signal to ship, not to run a fourth round.
- **A duration is not a measurement until you say what it spans.** State the span in the type.
- **A uniform verdict from a verification harness is a harness bug until proven otherwise.** Assert
  the harness ran (parse `Tests N failed`) before reading it.
- **One calibration pass is not a ranking** (2026-08-30). A model switch recommended on one pass
  each was reversed by three. Numbers in `techContext.md`; measurements behind all four in
  [the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

**Prompt wording does not move a measured defect rate here — four independent confirmations**, the
fourth measured 7/7 unchanged after an instruction predicted to help. Reach for a deterministic
filter; treat prompt wording as unproven until measured. Detail:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

**A regression test that passes against the unfixed code proves nothing** — this repo shipped an
assertion that could not fail. Illustration:
[the systemPatterns archive](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md).

- **Revert the fix, confirm the test fails _and that the message is the one you expect_, restore.**
  The message matters as much as the failure; it proves the test exercises the mechanism rather
  than tripping on setup.
- **Count how many of a batch actually fail.** Those that do not are guard tests, and must not be
  counted as evidence the bug is covered. Ordering can hide this: put the substantive value last,
  or the assertion passes under the unfixed behaviour too.

### Mutation Proof — a Green Suite Is Not Evidence (2026-09-01)

A test that has never failed for the right reason has not been shown to test anything. Before
claiming a behaviour is covered, **revert it in the source and confirm the expected test dies.**
This is the **Falsify Before You Trust It** rule above, applied to tests.

- **Count guards separately, never as regression evidence.** A test asserting _absence_ passes just
  as well when the feature is deleted outright. Worth keeping, worthless as proof.
- **Include a no-op control.** A harness that cannot tell "killed nothing" from "harness broke" is
  not evidence; a comment-only mutation must kill zero tests.
- **An unparseable run is INCONCLUSIVE, never zero** — that bug reported a false survivor here.
- **A surviving mutation is usually a test gap, not a harness bug.** Establish which before
  concluding either; the one found this way was a real gap.
- **Write after every edit and verify restoration by hash.**

## Never Do This

- ❌ Default agent execution to parallel without verifying it actually helps on real hardware at real
  scale ([measurements](../docs/archive/systemPatterns-2026-07-to-2026-10-history.md) —
  a 2026-07-25 attempt looked good on a small, unrepresentative test and made things worse at the
  real default scale)
- ❌ Hard-fail on JSON parse errors (degrade gracefully)
- ❌ Call Anthropic/OpenAI APIs in the review pipeline
- ❌ Replace PMB's `/code-review` — both coexist
- ❌ Use `think: false` for agents (reasoning depth required)
- ❌ Re-litigate Option B (coexistence decision is final)
