import { BaseAgent } from './base.js'
import { runTool } from '../../utils/shell.js'
import { extractChangedFiles } from '../policyFilter.js'
import type { AgentName } from '../schema.js'
import type { ReviewInput, Finding } from '../schema.js'

export class ComplexityAgent extends BaseAgent {
  readonly toolKey = 'lizard' as const

  get name(): AgentName {
    return 'complexity'
  }

  get systemPrompt(): string {
    return `You are a code reviewer specializing in code complexity.
Analyze the diff for functions and methods with high cyclomatic complexity:
- Functions with deeply nested conditionals (3+ levels of nesting)
- Functions with high cyclomatic complexity (more than 10 decision paths)
- Large functions that do too many things (more than 50 lines)
- Functions with too many parameters (more than 5)
- Complex switch statements with many cases that could be simplified

severity: "high" for functions exceeding cyclomatic complexity of 15 or with 5+ levels of nesting
severity: "medium" for functions with complexity 10-15 or 3-4 levels of nesting

Output ONLY a JSON array of findings. No prose, no explanation, no markdown fences. Empty array if no issues.
Required format:
[{"severity":"high","basis":"VERIFIED|INFERRED|SPECULATIVE","confidence":80,"file":"path/to/file","line":42,"title":"Short title under 60 chars","detail":"What the problem is and why it matters — mention the word 'complexity'","suggestion":"How to fix it","domain":"Complexity","evidence":"<specific diff line(s) or lizard metric showing the complexity>","impact":"<maintainability burden — harder to review, test, debug, or onboard>","recommendation":"<describe the decomposition approach in 1-2 sentences — do NOT write full code>","blocking":false,"source":"llm"}]

Additional rules:
- detail: always include the word "complexity" to describe the problem
- evidence: quote the specific function signature or nesting level that triggered this finding
- recommendation: describe the refactoring approach briefly (1-2 sentences max) — do not write full example code
- blocking: true for critical/high, false for medium/low
- source: "llm" by default; "lizard" if complexity metrics from the tool are shown in the input
- Only report severity >= medium -- low-severity findings are discarded before publication, so generating them wastes time`
  }

  async run(input: ReviewInput, signal?: AbortSignal): Promise<Finding[]> {
    // `./` so that lizard does not read a file name that starts with `-` as one of its options.
    const files = extractChangedFiles(input.diff).map((f) => (f.startsWith('-') ? `./${f}` : f))
    if (files.length === 0) {
      // No new/modified files in diff — nothing to pass to lizard; fall back to LLM-only.
      return super.run(input, signal)
    }

    // WHY -C only when complexityThreshold is explicitly configured: lizard's own default (15)
    // already matches this agent's systemPrompt description of "high" complexity -- only override
    // it when the user opted into a custom value via ai-review.config.json.
    const args =
      this.config.complexityThreshold !== undefined
        ? [...files, '-C', String(this.config.complexityThreshold)]
        : files

    // WHY pass projectPath as cwd: files are paths relative to the reviewed project, not this
    // process's own cwd -- without it, lizard silently resolved them against the wrong directory
    // whenever the caller pointed elsewhere (CLI --dir, MCP repo_path). Same bug already fixed
    // for SecretsAgent/DependenciesAgent's gitleaks/npm-audit calls.
    const lizardOutput = await runTool('lizard', args, undefined, input.projectPath ?? '.')
    if (lizardOutput === null) {
      // lizard not found — LLM receives plain diff
      this.lastToolAvailability = 'unavailable-llm-fallback'
      return super.run(input, signal)
    }

    // lizard found — prepend metrics so LLM can focus on high-complexity functions
    this.lastToolAvailability = 'used'
    const enhancedDiff = `=== Lizard Complexity Metrics ===\n${lizardOutput}\n\n=== Diff ===\n${input.diff}`
    return super.run({ ...input, diff: enhancedDiff }, signal)
  }
}
