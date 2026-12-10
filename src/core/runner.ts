import type { LLMProvider } from './llm/provider.js'
import type { ReviewConfig } from './config.js'
import type {
  AgentName,
  Severity,
  Finding,
  ReviewInput,
  ReviewResult,
  CoverageGap,
  GeneratedTestFile,
  AgentProgressEvent,
  SanitizerMetadata,
  AgentStatus,
  TruncationMetadata,
  DroppedHallucinatedFinding,
  DroppedCoverageGap,
  ToolAvailabilityMetadata,
  EvidenceCheckFilterMetadata,
  AgentTiming,
  RunTiming,
} from './schema.js'
import { SEVERITY_RANK } from './schema.js'
import { formatRunTiming } from './timingReport.js'
import { classifyAgentError } from './parsing.js'
import { runEvidenceChecks } from './evidenceVerifier.js'
import { loadAgentContext, loadAgentContextSemantic } from './contextLoader.js'
import type { ContextResult } from './contextLoader.js'
import { loadIgnorePatterns, filterDiff } from './ignoreFilter.js'
import { omitBinaryPatches, describeBinaryOmission } from './diffSplit.js'
import { evaluatePolicy, extractChangedFiles } from './policyFilter.js'
import { sanitizeDiff, sanitizeText } from './sanitizer.js'
import { normalizeFilePath, stripDiffPrefix } from './filePath.js'
import { BreakingChangeAgent } from './agents/breakingChange.js'
import { LicenseComplianceAgent } from './agents/licenseCompliance.js'
import { BaseAgent } from './agents/base.js'
import { SecurityAgent } from './agents/security.js'
import { PerformanceAgent } from './agents/performance.js'
import { CorrectnessAgent } from './agents/correctness.js'
import { DesignAgent } from './agents/design.js'
import { DependenciesAgent } from './agents/dependencies.js'
import { CoverageAnalystAgent } from './agents/coverageAnalyst.js'
import { TestGenAgent } from './agents/testGen.js'
import { AdversarialAgent } from './agents/adversarial.js'
import { IntegrationScoutAgent } from './agents/integrationScout.js'
import { OrchestratorAgent } from './agents/orchestrator.js'
import { ErrorHandlingAgent } from './agents/errorHandling.js'
import { ObservabilityAgent } from './agents/observability.js'
import { MigrationSafetyAgent, hasMigrationFiles } from './agents/migrationSafety.js'
import { SecretsAgent } from './agents/secrets.js'
import { ComplexityAgent } from './agents/complexity.js'

// WHY an AbortController instead of a bare Promise.race: race() never cancels the losing
// side, so when the timer wins, fn()'s in-flight fetch to Ollama kept running server-side for
// up to its own internal timeout (5 minutes) after the runner had already given up on it. Each
// retry then added another live, uncancelled request on top instead of replacing the abandoned
// one, compounding contention under load. Calling controller.abort() when the timer fires lets
// fn() (via OllamaProvider.chat's `signal` option) actually stop the request it's waiting on.
function withTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  ms: number,
  agentName: string
): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error(`Agent ${agentName} timed out after ${ms}ms`))
    }, ms)
  })
  // WHY .finally(clearTimeout): without this, a successful fn() left the timer running --
  // harmless before this diff (it just rejected an unconsumed promise), but now it also fires
  // a pointless controller.abort() after the call already succeeded. Clearing on either
  // outcome (fn() wins or the timer wins) stops the dangling abort; clearing an already-fired
  // timer is a no-op, so this is safe on both paths.
  return Promise.race([fn(controller.signal), timeoutPromise]).finally(() => clearTimeout(timer))
}

// What the caller needs to interpret a duration, filled in by withRetryTimeout as it goes.
//
// WHY this exists at all: the wall time a caller measures around withRetryTimeout spans EVERY
// attempt plus the backoff between them, while `timeoutMs` is the budget for a SINGLE attempt.
// Rendering those two side by side invites the exact misreading this instrumentation was built
// to stop -- an agent that parse-errored once and then succeeded shows an elapsed larger than
// its own ceiling with status 'ok', which reads as "the ceiling is too low" when no attempt came
// near it. Measured before the fix: a 300 ms ceiling, 1015 ms elapsed, status 'ok'.
//
// `maxAttemptMs` is the LONGEST single attempt, and the choice of longest-over-last is the
// whole point. The question this feeds is "did any attempt approach the ceiling", so the answer
// has to survive a later attempt that was quick. Recording the last attempt instead loses
// exactly the evidence worth having: an agent that runs most of its budget, returns unparseable
// JSON, then succeeds quickly on retry would report only the quick attempt -- and a reader
// following README's "compare attemptMs against effectiveTimeoutMs" concludes nothing came
// close, when something nearly hit the ceiling. That is the original misreading arrived at from
// the opposite direction, and the first version of this fix traded one for the other.
//
// There is no `lastAttemptMs` because nothing needs it: `status` is set by the caller from the
// success or the thrown error, not from here. And since #63 stopped retrying timeouts, a
// timed-out agent has exactly one attempt, so for it longest and last are the same value.
interface AttemptStats {
  attempts: number
  maxAttemptMs: number
}

