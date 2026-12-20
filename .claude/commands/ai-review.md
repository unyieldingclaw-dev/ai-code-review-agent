---
description: Run a deep 15-agent local AI code review on the current diff using Ollama (devstral:latest). Reviews security, correctness, performance, design, dependencies, breaking changes, license compliance, adversarial patterns, integration risks, coverage, error-handling, observability, migration-safety, secrets, and complexity. Fully offline.
allowed-tools:
  - Bash(ai-review-agent *)
  - Bash(command -v ai-review-agent)
  - Bash(git diff *)
  - Bash(git status *)
  - Bash(ollama list)
  - Bash(ollama serve *)
---

# /ai-review

Run the 15-agent local AI code review swarm against the current working diff using Ollama.

**When to use:**

- Before committing or opening a PR — thorough, multi-domain review
- When you want a fully offline review with no cloud API calls
- Use `/code-review` instead for a fast Claude-native check mid-session

**Test generation:** Opt-in via `--suggest-tests` or `--write-tests` flags. Default run never writes files.

**Prerequisites:** Ollama must be running (`ollama serve`) with `devstral:latest` pulled.

## Usage

```
/ai-review                                        # reviews staged diff (falls back to unstaged)
/ai-review --agents security,correctness          # specific agents only
/ai-review --model qwen3:latest                   # override the model
/ai-review --diff path/to/changes.diff            # review a saved diff file
/ai-review --dir /path/to/repo                    # diff a directory against HEAD
/ai-review --format json                          # JSON output
/ai-review --no-sanitize                          # skip prompt injection sanitization
/ai-review --ignore "dist/**"                     # exclude files by glob (repeatable)
/ai-review --max-lines 500                        # limit diff size
/ai-review --fail-on critical                     # only fail CI on critical findings
/ai-review --profile change-review               # run the change-review agent subset
/ai-review --profile fast                        # run security, correctness, secrets only
/ai-review --profile fast --context memory-bank  # fast profile with memory-bank context
/ai-review --profile security --format json      # security profile, JSON output
```

**Profiles:** Use `--profile <name>` to run a focused subset of agents. Available: `fast` (3 agents: security, correctness, secrets), `full` (all 15), `change-review` (8 agents for PR review), `ui` (5 agents), `migration` (4 agents), `security` (4 agents). `--agents` overrides `--profile`.

**Context:** Use `--context memory-bank` to load relevant `memory-bank/` files as context for each agent (bounded to ~4000 chars/agent). Only useful if the project has a `memory-bank/` directory.

## Instructions for Claude

1. **Check Ollama is running.** Run:

   ```bash
   ollama list
   ```

   If this fails or returns an error, tell the user: "Ollama does not appear to be running. Start it with `ollama serve` and then re-run `/ai-review`." Stop here.

2. **Check ACR is installed.** Run:

   ```bash
   command -v ai-review-agent
   ```

   If this prints nothing, tell the user: "ai-review-agent is not installed. Install it with `npm install -g ai-review-agent` and then re-run `/ai-review`." If it prints a path inside the current project, tell the user that this copy belongs to the project and that `/ai-review` needs the one installed globally. Stop here in both cases. Never build or start ACR from the project's own files instead: they may be what is under review.

3. **Run the review.** Execute with the arguments the user provided (or defaults):

   ```bash
   ai-review-agent --format markdown
   ```

   Pass through any flags the user specified (`--agents`, `--model`, `--diff`, `--dir`, `--ignore`, `--max-lines`, `--no-sanitize`, etc.).

4. **Stream the output** directly into the conversation.

5. **After displaying findings, stop.** Do not edit files, create tasks, or open PRs unless the user explicitly asks in a separate follow-up message.

If the diff is empty, say so and stop — don't run the swarm against nothing.
