# Stacked PRs, and Fields That Must Reach Every Formatter (learned 2026-08-26)

Moved verbatim from `memory-bank/systemPatterns.md` on 2026-12-05 (PR 2 of the startup-context
work) so that file keeps headroom under its CI line cap; it keeps a pointer here in its Git &
Version Control section. Only the heading level and two relative link paths changed, and its last
bullet (memory-bank caps: archive, never compress) stays in that file's "Never Do This". Read this
before stacking PRs, tagging a release, cleaning up branches, or adding a `Finding`/`ReviewResult`
field.

- **Never `--delete-branch` while a stacked child exists.** GitHub closes a PR whose _base_ branch
  is deleted rather than retargeting it (this killed #56). Merge the parent bare, retarget the
  child with `gh pr edit N --base main`, then delete the branch. **Such a PR can then be neither
  reopened nor retargeted** — open a fresh PR on `main` and merge `main` in.
- **A stacked PR never runs `test`** — `ci.yml` fires on `pull_request: branches: [main]` only, so
  green on one means the check never ran, not that it passed.
- **A new `Finding`/`ReviewResult` field must reach every surface that renders a verdict — FIVE,
  and the count is the point.** Four formatters (`cli/formatter.ts`,
  `cli/formatters/{sarif,githubAnnotations}.ts`, `mcp/formatter.ts`) plus one that is **not** a
  formatter and was therefore invisible to this rule's own earlier wording: `review.yml`, which
  renders the PR comment and the Step Summary from two hand-written inline scripts. (A sixth,
  `vscode-extension`, held its own copy of the envelope until it was retired on 2026-12-20.)
  Check MCP first (its reader is an LLM with no terminal to cross-check) and remember the workflow
  renderer is the highest-visibility of the five. Which fields missed which surfaces:
  [the systemPatterns archive](../archive/systemPatterns-2026-07-to-2026-10-history.md).
- **Release tagging: tag only after the release PR merges, verify the version first, and re-check
  a cleanup command against current state before re-running it** (2026-08-27, three incidents).
  Carries a separate rule worth stating on its own: **a remediation correct five minutes ago is not
  self-evidently correct now.** Narrative:
  [the systemPatterns archive](../archive/systemPatterns-2026-07-to-2026-10-history.md).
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
