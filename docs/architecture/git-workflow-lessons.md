# Stacked PRs, and Fields That Must Reach Every Formatter (learned 2026-08-26)

Moved verbatim from `memory-bank/systemPatterns.md` on 2026-12-05 (PR 2 of the startup-context
work) so that file keeps headroom under its CI line cap; it keeps a pointer here in its Git &
Version Control section. Only the heading level and two relative link paths changed, and its last
bullet (memory-bank caps: archive, never compress) stays in that file's "Never Do This". Read this
after an authorized merge, and before stacking PRs, tagging a release, cleaning up branches, or
adding a `Finding`/`ReviewResult` field.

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

- **After an authorized merge, close it out without being asked** (owner, 2026-12-22):
  1. **Merge identity.** `git fetch origin main`. Take the merge commit from the PR itself. Confirm it
     is on `origin/main`, its tree equals the approved head's (`git diff --quiet <merge> <head>`), and
     required CI on it passed.
  2. **Worktree safety.** Read `git worktree list` and `git status` first. Fast-forward local `main`
     with `git fetch . refs/remotes/origin/main:refs/heads/main`, or
     `git merge --ff-only origin/main` where `main` is checked out. Never reset, stash, force, switch
     a checkout, or touch another worktree, branch or uncommitted change.
  3. **Operational identity**, only where the operational install exists; elsewhere report "not
     applicable". The launcher resolves to npm's global shims; the package is a real directory, not a
     link, at the version `progress.md` records as accepted; `~/.claude/commands/ai-review.md` is
     byte-identical to the package's copy. Compare the installed version with
     `npm view ai-review-agent version`. A deliberately pinned accepted version may differ from source
     or a newer release.
  4. **Close or stop.** When the expected identities agree, complete the closeout and the task
     contract. Stop and report a material discrepancy, divergence, an unsafe worktree, failed or
     unavailable required CI, a required identity that cannot be verified, or an unexpected
     operational change.
  5. **Separately authorized:** operational promotion, dependency upgrades, runtime or command
     replacement, and destructive recovery.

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