async function withRetryTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  agentName: string,
  attempts: number,
  backoffMs: number,
  stats: AttemptStats
): Promise<T> {
  let lastErr: Error = new Error('no attempts made')
  for (let i = 0; i < attempts; i++) {
    const attemptStart = Date.now()
    try {
      // `finally` rather than a write on each branch: "recorded on success AND failure, never
      // stale" is the property the per-attempt figure rests on, and this makes it structural
      // instead of two copies a later edit can silently desynchronise.
      try {
        return await withTimeout(fn, timeoutMs, agentName)
      } finally {
        stats.attempts = i + 1
        stats.maxAttemptMs = Math.max(stats.maxAttemptMs, Date.now() - attemptStart)
      }
    } catch (err) {
      lastErr = err as Error
      // WHY a timeout is not retried, while every other failure still is: a retry re-runs the
      // agent with the *same* budget, so a timeout is the one failure a retry cannot plausibly
      // fix -- the budget was already exhausted once. What it does instead is double the wall
      // time before the user is told anything. Measured: a 100ms budget with the default
      // retryAttempts: 2 reports back in 2217ms (100 + 2000 backoff + 100), and at the scaled
      // 282s ceiling a CPU-only host waits ~566s per agent to be told the same thing it could
      // have been told at 282s.
      //
      // Failing fast is only defensible because a timeout is already actionable: it classifies
      // as 'timeout', and cli/formatter.ts answers that with "raise --timeout or reduce
      // --max-lines". The user gets the remedy sooner rather than a longer wait to the same
      // dead end.
      //
      // Accepted tradeoff: a *transient* stall that happens to consume the whole budget no
      // longer gets a second chance. That is the cost of not paying 2x on the systematic case,
      // which is the one measured in the wild. Classification is reused from parsing.ts rather
      // than re-testing the message here, so the two definitions cannot drift apart.
      if (classifyAgentError(lastErr) === 'timeout') break
      if (i < attempts - 1) {
        console.warn(
          `[ai-review] Agent ${agentName} failed (attempt ${i + 1}/${attempts}): ${lastErr.message} — retrying in ${backoffMs}ms`
        )
        await new Promise((r) => setTimeout(r, backoffMs))
      }
    }
  }
  throw lastErr
}

function buildAgents(config: ReviewConfig, provider: LLMProvider): BaseAgent[] {
  const builders = new Map<AgentName, () => BaseAgent>([
    ['security', () => new SecurityAgent(provider, config)],
    ['performance', () => new PerformanceAgent(provider, config)],
    ['correctness', () => new CorrectnessAgent(provider, config)],
    ['design', () => new DesignAgent(provider, config)],
    ['dependencies', () => new DependenciesAgent(provider, config)],
    ['adversarial', () => new AdversarialAgent(provider, config)],
    ['integration', () => new IntegrationScoutAgent(provider, config)],
    ['breaking-change', () => new BreakingChangeAgent(provider, config)],
    ['license', () => new LicenseComplianceAgent(provider, config)],
    ['error-handling', () => new ErrorHandlingAgent(provider, config)],
    ['observability', () => new ObservabilityAgent(provider, config)],
    ['migration-safety', () => new MigrationSafetyAgent(provider, config)],
    ['secrets', () => new SecretsAgent(provider, config)],
    ['complexity', () => new ComplexityAgent(provider, config)],
  ])
  return config.agents
    .filter((a) => a !== 'testgen' && a !== 'coverage')
    .flatMap((a) => {
      const build = builders.get(a)
      if (!build) {
        console.warn(`[ai-review] Unknown agent "${a}" — skipping`)
        return []
      }
      return [build()]
    })
}

// Drops file sections matching .aiignore (under projectPath) or ignorePaths. One implementation
// for preprocessDiff and runChunked: the chunked path must drop exactly what each chunk's own
// preprocessDiff would, or its omission counts describe files that were never review input.
// `ignorePaths` may be undefined only for test doubles that stand in for a SwarmRunner.
export function applyIgnoreFilter(
  diff: string,
  projectPath: string | undefined,
  ignorePaths: readonly string[] | undefined
): string {
  const extra = [...(ignorePaths ?? [])]
  if (!projectPath && extra.length === 0) return diff
  const patterns = loadIgnorePatterns(projectPath ?? '', extra)
  return patterns.excludes.length > 0 ? filterDiff(diff, patterns) : diff
}

// Linear scale from baseTimeoutMs (diffLines <= 0) up to baseTimeoutMs * TIMEOUT_SCALE_CAP
// (diffLines >= maxDiffLines) -- a diff at the truncation point needs meaningfully more time
// than a small one, but a flat timeout gave every diff the same budget regardless of size.
const TIMEOUT_SCALE_CAP = 2

export function scaleAgentTimeout(
  baseTimeoutMs: number,
  diffLines: number,
  maxDiffLines: number
): number {
  if (maxDiffLines <= 0) return baseTimeoutMs
  const ratio = Math.min(1, Math.max(0, diffLines / maxDiffLines))
  return Math.round(baseTimeoutMs * (1 + (TIMEOUT_SCALE_CAP - 1) * ratio))
}

export function recordToolAvailability(
  agent: BaseAgent,
  toolAvailability: ToolAvailabilityMetadata
): void {
  if (agent.toolKey && agent.lastToolAvailability) {
    toolAvailability[agent.toolKey] = agent.lastToolAvailability
  }
}

