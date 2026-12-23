# AI Code Review Agent

<p align="center"><img src="assets/branding/logo-original.png" width="280" alt="AI Code Review Agent logo"></p>

A local, 15-agent AI code review tool powered by [Ollama](https://ollama.com). Runs against any git diff and produces structured findings across security, correctness, performance, design, dependencies, breaking changes, license compliance, adversarial patterns, integration risks, test coverage, test generation, error handling, observability, database migration safety, secrets detection, and code complexity — no cloud API calls required.

## Overview

```
git diff → sanitizer
  → CoverageAnalystAgent + 14 specialist agents
  → OrchestratorAgent → findings
```

> **testgen is opt-in.** Pass `--suggest-tests` to include generated test suggestions in the report, or `--write-tests` to write them to disk. Default runs never write files.

Each specialist agent receives only the (sanitized) diff and its own system prompt, so agents don't bias each other. The orchestrator deduplicates, cross-references, applies confidence-aware severity gating, and caps the final finding set.

### Agents

| Agent                  | Domain                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| SecurityAgent          | Injection, auth flaws, secrets, unsafe deserialization                                                                                   |
| PerformanceAgent       | Hot paths, N+1 queries, memory pressure                                                                                                  |
| CorrectnessAgent       | Logic bugs, null dereferences, off-by-one errors                                                                                         |
| DesignAgent            | SOLID violations, coupling, abstraction leaks                                                                                            |
| DependenciesAgent      | Outdated/vulnerable packages, supply chain risks                                                                                         |
| BreakingChangeAgent    | Removed exports, changed signatures, renamed public APIs                                                                                 |
| LicenseComplianceAgent | GPL/AGPL/SSPL/Commons Clause/EUPL/CDDL-1.0 dependencies; LGPL (dynamic linking flagged at medium severity)                               |
| AdversarialAgent       | Adversarial inputs — null/empty/boundary values, concurrent access                                                                       |
| IntegrationScoutAgent  | Integration boundaries lacking tests (new HTTP calls, DB writes, queues, WebSocket connections)                                          |
| CoverageAnalystAgent   | Test coverage gaps, untested branches                                                                                                    |
| TestGenAgent           | Generates test stubs for coverage gaps (**opt-in** — use `--suggest-tests` or `--write-tests`)                                           |
| ErrorHandlingAgent     | Swallowed exceptions, ignored Promise rejections, sentinel-value failure returns, error paths that should propagate                      |
| ObservabilityAgent     | New code paths (branches, state changes, API entry points) lacking log output                                                            |
| MigrationSafetyAgent   | NOT NULL without DEFAULT, DROP without IF EXISTS, missing FK indexes, missing down migrations (skipped when diff has no migration files) |
| SecretsAgent           | Hardcoded API keys, passwords, private keys, connection strings in source code                                                           |
| ComplexityAgent        | High cyclomatic complexity, deep nesting, functions exceeding threshold (uses `lizard` if installed, falls back to LLM)                  |

> **Note:** `OrchestratorAgent` is internal infrastructure — it deduplicates findings, cross-references severity, applies confidence scoring, and caps the final set. It cannot be selected via `--agents` and does not appear in agent output.

## Requirements

- **Node.js** v20.18.1+ (v24 recommended)
- **Ollama** running locally at `http://localhost:11434`
- **devstral:latest** model pulled in Ollama (`ollama pull devstral:latest`)
- **git** v2.38+ (`git --version` shows yours). ACR does not read a repository with an older one, such as the 2.34
  of Ubuntu 22.04. Only reviewing a saved diff with `--diff <file>` needs no git
- Windows 11, macOS, or Linux

## Installation

```bash
npm install -g ai-review-agent
```

Pull the model if you haven't already:

```bash
# devstral:latest is approximately 14 GB — ensure at least 15 GB free disk space before proceeding
ollama pull devstral:latest
```

## Quick Start

For projects you did not write, read [Reviewing a project you do not trust](#reviewing-a-project-you-do-not-trust) first.

```bash
cd your-project
git add -p                                       # stage the changes you want reviewed
ai-review-agent                                  # run the full 15-agent swarm
ai-review-agent --profile fast                   # security + correctness + secrets only (~3 min)
ai-review-agent --profile change-review          # 8-agent change package review
ai-review-agent --profile security               # security-focused subset
ai-review-agent --agents security                # single-agent fast pass
ai-review-agent --format json                    # machine-readable output
ai-review-agent --context memory-bank            # load per-agent project context from memory-bank/
```

<details>
<summary>Install from source (development)</summary>

```bash
git clone https://github.com/unyieldingclaw-dev/ai-code-review-agent.git
cd ai-code-review-agent
npm install
npm run build
npm link
```

</details>

## Setup Scripts

Double-click to set up without opening a terminal:

| Script              | Platform | Who          |
| ------------------- | -------- | ------------ |
| `setup.bat`         | Windows  | End-users    |
| `setup.command`     | macOS    | End-users    |
| `dev-setup.bat`     | Windows  | Contributors |
| `dev-setup.command` | macOS    | Contributors |

**End-user scripts** (`setup.*`) check Node.js, verify Ollama is running, pull `devstral:latest`, install `ai-review-agent` globally, and run a smoke test.

**Contributor scripts** (`dev-setup.*`) check Node.js, run `npm install` + `npm run build` + `npm link`, and confirm the local build is wired up correctly.

> **macOS note:** If macOS blocks `setup.command` or `dev-setup.command` on first run, right-click → Open to bypass Gatekeeper.

## Cursor Integration (MCP)

For projects you did not write, read [Reviewing a project you do not trust](#reviewing-a-project-you-do-not-trust) first.

After installing globally, add this to `.cursor/mcp.json` in your project root (or copy from the `.cursor/mcp.json` already in this repo):

```json
{
  "mcpServers": {
    "ai-review": {
      "command": "ai-review-mcp",
      "args": []
    }
  }
}
```

Restart Cursor. The `review_diff` tool will appear in **Settings → MCP**. In Cursor's chat panel, ask:

> Review my staged changes

or invoke directly:

> @ai-review review_diff

Requires Ollama running locally with `devstral:latest` pulled. The tool runs 15 agents (all except `testgen`). For generated test files, use the CLI (`ai-review-agent`).

By default `review_diff` accepts a `repo_path` pointing anywhere the server process can read.
To restrict it to specific project roots, set `AI_REVIEW_ALLOWED_ROOTS` to a comma-separated
list of absolute paths in the server's `env`:

```json
{
  "mcpServers": {
    "ai-review": {
      "command": "ai-review-mcp",
      "args": [],
      "env": {
        "AI_REVIEW_ALLOWED_ROOTS": "/Users/you/projects/app-one,/Users/you/projects/app-two"
      }
    }
  }
}
```

Unset (the default), any `repo_path` is allowed — unrestricted, matching prior behavior.

## Reviewing a project you do not trust

ACR does not pick its tools from the project, but it can only prevent that once it is running. How you
start it matters too.

On every system:

- Clone the project yourself. A folder you were sent can bring git settings in `.git/config` that start
  programs, with ACR as with any git command.
- Start the installed `ai-review-agent`, not `npx` or an npm script. Those follow the project's settings, so
  the project can decide which program starts.
- `PATH` must not have empty or relative entries (such as `.`) or folders inside the project. The same goes
  for `LD_LIBRARY_PATH` on Linux and `DYLD_LIBRARY_PATH` on macOS, if you set them. A `:` at the start or end,
  or two in a row, makes an empty entry.
- A version manager's shortcut on `PATH` may follow a version file in the project. ACR cannot see that.
- Use the command line or the MCP server. The VS Code extension this repository used to hold is retired: it
  comes with an older ACR that has none of this protection, so uninstall it if you built or installed it.
- Do not use `/ai-review`: Claude Code is then open in the project, and reads the project's own settings and
  instructions.

On Windows, the current folder is searched for programs before `PATH`, also when an installed command starts:

- **Command line:** start ACR from a folder outside the project, with `--dir <project>`. That reviews the
  changes to tracked files since the last commit, staged or not. To start it inside the project instead,
  first run the command for your shell. It counts for that terminal tab only, and the one for the other shell
  has no effect:
  - `cmd.exe`: `set NoDefaultCurrentDirectoryInExePath=1`
  - PowerShell: `$env:NoDefaultCurrentDirectoryInExePath = '1'`
- **MCP server:** use the full path of the installed command, and set the variable in `env`. If the server
  already has an `env`, add the variable there. `npm prefix -g` prints the folder; run it outside the
  project. Put the entry in the settings of your user (for Cursor, `.cursor/mcp.json` in your home folder),
  not in a file of the project:

```json
{
  "mcpServers": {
    "ai-review": {
      "command": "C:\\Users\\you\\AppData\\Roaming\\npm\\ai-review-mcp.cmd",
      "args": [],
      "env": { "NoDefaultCurrentDirectoryInExePath": "1" }
    }
  }
}
```

## `/ai-review` in Claude Code

For projects you did not write, read [Reviewing a project you do not trust](#reviewing-a-project-you-do-not-trust) first.

Installing globally (`npm install -g ai-review-agent`, or via `setup.bat`/`setup.command`)
installs ACR. The `/ai-review` slash command, for **every** Claude Code project, comes from a second
step: the package's `postinstall` script copies it to `~/.claude/commands/ai-review.md`, replacing
the one there. A successful install does not mean that this step ran:

- npm 12 and newer block install scripts by default. The install still succeeds, and npm's output
  says "install scripts blocked".
- `npm install --ignore-scripts`, or `ignore-scripts=true` in your npm settings, skips it too.

Then `/ai-review` is missing, or an older version stays in place. In those cases, after installing or
upgrading, copy the command from the installed package yourself. This overwrites `ai-review.md` and
nothing else; if you changed that file, save a copy somewhere else first.

macOS and Linux:

```bash
mkdir -p ~/.claude/commands
cp "$(npm root -g)/ai-review-agent/.claude/commands/ai-review.md" ~/.claude/commands/ai-review.md
```

Windows (PowerShell):

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\commands" | Out-Null
Copy-Item "$(npm root -g)\ai-review-agent\.claude\commands\ai-review.md" "$env:USERPROFILE\.claude\commands\ai-review.md"
```

Every `ai-review-agent` run also checks (at most once every 7 days, asynchronously, never
blocking) whether a newer version is available and prints a one-line reminder if so. It never
auto-installs anything — you decide when to update.

## Usage

For projects you did not write, read [Reviewing a project you do not trust](#reviewing-a-project-you-do-not-trust) first.

### CLI

```bash
# Review staged changes (default)
ai-review-agent

# Review all changes to tracked files in a specific directory
ai-review-agent --dir /path/to/repo

# Review a saved diff file
ai-review-agent --diff my-changes.diff

# Run specific agents only
ai-review-agent --agents security,correctness,breaking-change,secrets,complexity

# Override model
ai-review-agent --model qwen3:latest

# Point at a remote or non-default Ollama instance
ai-review-agent --ollama-url http://192.168.1.50:11434

# JSON output (useful for CI)
ai-review-agent --format json --out findings.json

# Limit diff to first 500 lines
ai-review-agent --max-lines 500

# Set per-agent timeout to 120 seconds
ai-review-agent --timeout 120000

# Gate CI only on critical findings
ai-review-agent --fail-on critical

# Never fail CI regardless of findings
ai-review-agent --fail-on never

# Exclude generated files and test fixtures from review
ai-review-agent --ignore "dist/**" --ignore "**/*.snap"

# Skip prompt-injection sanitization (use if sanitizer causes false positives)
ai-review-agent --no-sanitize

# Use semantic context selection (requires nomic-embed-text in Ollama)
ai-review-agent --context memory-bank --context-mode semantic

# Disable emoji for CI/CD pipelines
ai-review-agent --no-emoji --format markdown

# Verify Critical/High findings against their own evidence (requires qwen3:latest in Ollama)
ai-review-agent --verify-evidence

# Full help
ai-review-agent --help
```

**Flag reference:**

| Flag                                 | Default                | Description                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--diff <path>`                      | —                      | Review a saved .diff file                                                                                                                                                                                                                                                                                                                                                        |
| `--dir <path>`                       | cwd                    | Diff the given directory against HEAD                                                                                                                                                                                                                                                                                                                                            |
| `--model <model>`                    | devstral:latest        | Override Ollama model                                                                                                                                                                                                                                                                                                                                                            |
| `--ollama-url <url>`                 | http://localhost:11434 | Override Ollama base URL                                                                                                                                                                                                                                                                                                                                                         |
| `--profile <name>`                   | —                      | Run a named agent subset: `fast`, `full`, `change-review`, `ui`, `migration`, `security`                                                                                                                                                                                                                                                                                         |
| `--agents <list>`                    | all 15 agents          | Comma-separated agent list (overrides `--profile`)                                                                                                                                                                                                                                                                                                                               |
| `--context <mode>`                   | none                   | `memory-bank` loads per-agent project context from `memory-bank/`                                                                                                                                                                                                                                                                                                                |
| `--format <fmt>`                     | markdown               | `markdown`, `json`, `sarif`, or `github-annotations`                                                                                                                                                                                                                                                                                                                             |
| `--out <path>`                       | stdout                 | Write report to file                                                                                                                                                                                                                                                                                                                                                             |
| `--max-lines <n>`                    | 2000                   | Truncate diff before review                                                                                                                                                                                                                                                                                                                                                      |
| `--timeout <ms>`                     | 180000                 | Per-agent timeout, scaled up to 2x for diffs approaching `--max-lines` unless set explicitly here                                                                                                                                                                                                                                                                                |
| `--retry-attempts <n>`               | 2                      | Attempts per agent before skipping                                                                                                                                                                                                                                                                                                                                               |
| `--retry-delay <ms>`                 | 2000                   | Backoff between retries                                                                                                                                                                                                                                                                                                                                                          |
| `--fail-on <level>`                  | high                   | Exit 1 when severity ≥ level (`critical\|high\|medium\|any\|never`)                                                                                                                                                                                                                                                                                                              |
| `--fail-fast`                        | off                    | Stop swarm once the published findings (after orchestrator filtering) include one at or above `--fail-on`                                                                                                                                                                                                                                                                        |
| `--allow-truncation`                 | off                    | Exit 0 on a truncated-but-otherwise-clean run instead of exit code 3                                                                                                                                                                                                                                                                                                             |
| `--chunk`                            | off                    | Split an oversized diff between files into passes of up to `--max-lines` lines each. A single file section longer than that is still truncated. Multiplies LLM calls by chunk count -- verify it before enabling on a slow-hardware setup                                                                                                                                        |
| `--parallel`                         | off                    | Run specialist agents concurrently. Verify it helps on your hardware first -- Ollama often serializes requests anyway and queued agents can spuriously time out. Disables `--fail-fast` early exit                                                                                                                                                                               |
| `--ignore <glob>`                    | —                      | Exclude matching files (repeatable)                                                                                                                                                                                                                                                                                                                                              |
| `--no-sanitize`                      | —                      | Skip prompt injection sanitization — of the diff, and also of memory-bank context when `--context memory-bank` is set. **Security:** disables prompt injection protection. Do not use with untrusted diffs (e.g., reviewing PRs from external contributors). The sanitizer warning is written to stderr — it will be silently discarded if stderr is redirected (`2>/dev/null`). |
| `--suggest-tests`                    | —                      | Enable testgen; include suggestions in report (no files written)                                                                                                                                                                                                                                                                                                                 |
| `--write-tests`                      | —                      | Enable testgen and write generated test files to `testOutputDir`                                                                                                                                                                                                                                                                                                                 |
| `--context-budget <n>`               | 4000                   | Max chars of memory-bank context per agent                                                                                                                                                                                                                                                                                                                                       |
| `--context-mode <mode>`              | static                 | `static` (hardcoded routing) or `semantic` (nomic-embed-text ranking)                                                                                                                                                                                                                                                                                                            |
| `--no-emoji`                         | off                    | Use text labels instead of emoji (for CI without UTF-8 support)                                                                                                                                                                                                                                                                                                                  |
| `--verify-evidence`                  | off                    | Verify findings against their own cited evidence using a separate model (`qwen3:latest` by default). Report-only in this version — flags possibly-unsupported findings in the report without dropping them. Adds one LLM call per checked finding                                                                                                                                |
| `--verify-evidence-severity <level>` | high                   | Minimum severity `--verify-evidence` checks (`critical\|high\|medium\|low`). Lowering this catches more evidence-impact mismatches but multiplies verifier-model calls, since lower-severity findings are typically far more numerous in a given run — see CHANGELOG for the measurement behind the default                                                                      |

Exit codes, in priority order: `4` if a startup precondition fails (Ollama unreachable, diff file
missing, output write failure) -- checked before the swarm runs, so no report exists to interpret;
else `2` if any agent failed (timeout/parse-error/error); else `1` if any finding meets the
`--fail-on` threshold (default: `high`); else `3` if the diff was truncated (unless
`--allow-truncation` is passed); else `0`. A genuine blocker finding always wins over "the run was
also truncated" -- exit `3` only appears on an otherwise-clean run. The same order applies with
`--chunk`, where a run is truncated if any of its chunks was.

### Claude Code slash command

After installing, use `/ai-review` inside any Claude Code session to run the 15-agent swarm against your current diff and stream findings into the conversation.

### GitHub Actions

This repository's own CI (`.github/workflows/ci.yml`) runs typecheck, build, format, lint and the
unit tests on GitHub-hosted runners. It does **not** run the AI review: the self-hosted runner that
`review.yml` and `calibrate.yml` target was retired on 2026-11-09 (a public repository should not
dispatch jobs to a personal machine), and both workflows are disabled in GitHub. Run
`ai-review-agent` locally on code you trust instead. The two workflow files remain in the
repository as reference for wiring ACR into a PR workflow; they require a self-hosted runner with
Ollama and will not run unless re-enabled. **Do not re-enable them on a public repository:** the
`if:` guard in `review.yml` can be bypassed from a fork, because `pull_request` runs the workflow
file from the PR itself, so a fork PR could run its code on your runner.

## Configuration

Create `ai-review.config.json` in your project root to override defaults:

```json
{
  "model": "devstral:latest",
  "ollamaUrl": "http://localhost:11434",
  "maxFindings": 15,
  "agents": [
    "security",
    "performance",
    "correctness",
    "design",
    "dependencies",
    "coverage",
    "adversarial",
    "integration",
    "breaking-change",
    "license",
    "error-handling",
    "observability",
    "migration-safety",
    "secrets",
    "complexity"
  ],
  "testOutputDir": "./ai-review-tests",
  "maxDiffLines": 2000,
  "agentTimeoutMs": 180000,
  "retryAttempts": 2,
  "retryDelayMs": 2000,
  "sanitize": true,
  "complexityThreshold": 15
}
```

> **Note:** `testgen` is not in the default agent list. Add it explicitly to `agents` if you want suggestions, or use `--suggest-tests` / `--write-tests` at the CLI.

**Config field notes:**

- `complexityThreshold`: Cyclomatic complexity number (CCN) threshold passed to `lizard` (`-C`) when it's installed — functions exceeding it are flagged. If omitted, `lizard`'s own default (`15`) applies. Has no effect when `lizard` isn't installed (the LLM-only fallback path uses its own prompt-described thresholds instead).
- `agentPolicy`: Per-agent include/exclude path rules. An agent runs only when at least one changed file matches its `include` patterns; it is skipped when its `exclude` patterns leave nothing of the diff to review. Text that ACR cannot assign to a file for certain, such as a message between patches or a diff without git's headers, is not removed by the rule and prevents a skip (for a diff from `--diff`, see the limits below). Uses gitignore-style globs. Omitting a rule means the agent always runs.
- `verifierModel`: Ollama model used by `--verify-evidence` to cross-check findings (a deliberately separate model/instance from the main review — see `--verify-evidence`'s `--help` text). No CLI flag; config-file only. Defaults to `qwen3:latest`.

**`agentPolicy` example** — skip `license` on non-lockfile changes, restrict `migration-safety` to migration paths:

```json
{
  "agentPolicy": {
    "license": {
      "include": ["package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "LICENSE*"]
    },
    "migration-safety": {
      "include": ["**/migrations/**", "**/schema/**", "**/*.sql"]
    },
    "security": {
      "exclude": ["docs/**", "*.md"]
    }
  }
}
```

Policy decisions appear in `--format json` output under `result.policy`. They are also summarized in `--format markdown` output when any agents are skipped.

**Note on defaults:** `security` and `adversarial` exclude `**/*.md` by default (documentation
files were being misread as executable code), plus `calibration/fixtures/**` and
`calibration/*.json` since 2.0.0 (this repo's synthetic vulnerable fixtures were being read as real
code). `ai-review.config.json`'s config loading does a
shallow merge — if you set your own `agentPolicy` for _any_ agent, it replaces the entire
`agentPolicy` object, including these defaults. Re-specify them in your own config if you want to
keep them:

```json
{
  "agentPolicy": {
    "security": { "exclude": ["**/*.md", "calibration/fixtures/**", "calibration/*.json"] },
    "adversarial": { "exclude": ["**/*.md", "calibration/fixtures/**", "calibration/*.json"] },
    "your-other-agent": { "exclude": ["some/pattern"] }
  }
}
```

**With `--diff <file>` these defaults do not apply.** ACR did not read such a diff from git itself, so it excludes no
file of it on its own (`--max-lines` and the omission of binary data still apply). So `security` and `adversarial` also
review documentation in it: the run takes longer, and false findings on documentation can change the exit code.
Exclusions that you or the project set still apply, but only to text that ACR can assign to a file for certain. ACR says
on stderr if exclusions of the project folder are applied to the file, and if part of it could not be assigned.

**Limits of exclusions on a `--diff` file.** They are a convenience, not a protection. If completeness matters, review
the file without any.

- `--ignore` and `.aiignore` apply first, then a project's `agentPolicy`. If both are set with different rules and the
  line counts in the patch are wrong, the second step can remove text that the first one kept.
- ACR expects a plain diff. It does not decode an encoded mail, so a change inside one can be removed together with an
  excluded file.
- Tools do not all read an unusual patch in the same way. ACR aims to read it as git does; this is not tested for every
  form.
- `.aiignore` and `ai-review.config.json` come from the project folder. If that folder holds the change under review, the
  change can bring its own exclusions. This also applies to diffs that ACR reads from git.

**Optional dependencies (enhance specific agents):** install them outside the projects you review. ACR
runs git, npm and these tools only from `PATH`, and ignores copies inside the project's repository. (On
Windows it can also use the npm that came with its own Node.) If the project is your home folder, or part of a
larger repository that also holds the tools, they count as inside.

- **[gitleaks](https://github.com/gitleaks/gitleaks)** — improves SecretsAgent accuracy. Falls back to LLM-only if it is not installed.
- **[lizard](https://github.com/terryyin/lizard)** (`pip install lizard`) — provides precise cyclomatic complexity metrics to ComplexityAgent. Falls back to LLM estimation if not installed.

Create `.aiignore` in your repo root to exclude files from every review (gitignore syntax):

```
dist/
build/
*.min.js
**/__snapshots__/
calibration/fixtures/
```

Negation patterns (`!`) are supported — a file matching `!important.log` is kept even if it also matches a preceding exclude pattern:

```
*.log
!important.log
```

A renamed or copied file is excluded only if both its old and its new name match.

## Guardrails

| Guardrail                     | CLI flag                             | Default                                                        |
| ----------------------------- | ------------------------------------ | -------------------------------------------------------------- |
| Diff size limit               | `--max-lines`                        | 2000 lines                                                     |
| Per-agent timeout             | `--timeout`                          | 180 s (scaled up to 2x for large diffs)                        |
| Transient failure retry       | `--retry-attempts` / `--retry-delay` | 2 attempts, 2 s backoff                                        |
| Severity gating               | `--fail-on`                          | high                                                           |
| Path exclusions               | `--ignore` / `.aiignore`             | —                                                              |
| Prompt injection sanitization | `--no-sanitize` to disable           | enabled                                                        |
| Hallucination cross-check     | always on                            | Critical/High require corroboration or ≥60% confidence         |
| Finding deduplication         | always on                            | same file:line across agents merged with `corroboratingAgents` |

A gitleaks or npm-audit finding is never merged into another agent's finding.

## Confidence Scoring

Each agent self-reports a `confidence` value (0–100) alongside each finding. The orchestrator uses confidence + corroboration together:

- **Corroborated** finding (≥2 agents at same file±5 lines): kept at original severity
- **Solo Critical + confidence ≥ 60**: kept as Critical
- **Solo Critical + confidence < 60**: downgraded to High
- **Solo High (any confidence)**: downgraded to Medium

Confidence is shown in the markdown report next to each finding.

## Known Limitations

**No run covers every property of a change.** What the report can and cannot support:

| Basis                | Properties                                                                                                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checked by a tool    | Secrets in the changed files found in the project folder (gitleaks, `secrets` agent), and known vulnerabilities in npm packages if the root `package.json` or `package-lock.json` changed (npm audit, `dependencies` agent) |
| Opinion of the model | Everything else in the [agent table](#agents). Complexity uses lizard's measurements if it is installed, but the model judges them                                                                                          |
| Not examined         | Accessibility                                                                                                                                                                                                               |

**A tool runs only if its agent is selected.** The `ui` profile has neither of these two agents, `fast` and
`change-review` have no `dependencies` agent, and `--agents` can leave out both. If the agent runs but
its tool is missing or gives no usable result, a model looks instead and `toolAvailability` says so.

**`migration-safety` does not run for every migration.** For example, one that is only deleted or renamed may not
select it, and the report does not say so.

**gitleaks and npm audit read the files in the project folder, not the diff.** Their results describe the
reviewed change only if that folder contains it. With `--diff` and a different checkout, the report can
show a completed tool check of other content. `used` in `toolAvailability` says that the tool ran on the files
it was given. It does not prove that every changed file was scanned. For example, gitleaks is not given binary
files, files of which only the name or mode changed, files that your exclude rules match, files past
`--max-lines`, changed files missing from the folder, or files whose name ACR could not read.

**Line counts show what was sent to the model, not what it processed.** "Reviewed 2000/6579 lines" and
`truncation.keptLines` count diff lines sent for review. ACR does not check whether a prompt fitted in the
context window set in Ollama, so a run with no truncation notice does not prove that the model read
every line. Before you raise `--max-lines`, make sure that the context window is large enough.

Nothing weighs the findings as a whole: they are merged, ranked and capped by fixed rules. The report
does not say which commit or diff it is about, so record that yourself if you keep it as evidence.

**Absence-claims can be wrong when the missing thing exists outside the diff hunk.** A finding
shaped like "no validation exists," "field can be left empty," or "missing error handling" is
only checking what's visible in the diff hunk it was given — if the actual check (a validator, a
guard, error handling) exists elsewhere in the same file, untouched by the diff, the agent has no
way to see it and can report a false positive. This was investigated directly, not assumed: three
separate mitigations were built and tested against a real reported case (a Flutter password-reset
form where `adversarial` claimed no empty-password validation existed, when a validator was
present a few lines outside the diff hunk) —

1. **Post-hoc re-verification** (send the full file to a second model, ask it to confirm the claim
   against the full file): unreliable (2/5 on synthetic cases, including a dangerous false-clear
   where the verifier confused two different functions) and slow (48–232s per call).
2. **Full-file context at generation time** (give the agent the full file up front): made no
   improvement on the real case — the agent still made the false claim in 3/3 test runs (worse
   than the 1/3 baseline rate), even once explicitly instructed to cross-check absence claims
   against the full file before reporting them. In one run it explicitly quoted the validator it
   was given and still concluded submission wasn't blocked.
3. **Deterministic confidence-capping** (flag absence-shaped findings by keyword and lower their
   reported confidence, no LLM call): rejected before shipping — tested against this project's own
   recent real findings, the keyword match fired on the majority of _unrelated, well-grounded_
   findings (a Critical command-injection finding, IDOR, insecure deserialization), which would
   have done more harm than the problem it targets.

No reliable automated mitigation currently exists for this failure class. Treat findings from
`adversarial` (and any other agent) that claim something is absent/missing with extra skepticism,
and verify manually against the full file before treating one as blocking. See
`docs/superpowers/specs/2026-08-17-absence-claim-investigation.md` for the full investigation.

## Integration Contract (PMB / MB / CI)

When calling ACR from another tool (PMB's `/change-review`, a CI script, or any JSON consumer), use these stable invocation patterns:

```bash
# Full change review with memory-bank context — write to state file
ai-review-agent --profile change-review --context memory-bank --format json \
  --out .memory-bank/state/reviews/latest.json

# Fast gate (no Ollama context overhead)
ai-review-agent --profile fast --context none --format markdown

# Security audit with SARIF upload
ai-review-agent --profile security --format sarif --out ai-review.sarif
```

Every `--format json` response includes a stable envelope:

```json
{
  "schemaVersion": "ai-review-agent/v1",
  "toolVersion": "2.0.2",
  "profile": "change-review",
  "findings": [],
  "testFiles": [],
  "summary": { "totalFindings": 0, "bySeverity": {}, "byAgent": {}, "durationMs": 300000 },
  "agentStatus": { "security": "ok", "correctness": "timeout" },
  "sanitizer": { "enabled": true, "applied": false, "redactedLines": 0, "warnings": [] },
  "filteredFiles": { "security": ["docs/notes.md"] },
  "context": { "mode": "memory-bank", "filesLoaded": [], "truncated": false, "estimatedTokens": 0 },
  "timings": [
    {
      "diffLines": 900,
      "effectiveTimeoutMs": 240000,
      "durationMs": 300000,
      "agents": [
        {
          "name": "security",
          "elapsedMs": 121300,
          "attemptMs": 121300,
          "attempts": 1,
          "status": "ok"
        }
      ]
    }
  ]
}
```

- `schemaVersion` is bumped on breaking schema changes — parse this to detect incompatible versions.
- `profile` is `null` when `--agents` was used instead of `--profile`.
- `agentStatus` maps each agent that ran to `"ok"`, `"timeout"`, `"parse-error"` or `"error"`.
  **This is the field to check before trusting a clean result** — any non-`"ok"` value means that
  agent contributed nothing, and it is what drives exit code `2`. A run can report zero findings
  because the code is clean or because every agent failed; only this field distinguishes them.
- `agentsPlanned` is how many agents the run scheduled for this diff. If `agentStatus` lists fewer,
  the others never ran. Under `--chunk` it is the largest number scheduled for any one chunk, or the
  number of agents in `agentStatus` if that is higher.
- `earlyExit` only appears when `--fail-fast` stopped the run: `{ "stoppedAt": "<agent>" }`. That can
  be the last agent, so compare `agentsPlanned` with `agentStatus` to see whether any were missed.
- `truncation` only appears when the diff was cut at `--max-lines`:
  `{ "truncated": true, "originalLines": 6578, "keptLines": 2000 }`. Lines are counted after ignored
  files and binary patch data are removed. With `--chunk` it appears if any chunk was cut, and both
  numbers cover the whole diff: lines in chunks that never ran count in `originalLines` only.
- `chunking` only appears when `--chunk` split the review: `{ "total": 5, "reviewed": 2 }`. `reviewed`
  counts the chunks that ran, so `reviewed` equal to `total` does not prove full coverage: a chunk
  can still have been cut (see `truncation`) or had agents fail (see `agentStatus`).
- `toolAvailability` reports `gitleaks`, `npmAudit` and `lizard`, each only if its agent completed:
  `"used"`, `"partial"` (it covered only part of the diff), `"unavailable-llm-fallback"` (the model
  worked without it) or `"not-applicable"`.
- `testFiles` is always present and empty unless `--suggest-tests` or `--write-tests` was passed.
  Each entry is `{ path, content, framework }`. A default run never writes files.
- `policy` only appears when at least one agent was skipped by policy rules. An agent is listed
  only if **every** changed file matched its excludes — under `--chunk`, only if that held for
  every chunk.
- `filteredFiles` only appears when an `agentPolicy` exclude removed file sections from an
  agent's input **without** skipping the agent outright, and maps that agent to the paths it
  never saw. **Check it alongside `agentStatus` before trusting a clean result**: those agents
  ran and reported honestly on a reduced diff, so nothing in `findings` or `agentStatus` shows
  the gap. It is the common case, not the rare one — a partial match leaves `policy` empty, so
  a diff mixing excluded and non-excluded files lands here rather than there.
- `context` only appears when `--context memory-bank` is active.
- `timings` carries **one row per review pass**. Without `--chunk` there is exactly one; with
  `--chunk` there is one per chunk, concatenated in order — never summed. Every result this tool
  produces has the field; it is optional in the schema only because results archived before it
  existed do not. `summary.durationMs` remains the aggregate across all passes.

  Read it per row. `effectiveTimeoutMs` is the ceiling that pass's agents were held to. By
  default it scales with `diffLines`, so it legitimately differs between rows; passing `--timeout`
  disables scaling and every row then shows the value you set. Each agent carries **two**
  durations, and the difference matters:

  - `attemptMs` — the **longest** single attempt. **This is the only one comparable to
    `effectiveTimeoutMs`**, because the timeout is applied per attempt. Longest rather than last,
    so a slow attempt followed by a quick successful retry still shows the slow one.
  - `elapsedMs` — wall time the caller waited, spanning every retry attempt plus the backoff
    between them. With `attempts > 1` it can exceed the ceiling without any attempt approaching it.

  So to answer "did any agent come close to its timeout?", compare `attemptMs` against
  `effectiveTimeoutMs` and check `status`. For `status: "timeout"`, `attemptMs` is the ceiling
  itself rather than how long the agent would have taken. A run-level summary of each pass is also
  written to stderr as that pass completes, so a long chunked run reports progress instead of only
  at the end; the per-agent detail above is in the envelope only.

## Development

```bash
npm run check                           # full local gate: tests + typecheck + build + format check + eslint
npm test                                # unit tests only — no Ollama needed
npm run typecheck                       # 0 TypeScript errors
npm run build                           # compile to dist/
INTEGRATION=1 npm run test:integration  # e2e pipeline — requires Ollama + devstral
npm run calibrate                       # calibration suite — requires Ollama + devstral (~15-20 min)
```
