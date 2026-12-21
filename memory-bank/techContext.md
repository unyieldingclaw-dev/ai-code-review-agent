---
authority: stable
review-cycle: 30d
retention: permanent
staleness-threshold: 90d
tags:
  - stack/backend
  - stack/frontend
  - env/tools
last-reviewed: 2026-12-20
compaction_generation: 0
source_type: canonical
confidence: high
lineage: []
---

# Technical Context & Stack

**Last Updated**: 2026-12-20

## Development Environment

| Component       | Value                                                                      |
| --------------- | -------------------------------------------------------------------------- |
| OS              | Windows 11 Home 10.0.26200                                                 |
| Shell           | PowerShell (primary), Bash available via Bash tool                         |
| IDE             | Claude Code (CLI + desktop)                                                |
| Git remote      | `main` branch — https://github.com/unyieldingclaw-dev/ai-code-review-agent |
| Package Manager | npm                                                                        |

## Backend Stack

### Core

- **Language**: TypeScript (strict mode)
- **Runtime**: Node.js
- **Build**: `tsc` via `tsconfig.json`
- **Test runner**: Vitest

### LLM Backend

- **Provider**: Ollama (local HTTP, `http://localhost:11434`)
- **Model**: `devstral:latest` (14 GB, installed)
- **Context length**: 32k (set in Ollama settings)
- **Interface**: `LLMProvider` (src/core/llm/provider.ts)
- **Implementation**: `OllamaProvider` (src/core/llm/ollamaProvider.ts)

### Model Choice — measured 2026-08-30, do not re-derive from a single pass

`devstral:latest` stays the default. Three **interleaved** calibration passes per model:

| model              | cases passed | fit             | wall-clock per pass |
| ------------------ | ------------ | --------------- | ------------------- |
| `devstral:latest`  | 22, 24, 24   | 20 GB, 30% GPU  | 666–762 s           |
| `qwen2.5-coder:7b` | 20, 19, 22   | 6.8 GB, 92% GPU | 68–84 s             |

Counts are deliberately recorded without a denominator, because the suite size changes and pinning
one here is the drift this file's "Current State" section exists to avoid. For the live figure read
the `CASES` array in `calibration/calibrate.ts`, or run `npm run calibrate` (target a subset with
`CALIBRATION_CASE=name1,name2`). Both models were measured in the same session, so the comparison
holds regardless. Wall-clock spans a whole calibration pass, not one agent invocation.

**The bands do not overlap at the top, and that is the finding.** A switch to `qwen2.5-coder:7b`
was recommended on **one pass each** and was wrong; three passes reversed it. So
`qwen2.5-coder:7b` is the _fast path_ (`--model`), never the default — its value is making
`--chunk` affordable at roughly 9x the speed, not matching devstral's ceiling. The rule this
established is in `systemPatterns.md`.

**Per-agent timeout ceiling — MEASURED, CLOSED (2026-08-27). Do not raise it, do not re-derive it.**
**Timeouts are not the binding constraint — model fit is**, which is why this sits beside the model
measurement rather than in `activeContext.md` (moved 2026-09-01). The 616 s resemblance stays
_suggestive, not established_ — the original has no source. Still untested: true CPU-only. Full
measurement: [the context archive](../docs/archive/context-2026-06-to-2026-11-history.md).
Two later CPU-heavy data points (2026-09-01, 2026-09-26) are in
[the techContext archive](../docs/archive/techContext-2026-11-cpu-timeouts.md); they fill the
untested CPU-heavy regime and **do not justify raising the ceiling either**. The MEASURED, CLOSED
rule is itself disputed: its outlier was the 300 s `fetch failed` cap; see `activeContext.md`
("`fetch failed` at ~307 s").

### Test Files

`tests/unit/` (47 files), `tests/integration/` (1 file, skipped without `INTEGRATION=1`). A table
here once listed five files with per-file counts; it was never updated as the suite grew past it and
is not reproduced — `npm test` prints the real inventory.

### Agent Thinking Config

Agents request `think: true`; `testGen` sends `false`, against the rule below (unreconciled). Since
#80, `OllamaProvider` asks Ollama's `/api/show` once per run and sends it only to models listing
`thinking` (a failed probe omits it, warns on stderr, re-probes next call); the name guess it
replaced failed `qwen2.5-coder` with HTTP 400. Default `devstral` lists no `thinking`, so default
runs send none. Unlike Google-Organizer (which uses `think: false` unconditionally), the intent is
that reasoning depth matters for code review quality on models that support it.

The _rule_ this supports — never use `think: false` — stays in `systemPatterns.md` under
**Never Do This**.

## Configuration

### Configuration Files

| File                    | Purpose                              |
| ----------------------- | ------------------------------------ |
| `ai-review.config.json` | Project-level review config override |
| `package.json`          | npm scripts, dependencies            |
| `tsconfig.json`         | TypeScript compiler options          |
| `vitest.config.ts`      | Vitest test runner config            |