// CoverageGap[] bypasses OrchestratorAgent.synthesize() entirely -- it's set directly from the
// coverage agent's own output and never passed through synthesize's filterNonexistentFiles,
// the defense that already protects Finding[] by dropping anything whose file isn't in the
// diff's real changed files. Without an equivalent check here, a hallucinated or malicious
// gap.file (e.g. "../../../.." via a poisoned testOutputDir, or any other out-of-diff path)
// flows straight into TestGenAgent's deriveTestPath, which does zero path sanitization, and
// from there into --write-tests's writeFileSync call. Shares normalizeFilePath/stripDiffPrefix
// with orchestrator.ts's filterNonexistentFiles so both defenses treat the same a/-b/-prefix-echo
// case identically instead of drifting apart.
// dropped is an optional sink the caller can pass to collect gaps this filter drops, so they can
// be surfaced in the report instead of only logged -- mirrors filterNonexistentFiles's own
// dropped? param in orchestrator.ts; no-op to omit it.
export function filterCoverageGaps(
  gaps: CoverageGap[],
  changedFiles: string[],
  dropped?: DroppedCoverageGap[]
): CoverageGap[] {
  const changedSet = new Set(changedFiles.map((p) => normalizeFilePath(p)))
  return gaps.filter((g) => {
    const normalized = normalizeFilePath(g.file)
    if (changedSet.has(normalized) || changedSet.has(stripDiffPrefix(normalized))) return true
    dropped?.push({ file: g.file, functionName: g.functionName })
    console.error(
      `[ai-review] dropped coverage gap for "${g.file}" -- not in the reviewed diff ` +
        `(likely a hallucinated or malicious path)`
    )
    return false
  })
}

function shouldEarlyExit(config: ReviewConfig, allFindings: Finding[]): boolean {
  if (!config.failFast) return false
  const level = config.failOn ?? 'high'
  if (level === 'never') return false
  if (level === 'any') return allFindings.length > 0
  return allFindings.some((f) => SEVERITY_RANK[f.severity] >= SEVERITY_RANK[level as Severity])
}

export class SwarmRunner {
  private readonly orchestrator: OrchestratorAgent
  private readonly testGen: TestGenAgent

  // verifierProvider is a separate, optional LLMProvider (not derived from `provider` or
  // `config` internally) because cross-model evidence verification only works if the verifier
  // has no memory of the original claim -- reusing `provider` would defeat that. Optional
  // because the feature is opt-in (config.verifyEvidence, default false); callers only
  // construct and pass a verifierProvider when the flag is on (see cli/index.ts, Task 7).
  constructor(
    private readonly config: ReviewConfig,
    private readonly provider: LLMProvider,
    private readonly verifierProvider?: LLMProvider
  ) {
    this.orchestrator = new OrchestratorAgent(config)
    this.testGen = new TestGenAgent(provider, config)
  }

  // Read by runChunked, so the chunks it prepares and the omissions it reports exclude the same
  // ignored files that preprocessDiff will drop from each chunk.
  get ignorePaths(): readonly string[] {
    return this.config.ignorePaths
  }

  // Handles ignore filtering, binary payload omission, sanitization, and diff truncation.
  // Returns the (possibly modified) input and sanitizer metadata.
  private async preprocessDiff(
    input: ReviewInput,
    binaryReported: boolean
  ): Promise<{
    input: ReviewInput
    sanitizerMeta: SanitizerMetadata
    truncationMeta: TruncationMetadata
  }> {
    // Path exclusions — filter files matching .aiignore or config.ignorePaths
    input = {
      ...input,
      diff: applyIgnoreFilter(input.diff, input.projectPath, this.config.ignorePaths),
    }

    // Binary payloads -- before the size guard, so base85 lines no agent can read neither push
    // text past --max-lines nor fill the model's context. Under --chunk (binaryReported), runChunked
    // has already run this on the whole prepared diff and printed its counts once, so this pass
    // replaces nothing and prints nothing: it would see a different picture -- a damaged block
    // after an already-replaced span no longer follows a marker, while a section whose forward
    // block never parsed would be warned about a second time.
    const binary = omitBinaryPatches(input.diff)
    input = { ...input, diff: binary.diff }
    if (!binaryReported) for (const line of describeBinaryOmission(binary)) console.warn(line)

    // Prompt injection sanitization — strip LLM-manipulating patterns from added lines
    let sanitizerMeta: SanitizerMetadata
    if (this.config.sanitize !== false) {
      const sanitizeResult = sanitizeDiff(input.diff)
      for (const w of sanitizeResult.warnings) {
        console.warn(`[ai-review] ${w}`)
      }
      if (sanitizeResult.applied) {
        input = { ...input, diff: sanitizeResult.sanitized }
      }
      sanitizerMeta = {
        enabled: true,
        applied: sanitizeResult.applied,
        redactedLines: sanitizeResult.redactedLines,
        warnings: sanitizeResult.warnings,
      }
    } else {
      process.stderr.write(
        '[ai-review] WARNING: --no-sanitize is active. Prompt injection from diff content is not prevented.\n'
      )
      sanitizerMeta = { enabled: false, applied: false, redactedLines: 0, warnings: [] }
    }

    // Diff size guard — truncate oversized diffs before sending to agents.
    // originalLines/keptLines count the PREPARED diff (after ignore filtering and binary
    // omission, headers and placeholders included), not the packet the caller passed in.
    // Consequence for exit codes: their rules are unchanged (cli/index.ts), but a diff that was
    // over --max-lines only because of binary payload lines is no longer truncated, so the same
    // input that used to exit 3 can now exit 0. That is the intended outcome, not a regression:
    // the omitted lines were never reviewable, and the stderr omission line says they were left out.
    const diffLines = input.diff.split('\n').length
    let truncationMeta: TruncationMetadata = {
      truncated: false,
      originalLines: diffLines,
      keptLines: diffLines,
    }
    if (diffLines > this.config.maxDiffLines) {
      const excludedLines = diffLines - this.config.maxDiffLines
      console.warn(
        // WHY --chunk is still named FIRST: it keeps each pass at maxDiffLines, so prompt size per
        // LLM call is unchanged. Raising --max-lines instead grows a single prompt, which on
        // CPU-offloaded hardware is exactly what pushes agents past their timeout -- reported
        // externally as agents timing out at 181s while the same run was also being silently
        // truncated. WHY it no longer promises "the whole diff": --chunk splits only between file
        // sections, so one section longer than the limit is truncated with or without it, and this
        // message also prints inside a --chunk run, where that advice was already taken.
        `[ai-review] Diff truncated: ${excludedLines} of ${diffLines} lines were excluded ` +
          `(kept the first ${this.config.maxDiffLines}, the --max-lines limit). Findings past ` +
          `that point were never analyzed. --chunk splits a diff only between files, into passes ` +
          `of up to --max-lines lines each; a single file section longer than that is still ` +
          `truncated. Raising --max-lines reviews more in one larger pass (slower per agent, and ` +
          `more likely to hit --timeout on CPU-bound hardware).`
      )
      input = {
        ...input,
        diff: input.diff.split('\n').slice(0, this.config.maxDiffLines).join('\n'),
      }
      truncationMeta = {
        truncated: true,
        originalLines: diffLines,
        keptLines: this.config.maxDiffLines,
      }
    }

    return { input, sanitizerMeta, truncationMeta }
  }

