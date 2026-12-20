# Codebase Inventory: Key Source Files, Plan & Spec Documents, Shipped Capabilities

Moved from `memory-bank/techContext.md` on 2026-12-07 (PR 3 of the startup-context work) to cut
the context every session loads; that file keeps a pointer in its "Codebase Inventory" section. The
text moved word for word except one heading level, and four lines found stale when it moved were
corrected: the `runner.ts` timeout row, the CLI flag list, the calibration pointer and the npm
line. The VS Code distribution bullet, an open product call, stayed in `techContext.md`. Read this
when you need a source file's role, a plan or spec document, what has shipped, or the npm release
and Trusted Publishing setup. **For CLI flags, `README.md`'s Usage table is authoritative.** This
file has no review cycle: the version-bound facts below (agent count, lint warnings, npm version)
are as of the move, so re-verify them at their source before relying on them.

## Key Source Files

| File                             | Purpose                                                                     |
| -------------------------------- | --------------------------------------------------------------------------- |
| `src/core/schema.ts`             | All shared types: Finding, Severity, Category                               |
| `src/core/config.ts`             | ReviewConfig + loadConfig() with project override                           |
| `src/core/llm/provider.ts`       | LLMProvider interface                                                       |
| `src/core/llm/ollamaProvider.ts` | Ollama HTTP client + think-tag stripping                                    |
| `src/core/agents/base.ts`        | BaseAgent abstract class + 4-stage JSON parse                               |
| `src/core/parsing.ts`            | `validateAndNormalizeFindings()`, split out of BaseAgent (SRP)              |
| `src/core/contextLoader.ts`      | Memory-bank context; warns on stderr when `nomic-embed-text` is unavailable |
| `vscode-extension/src/runner.ts` | Subprocess driver; wall-clock timeout from `calculateSubprocessTimeoutMs`   |

## Plan & Spec Documents

| File                                                                       | Purpose                                                                                                          |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `docs/superpowers/specs/2026-06-04-ai-code-review-agent-design.md`         | Full design spec                                                                                                 |
| `docs/superpowers/plans/2026-06-04-ai-code-review-agent.md`                | 16-task implementation plan                                                                                      |
| `docs/superpowers/plans/2026-08-31-corroboration-downgrade-measurement.md` | Approved, unstarted: A/B the orchestrator severity downgrade. Also parks the unverified grammar-decoding thread. |

## Shipped Capabilities

This is a standing inventory of what exists, not session state — `activeContext.md`'s own
frontmatter scopes it to focus, blockers and next steps, and holding this list there is what kept
that file pinned against its 150-line cap.

- Full 16-agent swarm (15 default + testgen opt-in): all specialists + OrchestratorAgent
- `SwarmRunner` with policy filtering, context injection, sanitizer, sequential/parallel execution
- CLI: flags are listed in `README.md`'s Usage table, the authoritative list
- Finding schema: domain, evidence, impact, recommendation, blocking, source, lineEnd (MB/PMB-aligned)
- Semantic context: `--context-mode semantic` uses nomic-embed-text to rank memory-bank files by diff similarity
- Policy layer: `agentPolicy` per-agent include/exclude glob path filtering
- `.aiignore` negation patterns: `!pattern` overrides excludes (gitignore-style)
- ESLint (`npm run lint:eslint`) — 0 warnings, included in `npm run check`
- Calibration: `calibrate.yml` is disabled (the self-hosted runner was retired 2026-11-09); run
  `npm run calibrate` locally. It is nondeterministic — the guidance for reading a single run lives
  in `activeContext.md`'s Current Focus.
- `npm run test:docker` is the fallback when native modules will not load (Smart App Control) or CI
  is unreliable. Key source files are tabulated under "Key Source Files" above.
- `SecretsAgent`/`DependenciesAgent` use gitleaks/`npm audit` directly when available, skipping the
  LLM entirely; `ReviewResult.toolAvailability` surfaces degraded and partial runs (markdown, SARIF,
  and MCP), merged across chunks rather than last-chunk-wins
- ACR's own code in `src/` starts programs only through `runTool` and `runGit` (`src/utils/shell.ts`), which
  look for the program outside the project (`src/utils/toolPath.ts`) and keep git and npm from starting one the
  project names. A test enforces that `src/` starts programs nowhere else
- **GitHub repo**: https://github.com/unyieldingclaw-dev/ai-code-review-agent
- **npm**: `ai-review-agent@1.15.0` via Trusted Publishing (OIDC), SLSA v1 provenance attached;
  `main` has unreleased fixes since `v1.15.0` (`git log v1.15.0..main -- src`).
  `release.yml` has no npm secret dependency — `id-token: write` + the
  Trusted Publisher relationship on npmjs.com suffices; `npm install -g npm@latest` runs early
  (OIDC needs npm >= 11.5.1).