### Key npm Scripts

```bash
npm test                              # run all unit tests
npm test -- baseAgent                 # run specific test file
npm run typecheck                     # tsc --noEmit
npm run build                         # compile TypeScript
INTEGRATION=1 npm run test:integration  # e2e against live Ollama
npm run calibrate                     # calibration suite (requires Ollama)
```

## Infrastructure

### Services

| Service | Port  | Status                                            |
| ------- | ----- | ------------------------------------------------- |
| Ollama  | 11434 | Must be running for reviews and integration tests |

**`OLLAMA_KEEP_ALIVE=30m` is set persistently in User scope and verified** (2026-08-30) —
`ollama ps` reads ~29 min rather than the ~5 min default. Applying it required restarting the
daemon: Ollama reads the variable at startup, so exporting it in a shell does nothing to a server
already running.

**`ai-review-agent` on PATH is the registry package, installed globally with npm** (2.0.1 since 2026-12-20:
`--ignore-scripts`, then `/ai-review` copied by hand; `progress.md` has the acceptance). It is not this working
tree, so a local build reaches it only through a deliberate reinstall; never `npm link` this checkout, which would
replace the operational install. To reason about a published version, `npm pack ai-review-agent@X` and inspect the
tarball.

Until 2026-12-15 it was an `npm link` symlink to this working tree. A measurement taken through it ran this tree's
build: that executable identity is established, but which commit was built is not, since `--version` does not show
it. Attribute such a measurement to a version only where a record (a commit, a preserved build) establishes it.

### PMB integration — `mb upgrade`, PMB-owned files, Job 7 exit codes

Relocated verbatim to [`docs/architecture/pmb-integration.md`](../docs/architecture/pmb-integration.md)
(2026-10-23): what `mb upgrade` overwrites and how to run it, the PMB-owned defects that cannot be
fixed here, and PMB `/change-review` Job 7's exit-code contract with ACR. **Read it before running
`mb upgrade`, editing a PMB-owned file (hook scripts, `.claude/settings.json`, `.cursor/rules/`,
`standards/`), changing what any ACR exit code means, or changing the handoff threshold anywhere
(including `memory-bank/README.md`).** Narrative and measurements moved out of this file are in
[the techContext archive](../docs/archive/techContext-2026-06-to-2026-10-history.md).

### Sharing this machine with the PMB peer session

The Personal-Memory-Bank session runs on this machine and contends for the same two resources: the
Ollama daemon. (The self-hosted CI runner that once shared it was retired 2026-11-09, so opening a
PR no longer takes the server.)

- **Announce before restarting Ollama.** It takes the server from the peer session.
- **`ollama ps` cannot tell you whether a multi-pass run is in flight.** A decaying `UNTIL` means no
  inference _right now_, not "no run active" — a chunked run between chunks is indistinguishable
  from idle. The server cannot see its own clients between requests; ask the consumer side. Acting
  on that reading once killed the peer's 979 s run mid-chunk.
- **A peer session's name rotates without the session ending** (`7b` → `1d` → `c9` → `8b`). Absence
  under a known name is not evidence it ended — read the current name from `ListAgents`.
- **No PR takes the server now**: `review.yml` is disabled, so no `ai-review` job is queued and a PR
  needs no announcement. (Before the runner was retired, an `ai-review` _fail_ on a merged PR could
  be a hand cancellation to avoid contending with the peer, not a result.)

**PMB `/change-review` Job 7 shells out to ACR and branches on our exit codes — a consumer
contract.** Changing what a code means, or making a new condition emit an existing one, changes
their routing. Their exit-code table and how they invoke us:
[`docs/architecture/pmb-integration.md`](../docs/architecture/pmb-integration.md).

## Current State

**Read it from the source, not from here.**

| What                          | Where it is actually true                          |
| ----------------------------- | -------------------------------------------------- |
| Test counts                   | `npm test`                                         |
| Typecheck / build / lint      | `npm run check`                                    |
| Commits, branch, tree state   | `git`; current session state in `activeContext.md` |
| Task and milestone completion | `progress.md`                                      |

Finished milestones are in
[the progress reference sections](../docs/archive/progress-reference-sections-2026-11-30.md).

## Codebase Inventory

Key Source Files, Plan & Spec Documents and Shipped Capabilities moved to
[`docs/architecture/codebase-inventory.md`](../docs/architecture/codebase-inventory.md) on
2026-12-07. **Read it when you need a source file's role, a plan or spec document, what has
shipped, or the npm release and Trusted Publishing setup.** For CLI flags, `README.md`'s Usage
table is authoritative.

- **The VS Code extension was retired on 2026-12-20** (owner's decision): never published, affected by
  the 2.0.1 security problem, no consumer. The CHANGELOG entry "The VS Code extension is retired" says what was
  removed.