  // Runs the coverage agent with progress reporting and error handling.
  // Returns findings, coverage gaps, and whether an early exit was triggered.
  private async runCoverageAgent(
    agent: CoverageAnalystAgent,
    input: ReviewInput,
    ctx: (name: AgentName) => Promise<ReviewInput>,
    total: number,
    index: number,
    agentStatus: Partial<Record<AgentName, AgentStatus>>,
    timeout: number,
    wouldStop: (findingsSoFar: Finding[]) => boolean,
    onProgress?: (e: AgentProgressEvent) => void
  ): Promise<{ findings: Finding[]; gaps: CoverageGap[]; earlyExit: boolean }> {
    const retryAttempts = this.config.retryAttempts
    const retryDelayMs = this.config.retryDelayMs

    onProgress?.({ phase: 'start', name: 'coverage', index, total })
    const startMs = Date.now()
    const stats: AttemptStats = { attempts: 0, maxAttemptMs: 0 }
    try {
      const coverageResult = await withRetryTimeout(
        async (signal) => agent.runForCoverage(await ctx('coverage'), signal),
        timeout,
        'coverage',
        retryAttempts,
        retryDelayMs,
        stats
      )
      const findings = coverageResult.findings
      const gaps = coverageResult.gaps
      const earlyExit = wouldStop(findings)
      agentStatus.coverage = 'ok'
      onProgress?.({
        phase: 'end',
        name: 'coverage',
        index,
        total,
        findings,
        elapsedMs: Date.now() - startMs,
        attempts: stats.attempts,
        attemptMs: stats.maxAttemptMs,
        earlyExit,
        status: 'ok',
      })
      return { findings, gaps, earlyExit }
    } catch (err) {
      agentStatus.coverage = classifyAgentError(err)
      console.warn(`[ai-review] Agent coverage timed out or failed: ${(err as Error).message}`)
      onProgress?.({
        phase: 'end',
        name: 'coverage',
        index,
        total,
        findings: [],
        elapsedMs: Date.now() - startMs,
        attempts: stats.attempts,
        attemptMs: stats.maxAttemptMs,
        status: agentStatus.coverage,
      })
      return { findings: [], gaps: [], earlyExit: false }
    }
  }

  // Sequential execution loop — runs agents one at a time, stopping on early exit.
  private async runAgentsSequential(
    agents: BaseAgent[],
    ctx: (name: AgentName) => Promise<ReviewInput>,
    baseIndex: number,
    total: number,
    agentStatus: Partial<Record<AgentName, AgentStatus>>,
    toolAvailability: ToolAvailabilityMetadata,
    timeout: number,
    wouldStop: (findingsSoFar: Finding[]) => boolean,
    onProgress?: (e: AgentProgressEvent) => void
  ): Promise<{ findings: Finding[]; earlyExitAgent?: AgentName }> {
    const retryAttempts = this.config.retryAttempts
    const retryDelayMs = this.config.retryDelayMs

    const findings: Finding[] = []
    let earlyExitAgent: AgentName | undefined
    let index = baseIndex

    for (const agent of agents) {
      index++
      onProgress?.({ phase: 'start', name: agent.name, index, total })
      const startMs = Date.now()
      const stats: AttemptStats = { attempts: 0, maxAttemptMs: 0 }
      try {
        const agentFindings = await withRetryTimeout(
          async (signal) => agent.run(await ctx(agent.name), signal),
          timeout,
          agent.name,
          retryAttempts,
          retryDelayMs,
          stats
        )
        findings.push(...agentFindings)
        recordToolAvailability(agent, toolAvailability)
        agentStatus[agent.name] = 'ok'
        const shouldStop = wouldStop(findings)
        onProgress?.({
          phase: 'end',
          name: agent.name,
          index,
          total,
          findings: agentFindings,
          elapsedMs: Date.now() - startMs,
          attempts: stats.attempts,
          attemptMs: stats.maxAttemptMs,
          earlyExit: shouldStop,
          status: 'ok',
        })
        if (shouldStop) {
          earlyExitAgent = agent.name
          break
        }
      } catch (err) {
        agentStatus[agent.name] = classifyAgentError(err)
        console.warn(
          `[ai-review] Agent ${agent.name} timed out or failed: ${(err as Error).message}`
        )
        onProgress?.({
          phase: 'end',
          name: agent.name,
          index,
          total,
          findings: [],
          elapsedMs: Date.now() - startMs,
          attempts: stats.attempts,
          attemptMs: stats.maxAttemptMs,
          status: agentStatus[agent.name],
        })
      }
    }

    return { findings, earlyExitAgent }
  }

