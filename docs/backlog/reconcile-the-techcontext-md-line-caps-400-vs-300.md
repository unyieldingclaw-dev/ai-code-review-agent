---
status: open
created: 2026-12-07
last-reviewed: 2026-12-07
staleness-threshold: 90d
related_plan: null
---

# Reconcile the techContext.md line caps (400 vs 300)

Three places set a line cap for `memory-bank/techContext.md`, and they disagree:

- `.github/workflows/ci.yml`: `check techContext 400`;
- `memory-bank/README.md`, "File Size Guidelines" table: max 400;
- `.github/workflows/memory-bank-size.yml`: `FAIL_LINES` 300 (and `WARN_LINES` 200).

Pick one cap and make all three agree. `progress.md` has the same kind of split (400 in `ci.yml`
and the README, `FAIL_LINES` 600 in `memory-bank-size.yml`). That one is deliberate: the comment
above `FAIL_LINES` says the line cap was raised 400 → 600 on 2026-08-24 so the byte cap binds
first. Decide whether `ci.yml` and the README should follow it.