  // Parallel execution block — runs all agents concurrently, collects findings.
  private async runAgentsParallel(
    agents: BaseAgent[],
    ctx: (name: AgentName) => Promise<ReviewInput>,
    baseIndex: number,
    total: number,
    agentStatus: Partial<Record<AgentName, AgentStatus>>,
    toolAvailability: ToolAvailabilityMetadata,
    timeout: number,
    onProgress?: (e: AgentProgressEvent) => void
  ): Promise<Finding[]> {
    const retryAttempts = this.config.retryAttempts
    const retryDelayMs = this.config.retryDelayMs

    const findings: Finding[] = []

    agents.forEach((agent, i) => {
      onProgress?.({ phase: 'start', name: agent.name, index: baseIndex + i + 1, total })
    })

    await Promise.allSettled(
      agents.map(async (agent, i) => {
        const agentIndex = baseIndex + i + 1
        const startMs = Date.now()
        // Declared per iteration, so concurrent agents cannot share or clobber one another's
        // counts -- the whole point of measuring per invocation.
        const stats: AttemptStats = { attempts: 0, maxAttemptMs: 0 }
        try {
          const agentFindings = await withRetryTimeout(
            async (signal) => agent.run(await ctx(agent.name), signal),
            timeout,
            agent.name,
            retryAttempts,
            retryDelayMs,
            stats
          )
          findings.push(...agentFindings)
          recordToolAvailability(agent, toolAvailability)
          agentStatus[agent.name] = 'ok'
          onProgress?.({
            phase: 'end',
            name: agent.name,
            index: agentIndex,
            total,
            findings: agentFindings,
            elapsedMs: Date.now() - startMs,
            attempts: stats.attempts,
            attemptMs: stats.maxAttemptMs,
            status: 'ok',
          })
        } catch (err) {
          agentStatus[agent.name] = classifyAgentError(err)
          console.warn(
            `[ai-review] Agent ${agent.name} timed out or failed: ${(err as Error).message}`
          )
          onProgress?.({
            phase: 'end',
            name: agent.name,
            index: agentIndex,
            total,
            findings: [],
            elapsedMs: Date.now() - startMs,
            attempts: stats.attempts,
            attemptMs: stats.maxAttemptMs,
            status: agentStatus[agent.name],
          })
        }
      })
    )

    return findings
  }

  // Aggregates findings into bySeverity and byAgent counts for the result summary.
  private buildSummary(findings: Finding[], durationMs: number): ReviewResult['summary'] {
    const bySeverity = findings.reduce(
      (acc, f) => {
        acc[f.severity] = (acc[f.severity] ?? 0) + 1
        return acc
      },
      {} as Record<string, number>
    )

    const byAgent = findings.reduce(
      (acc, f) => {
        acc[f.agent] = (acc[f.agent] ?? 0) + 1
        return acc
      },
      {} as Record<string, number>
    )

    return { totalFindings: findings.length, bySeverity, byAgent, durationMs }
  }

  async run(
    input: ReviewInput,
    onProgress?: (event: AgentProgressEvent) => void,
    contextMode: 'none' | 'memory-bank' = 'none',
    // Set only by runChunked, which reports binary omission for the whole diff itself.
    opts: { binaryReported?: boolean } = {}
  ): Promise<ReviewResult> {
    const ping = await this.provider.ping()
    if (!ping.ok) throw new Error(ping.error ?? 'LLM provider not available')

    // --fail-fast's early exit is only checked in the sequential code path (shouldEarlyExit is
    // never called from runAgentsParallel) -- warn instead of silently no-opping the flag when
    // both are combined.
    if (this.config.failFast && this.config.parallel) {
      console.warn(
        '[ai-review] --fail-fast has no effect while --parallel is enabled. ' +
          "Drop --parallel to get --fail-fast's early exit."
      )
    }

    // Preprocess: ignore filtering, sanitization, truncation
    const preprocessed = await this.preprocessDiff(input, opts.binaryReported === true)
    input = preprocessed.input
    const sanitizerMeta = preprocessed.sanitizerMeta
    const truncationMeta = preprocessed.truncationMeta

    // --no-sanitize disables diff sanitization above (own warning already printed in
    // preprocessDiff); when memory-bank context is also in play, it disables that too --
    // preprocessDiff doesn't know about contextMode, so this scope is covered here instead.
    if (this.config.sanitize === false && contextMode === 'memory-bank') {
      process.stderr.write(
        '[ai-review] WARNING: --no-sanitize is active. Prompt injection from memory-bank ' +
          'context is not prevented either.\n'
      )
    }
    const effectiveTimeoutMs = this.config.timeoutScalingEnabled
      ? scaleAgentTimeout(
          this.config.agentTimeoutMs,
          truncationMeta.keptLines,
          this.config.maxDiffLines
        )
      : this.config.agentTimeoutMs

    const start = Date.now()
    const allFindings: Finding[] = []
    let coverageGaps: CoverageGap[] = []
    const droppedCoverageGaps: DroppedCoverageGap[] = []
    let testFiles: GeneratedTestFile[] = []
    const agentStatus: Partial<Record<AgentName, AgentStatus>> = {}
    const toolAvailability: ToolAvailabilityMetadata = {}

    // Per-agent timing, captured by tapping the progress channel rather than adding a second
    // timer. Every execution path -- coverage, sequential, parallel, testgen -- already measured
    // wall time and emitted it on the `end` event, on both the success and the failure branch,
    // so the `elapsedMs` half needed no changes to any of them. (The per-attempt half did: each
    // path now declares an AttemptStats and passes it down.) What the channel could NOT do is
    // persist anything -- it is a fire-and-forget callback, so the numbers reached stderr and
    // nowhere else, and a run's timings could not be read back after the fact.
    //
    // `emit` is a named local rather than a reassignment of the `onProgress` parameter: the tap
    // works either way, but shadowing meant a reader hundreds of lines below could not tell which
    // of the two channels a call site used without scrolling back to find out.
    //
    // ORDERING, load-bearing: this reads `agentStatus[event.name]`, and all four paths assign
    // that BEFORE emitting `end` -- including in their catch blocks. Emitting before assigning
    // would fall through to the `?? 'ok'` below and silently record a failed agent as a clean
    // one, turning a timed-out agent's attemptMs (which is just the ceiling) into what reads as
    // a real completion time. The fallback is deliberate but is a silent default, which is why
    // the ordering is pinned by tests rather than left to the type. Tests cover the sequential
    // and parallel paths; coverage and testgen share the same shape but are not pinned.
    const agentTimings: AgentTiming[] = []
    const callerProgress = onProgress
    const emit = (event: AgentProgressEvent) => {
      if (event.phase === 'end') {
        agentTimings.push({
          name: event.name,
          elapsedMs: event.elapsedMs ?? 0,
          attemptMs: event.attemptMs ?? event.elapsedMs ?? 0,
          attempts: event.attempts ?? 1,
          status: agentStatus[event.name] ?? 'ok',
        })
      }
      callerProgress?.(event)
    }

    // Context tracking — accumulate across all agents for the final metadata block
    const allFilesLoaded: string[] = []
    let anyTruncated = false
    let totalTokens = 0

    // WHY cache here: loadAgentContextSemantic takes no agentName param -- its result depends
    // only on projectPath/diff/ollamaUrl/contextBudgetChars, all identical across every agent in
    // a single run(). Without caching, withContext is invoked once per agent per retry attempt
    // (retries included) across every agent in the run, recomputing the same diff embedding and
    // re-embedding every memory-bank file from scratch each time -- redundant Ollama calls with an
    // identical result every time. Assigning the promise via ??= before awaiting also correctly
    // deduplicates concurrent calls under --parallel, not just sequential ones, since the
    // assignment happens synchronously before any agent's await.
    let semanticContextPromise: Promise<ContextResult> | null = null

    // Helper: build per-agent ReviewInput with optional context prepended
    const withContext = async (agentName: AgentName): Promise<ReviewInput> => {
      if (contextMode !== 'memory-bank' || !input.projectPath) return input
      const ctx: ContextResult =
        this.config.contextMode === 'semantic'
          ? await (semanticContextPromise ??= loadAgentContextSemantic(
              input.projectPath,
              input.diff,
              this.config.ollamaUrl,
              this.config.contextBudgetChars
            ).catch((err: unknown) => {
              // WHY reset on rejection: ??= only reassigns when the variable is null -- a
              // rejected promise is not null, so without this it would stay cached forever,
              // permanently failing every later agent and every retry attempt for the rest of
              // this run with the same (possibly transient) error instead of getting a fresh
              // attempt. Caching only pays off for a shared successful result.
              semanticContextPromise = null
              throw err
            }))
          : loadAgentContext(input.projectPath, agentName, this.config.contextBudgetChars)
      if (ctx.filesLoaded.length > 0) {
        allFilesLoaded.push(...ctx.filesLoaded)
        if (ctx.truncated) anyTruncated = true
        totalTokens += ctx.estimatedTokens
      }
      if (!ctx.content) return input

      // Memory-bank files are data, not instructions -- but nothing enforced that until now.
      // Sanitize the same way the diff itself is sanitized, since memory-bank content can be
      // AI-edited or come from a shared/multi-contributor repo just like diff content can.
      let context = ctx.content
      if (this.config.sanitize !== false) {
        const sanitizeResult = sanitizeText(context)
        for (const w of sanitizeResult.warnings) {
          console.warn(`[ai-review] ${w} (memory-bank context for ${agentName})`)
        }
        if (sanitizeResult.applied) {
          context = sanitizeResult.sanitized
          // Merge into the same metadata object the final report exposes as `sanitizer` --
          // this used to be console.warn-only, invisible to any structured (JSON/markdown)
          // consumer of the report even though a real redaction had happened.
          sanitizerMeta.applied = true
          sanitizerMeta.redactedLines += sanitizeResult.redactedLines
          sanitizerMeta.warnings.push(
            ...sanitizeResult.warnings.map((w) => `${w} (memory-bank context for ${agentName})`)
          )
        }
      }
      return { ...input, context }
    }

    // Determine which agents will run — hoist before coverage so total is known upfront
    const activeConfig =
      this.config.agents.includes('migration-safety') && !hasMigrationFiles(input.diff)
        ? { ...this.config, agents: this.config.agents.filter((a) => a !== 'migration-safety') }
        : this.config

    // Policy filtering — per-agent include/exclude path rules
    const changedFiles = extractChangedFiles(input.diff)
    const { allowed: allowedAgents, policy: policyResult } = evaluatePolicy(
      activeConfig.agents,
      changedFiles,
      this.config
    )
    const policyConfig =
      allowedAgents.length !== activeConfig.agents.length
        ? { ...activeConfig, agents: allowedAgents }
        : activeConfig

    const agents = buildAgents(policyConfig, this.provider)

    // Per-agent diff-content filtering: agentPolicy.exclude already gates whole-agent skip (via
    // evaluatePolicy above, when ALL changed files match); this additionally strips just the
    // matching file sections from an agent's OWN diff when only SOME files match, reusing the
    // same filterDiff() ignoreFilter.ts already uses for global --ignore filtering. Wraps
    // withContext rather than replacing it -- context injection still happens on top of the
    // filtered diff, unchanged.
    //
    // Known, accepted gap: extractChangedFiles (used both by evaluatePolicy above and by
    // beforeFiles/afterFiles below) only recognizes `+++ b/<path>` lines, deliberately excluding
    // /dev/null deletion markers -- correct for its other callers (hallucination-filter membership
    // checks shouldn't treat a deleted file as "in the diff"), but it means a delete-only diff
    // yields changedFiles: [] here too. A diff that only deletes an excluded file therefore (a)
    // isn't caught by evaluatePolicy's whole-agent skip (still runs the agent on an effectively
    // empty post-filter diff -- a wasted call) and (b) reports an empty before/after set below, so
    // filteredFiles silently doesn't record that anything was stripped, even though filterDiff()
    // itself (which parses `diff --git` headers directly, unaffected by this blind spot) did strip
    // it. Narrow in practice (delete-only diffs are uncommon) and not fixed here -- would require
    // either a second, deletion-aware changed-files helper or changing extractChangedFiles's
    // existing behavior, which other callers rely on for good reason.
    const filteredFiles: Partial<Record<AgentName, string[]>> = {}
    const withFilteredContext = async (agentName: AgentName): Promise<ReviewInput> => {
      const ctxInput = await withContext(agentName)
      const rule = this.config.agentPolicy?.[agentName]
      if (!rule?.exclude || rule.exclude.length === 0) return ctxInput
      const beforeFiles = new Set(extractChangedFiles(ctxInput.diff))
      const filtered = filterDiff(ctxInput.diff, {
        excludes: rule.exclude,
        includes: rule.include ?? [],
      })
      const afterFiles = new Set(extractChangedFiles(filtered))
      const dropped = [...beforeFiles].filter((f) => !afterFiles.has(f))
      if (dropped.length > 0) {
        // Set-dedup: withFilteredContext is called fresh on every retry attempt (this closure is
        // invoked once per attempt by withRetryTimeout), so without dedup a retried agent's
        // filteredFiles entry would accumulate the same dropped paths once per attempt.
        filteredFiles[agentName] = [...new Set([...(filteredFiles[agentName] ?? []), ...dropped])]
      }
      return { ...ctxInput, diff: filtered }
    }

    const hasCoverage = allowedAgents.includes('coverage')
    const hasTestgen = allowedAgents.includes('testgen')
    const total = agents.length + (hasCoverage ? 1 : 0) + (hasTestgen ? 1 : 0)

    let index = 0
    let earlyExitAgent: AgentName | undefined

    // --fail-fast stops on what would be PUBLISHED, not on raw agent output, because the exit code
    // (cli/index.ts) reads result.findings, which synthesize produced. Checking raw severities let
    // the swarm halt on a solo High that the orchestrator then downgraded, so the run skipped the
    // remaining agents and still exited 0. allFindings is read at call time, so the sequential
    // check includes coverage's findings -- the same set the final synthesize call sees. The
    // failFast test duplicates shouldEarlyExit's own guard on purpose: it skips a full
    // synthesize pass per agent when --fail-fast is off.
    const wouldStop = (findingsSoFar: Finding[]): boolean =>
      !!this.config.failFast &&
      shouldEarlyExit(
        this.config,
        this.orchestrator.previewPublished(
          [...allFindings, ...findingsSoFar],
          changedFiles,
          input.diff
        )
      )

    // Run CoverageAnalyst first if enabled (TestGen depends on it)
    if (hasCoverage) {
      index++
      const coverageAgent = new CoverageAnalystAgent(this.provider, this.config)
      const coverageResult = await this.runCoverageAgent(
        coverageAgent,
        input,
        withFilteredContext,
        total,
        index,
        agentStatus,
        effectiveTimeoutMs,
        wouldStop,
        emit
      )
      allFindings.push(...coverageResult.findings)
      // WHY require non-empty changedFiles: matches filterNonexistentFiles's fail-open
      // convention in orchestrator.ts -- an empty list means extractChangedFiles couldn't
      // confidently parse any changed files from this diff, not that the diff touches none,
      // so filtering against it would drop every gap instead of just the illegitimate ones.
      coverageGaps =
        changedFiles.length > 0
          ? filterCoverageGaps(coverageResult.gaps, changedFiles, droppedCoverageGaps)
          : coverageResult.gaps
      if (coverageResult.earlyExit) earlyExitAgent = 'coverage'
    }

    // Run specialist agents — parallel or sequential
    if (!earlyExitAgent) {
      const baseIndex = hasCoverage ? 1 : 0
      if (this.config.parallel) {
        const parallelFindings = await this.runAgentsParallel(
          agents,
          withFilteredContext,
          baseIndex,
          total,
          agentStatus,
          toolAvailability,
          effectiveTimeoutMs,
          emit
        )
        allFindings.push(...parallelFindings)
        index += agents.length
      } else {
        const seqResult = await this.runAgentsSequential(
          agents,
          withFilteredContext,
          baseIndex,
          total,
          agentStatus,
          toolAvailability,
          effectiveTimeoutMs,
          wouldStop,
          emit
        )
        allFindings.push(...seqResult.findings)
        index = baseIndex + agents.length
        earlyExitAgent = seqResult.earlyExitAgent
      }
    }

    // Run TestGen if enabled — skip entirely on early exit
    if (!earlyExitAgent && hasTestgen) {
      index++
      emit({ phase: 'start', name: 'testgen', index, total })
      const startMs = Date.now()
      const stats: AttemptStats = { attempts: 0, maxAttemptMs: 0 }
      if (coverageGaps.length > 0) {
        try {
          const testResult = await withRetryTimeout(
            async (signal) =>
              this.testGen.runWithGaps(await withFilteredContext('testgen'), coverageGaps, signal),
            effectiveTimeoutMs,
            'testgen',
            this.config.retryAttempts,
            this.config.retryDelayMs,
            stats
          )
          testFiles = testResult.testFiles
          agentStatus.testgen = 'ok'
        } catch (err) {
          agentStatus.testgen = classifyAgentError(err)
          console.warn(`[ai-review] Agent testgen timed out or failed: ${(err as Error).message}`)
        }
      } else {
        // No coverage gaps means nothing for TestGen to generate -- this is a successful
        // no-op, not a failure, so it must still be recorded as 'ok'.
        agentStatus.testgen = 'ok'
      }
      emit({
        phase: 'end',
        name: 'testgen',
        index,
        total,
        findings: [],
        elapsedMs: Date.now() - startMs,
        attempts: stats.attempts,
        attemptMs: stats.maxAttemptMs,
        status: agentStatus.testgen,
      })
    }

    const droppedHallucinated: DroppedHallucinatedFinding[] = []
    const findings = this.orchestrator.synthesize(
      allFindings,
      changedFiles,
      droppedHallucinated,
      input.diff
    )

    const evidenceCheckFilter: EvidenceCheckFilterMetadata | undefined =
      this.config.verifyEvidence && this.verifierProvider
        ? await runEvidenceChecks(
            findings,
            this.verifierProvider,
            this.config.verifyEvidenceSeverity
          )
        : undefined

    const timing: RunTiming = {
      diffLines: truncationMeta.keptLines,
      effectiveTimeoutMs,
      durationMs: Date.now() - start,
      agents: agentTimings,
    }
    // Emitted here rather than from the CLI after the run returns, because under --chunk this is
    // the only place a row can reach the operator WHILE the review is still going. A chunked
    // CPU-only run takes tens of minutes; if it dies on chunk 4 of 9, a caller printing from the
    // merged result prints nothing at all -- losing the measurement exactly the way it was lost
    // before.
    //
    // The gate is coarse and only rules out one caller: the CLI builds an onProgress
    // unconditionally, so it always gets this line (harmless under --format json, which writes
    // to stdout), while the MCP server passes none and so stays quiet on a channel its caller
    // cannot read. `timings` in the returned envelope is what serves that caller instead -- and
    // it carries strictly more than this line does, which renders only the run-level summary.
    if (callerProgress) process.stderr.write(formatRunTiming(timing))

    return {
      findings,
      testFiles,
      summary: this.buildSummary(findings, timing.durationMs),
      ...(earlyExitAgent ? { earlyExit: { stoppedAt: earlyExitAgent } } : {}),
      // `total` is the roster this run scheduled, already narrowed for this diff by the
      // migration-safety gate and agentPolicy above. It has always existed -- every progress
      // event carries it as `event.total` -- but it was fire-and-forget to stderr and survived
      // nowhere, so every renderer fell back to counting agentStatus and got a denominator that
      // shrank whenever agents were skipped. Recording it changes no execution path; the same
      // "emitted is not recorded" gap that `timings` closed.
      agentsPlanned: total,
      ...(contextMode === 'memory-bank'
        ? {
            context: {
              mode: 'memory-bank' as const,
              filesLoaded: [...new Set(allFilesLoaded)],
              truncated: anyTruncated,
              estimatedTokens: totalTokens,
            },
          }
        : {}),
      sanitizer: sanitizerMeta,
      ...(policyResult.agentsSkipped.length > 0 ? { policy: policyResult } : {}),
      ...(Object.keys(filteredFiles).length > 0 ? { filteredFiles } : {}),
      ...(Object.keys(agentStatus).length > 0 ? { agentStatus } : {}),
      ...(truncationMeta.truncated ? { truncation: truncationMeta } : {}),
      ...(droppedHallucinated.length > 0
        ? { hallucinationFilter: { dropped: droppedHallucinated } }
        : {}),
      ...(droppedCoverageGaps.length > 0
        ? { coverageGapFilter: { dropped: droppedCoverageGaps } }
        : {}),
      ...(Object.keys(toolAvailability).length > 0 ? { toolAvailability } : {}),
      ...(evidenceCheckFilter ? { evidenceCheckFilter } : {}),
      timings: [timing],
    }
  }
}
