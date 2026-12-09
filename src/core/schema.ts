export type AgentName =
  | 'security'
  | 'performance'
  | 'correctness'
  | 'design'
  | 'dependencies'
  | 'coverage'
  | 'testgen'
  | 'adversarial'
  | 'integration'
  | 'breaking-change'
  | 'license'
  | 'secrets'
  | 'error-handling'
  | 'observability'
  | 'migration-safety'
  | 'complexity'

// Single source of truth for "is this a real agent name" -- used by the CLI to validate
// --agents (previously an unchecked `as AgentName[]` cast let any typo silently run 0 agents).
export const AGENT_NAMES: AgentName[] = [
  'security',
  'performance',
  'correctness',
  'design',
  'dependencies',
  'coverage',
  'testgen',
  'adversarial',
  'integration',
  'breaking-change',
  'license',
  'secrets',
  'error-handling',
  'observability',
  'migration-safety',
  'complexity',
]

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export const SEVERITY_OPTIONS: Severity[] = ['critical', 'high', 'medium', 'low']
export type Basis = 'VERIFIED' | 'INFERRED' | 'SPECULATIVE'
export const BASIS_OPTIONS: Basis[] = ['VERIFIED', 'INFERRED', 'SPECULATIVE']
export type TestFramework = 'vitest' | 'jest' | 'mocha' | 'pytest'

export type ReviewDomain =
  | 'Security'
  | 'Correctness'
  | 'Performance'
  | 'Maintainability'
  | 'Testing'
  | 'Architecture Drift'
  | 'Dependencies'
  | 'Secrets'
  | 'Migration Safety'
  | 'License'
  | 'Observability'
  | 'Complexity'
  | 'Integration'
  | 'Breaking Change'
  | 'Error Handling'
  | 'Adversarial'

export type EvidenceSource =
  | 'llm'
  | 'heuristic'
  | 'gitleaks'
  | 'npm-audit'
  | 'lizard'
  | 'git'
  | 'policy'

/** Result of checking a finding's quoted evidence against the file:line it cites.
 *  `unknown` means the question could not be answered (file absent from the diff, empty evidence,
 *  unparseable diff, or a line the diff never displays) and must not be read as a pass.
 *  See evidenceLocation.ts for why a mismatch is reported rather than silently corrected. */
export type LocationCheck = 'verified' | 'mismatch' | 'unknown'

export interface Finding {
  id: string
  agent: AgentName
  domain: ReviewDomain
  severity: Severity
  basis: Basis
  file: string
  line: number
  lineEnd?: number
  title: string
  detail: string
  evidence: string
  impact: string
  recommendation: string
  /** @deprecated use recommendation */
  suggestion: string
  blocking: boolean
  source: EvidenceSource
  confidence?: number
  /** Whether `evidence` was found at `file`:`line`. Optional: absent means the check did not run
   *  (no diff available to the orchestrator), which is distinct from `'unknown'`. */
  locationCheck?: LocationCheck
  relatedFindings?: string[]
  corroboratingAgents?: AgentName[]
}

export interface CoverageGap {
  file: string
  functionName: string
  lineStart: number
  lineEnd: number
  description: string
}

export interface GeneratedTestFile {
  path: string
  content: string
  framework: TestFramework
}

export interface ReviewInput {
  diff: string
  projectPath?: string
  context?: string // pre-loaded context string to prepend to diff for this agent
}

export interface ReviewSummary {
  totalFindings: number
  bySeverity: Partial<Record<Severity, number>>
  byAgent: Partial<Record<AgentName, number>>
  durationMs: number
}

export interface SanitizerMetadata {
  enabled: boolean
  applied: boolean
  redactedLines: number
  warnings: string[]
}

export interface PolicyResult {
  agentsSkipped: AgentName[]
  reason: Partial<Record<AgentName, string>>
}

export interface TruncationMetadata {
  truncated: boolean
  originalLines: number
  keptLines: number
}

export interface DroppedHallucinatedFinding {
  agent: AgentName
  title: string
  file: string
  /** Why the finding was dropped. Omitted by the file-existence filter, whose drops all share the
   *  one reason its own log line already states; set by filterUnsupportedClaims, which drops for
   *  several distinguishable reasons a report reader needs to tell apart. */
  reason?:
    | 'unsupported-injection-claim'
    | 'unsupported-exception-claim'
    | 'unsupported-null-error-claim'
    // Distinct from the three above on purpose: those mean the claimed mechanism cannot exist in
    // the code at all (a fabrication). This one means the code is real but was DELETED by the diff
    // under review -- the finding describes the pre-image. A reader triaging drops needs to tell
    // "the agent invented this" apart from "the agent reviewed the wrong side of the diff".
    | 'pre-image-only-evidence'
}

export interface HallucinationFilterMetadata {
  dropped: DroppedHallucinatedFinding[]
}

export interface DroppedCoverageGap {
  file: string
  functionName: string
}

export interface CoverageGapFilterMetadata {
  dropped: DroppedCoverageGap[]
}

export interface EvidenceCheckFinding {
  agent: AgentName
  title: string
  file: string
  line: number
  claim: string
  evidence: string
  reason: string
  preFilterAgreed: boolean | null
}

export interface EvidenceCheckFilterMetadata {
  checkedCount: number
  unavailableCount: number
  unavailableReasons: string[]
  flagged: EvidenceCheckFinding[]
}

// 'partial': the tool covered some of the reviewed surface but not all of it. Distinct from
// 'unavailable-llm-fallback', which asserts the tool did not run at all -- reporting a partial
// gitleaks scan as an unavailable one is false, and the direction that matters: it tells a reader
// to install a tool that is already installed instead of asking why files were skipped.
//
// Two producers set it, and the wording stays general because of the second: SecretsAgent, when
// gitleaks succeeded on some files and was skipped on others; and chunkRunner, when chunks of a
// --chunk run disagreed about the same tool. What covers the remainder differs by tool -- for
// gitleaks and npm audit the LLM fallback does, but ComplexityAgent always calls the LLM and lizard
// only augments its prompt -- so this deliberately does not claim a specific fallback path.
export type ToolAvailability = 'used' | 'partial' | 'unavailable-llm-fallback' | 'not-applicable'

export interface ToolAvailabilityMetadata {
  gitleaks?: ToolAvailability
  npmAudit?: ToolAvailability
  lizard?: ToolAvailability
}

// WHY this lives next to ToolAvailabilityMetadata rather than in either formatter: cli/formatter.ts
// and mcp/formatter.ts both need to name which tools degraded, and a hand-typed copy in each can
// silently drift from the schema (a new tool integration added to the interface but forgotten in a
// renderer). Keying the map off `keyof ToolAvailabilityMetadata` makes that a compile error instead:
// adding a field here fails the build until every renderer accounts for it.
export const TOOL_LABELS: Record<keyof ToolAvailabilityMetadata, string> = {
  gitleaks: 'gitleaks',
  npmAudit: 'npm audit',
  lizard: 'lizard',
}

/**
 * Agents whose view of the diff was NARROWED by agentPolicy without the agent being skipped.
 *
 * WHY this is distinct from `policy.agentsSkipped`, and why it needed a renderer of its own: the
 * whole-agent skip fires only when EVERY changed file matches an exclude pattern
 * (`policyFilter.ts`, `matchesAll`). On a mixed diff -- say six `.md` files and one `.sh` -- the
 * match is partial, `agentsSkipped` stays empty, and the excluded sections are simply stripped
 * from those agents' input and recorded here. The result is that adding ONE non-excluded file
 * SUPPRESSES the only signal the report had, which is the opposite of what a reader would guess.
 *
 * Measured on `--profile security`, where `security` and `adversarial` both exclude `**\/*.md`:
 * two agents reviewed one file of seven and every rendered surface reported a clean run.
 */
export function agentsWithNarrowedView(result: ReviewResult): string[] {
  return Object.entries(result.filteredFiles ?? {})
    .filter(([, files]) => (files?.length ?? 0) > 0)
    .map(([agent]) => agent)
    .sort()
}

/** Total file sections withheld from at least one agent by an agentPolicy exclude. */
export function narrowedFileCount(result: ReviewResult): number {
  const all = new Set<string>()
  for (const files of Object.values(result.filteredFiles ?? {})) {
    for (const f of files ?? []) all.add(f)
  }
  return all.size
}

/** Tool keys whose reported availability matches `state`, in TOOL_LABELS order. */
export function toolsWithAvailability(
  toolAvailability: ToolAvailabilityMetadata | undefined,
  state: ToolAvailability
): (keyof ToolAvailabilityMetadata)[] {
  return (Object.keys(TOOL_LABELS) as (keyof ToolAvailabilityMetadata)[]).filter(
    (t) => toolAvailability?.[t] === state
  )
}

export type AgentStatus = 'ok' | 'timeout' | 'parse-error' | 'error'

// Timing for one agent within one review pass.
//
// Three durations would be one too many, so note what each of these is FOR:
//
// `elapsedMs` is wall time -- how long the operator actually waited, spanning every retry
// attempt and the backoff between them. It is what the progress line has always printed.
//
// `attemptMs` is the LONGEST single attempt, and it is the ONLY one of the two comparable to
// `RunTiming.effectiveTimeoutMs`, because that ceiling is applied per attempt by withTimeout,
// not per agent. When `attempts` is 1 the two are the same; when it is more they can differ by
// more than the ceiling itself. Longest rather than last, so that a slow attempt followed by a
// quick successful retry still shows the slow one -- that is the datapoint about the ceiling.
//
// `attempts` is 0 when the agent produced a result without calling the model at all (a testgen
// run with no coverage gaps), which is why it is a count and not a boolean.
//
// Both are kept because reporting either alone is a way to mislead. Reporting only wall time
// lets a parse-error-then-success render as an agent that ran past its own ceiling and finished
// fine -- the "the ceiling is too low" misreading this whole field exists to prevent. Reporting
// only the attempt hides that the operator waited several times longer than the number shown.
// Both directions are demonstrated by the tests in `runner.test.ts` under "timing under
// retries"; no figure is quoted here that a reader cannot re-run.
//
// `status` is stored rather than inferred from the durations for the mirror-image reason: on a
// timeout `attemptMs` IS the ceiling, so without the label it reads as a real completion time
// that happens to land exactly on the limit.
export interface AgentTiming {
  name: AgentName
  elapsedMs: number
  attemptMs: number
  attempts: number
  status: AgentStatus
}

// Timings for ONE SwarmRunner.run() call. Under --chunk there is one of these per chunk;
// without it there is exactly one per review.
//
// WHY a per-run record rather than a single total: `summary.durationMs` already exists, but
// chunkRunner SUMS it across chunks, so a chunked run reports only the aggregate. An aggregate
// cannot answer the question this field exists for -- whether any single agent invocation
// approached `effectiveTimeoutMs` -- because the timeout is applied per invocation, not per
// review. Keeping the rows separate makes that distinction fall out of the data instead of
// requiring interpretation. See the CHANGELOG entry for the unsourced figure that motivated it.
//
// `effectiveTimeoutMs` is the post-scaling ceiling this run's agents were held to (see
// scaleAgentTimeout), not the configured base: it varies with `diffLines`, so a chunked run
// legitimately shows a different ceiling per row. Elapsed without the ceiling it was measured
// against just relocates the ambiguity.
//
// `diffLines` is named for what it is on every run -- the number of diff lines the agents were
// actually given (post-ignore-filter, post-truncation) -- rather than "chunkLines", which would
// be a lie on the far more common unchunked run, and which disagreed with how every renderer
// already printed it.
export interface RunTiming {
  diffLines: number
  effectiveTimeoutMs: number
  durationMs: number
  agents: AgentTiming[]
}

export interface ReviewResult {
  schemaVersion?: 'ai-review-agent/v1'
  toolVersion?: string
  profile?: string | null
  findings: Finding[]
  testFiles: GeneratedTestFile[]
  summary: ReviewSummary
  earlyExit?: { stoppedAt: AgentName }
  // How many agents this run intended to execute. PLANNED, not "configured": the roster is
  // narrowed per-diff before anything runs -- the migration-safety gate and agentPolicy both
  // consult the changed files -- so this is what was scheduled for THIS diff, not what the
  // config named.
  //
  // WHY it must be recorded rather than derived: every surface previously computed its
  // denominator as Object.keys(agentStatus).length, and agentStatus is written only for agents
  // that actually ran (runner.ts, sequential and parallel paths alike). An early exit therefore
  // shrank the denominator along with the numerator and rendered "3/3 agents that completed"
  // for a run that skipped twelve -- an affirmative claim of full coverage inside the banner
  // whose whole purpose is to deny it. The number already existed as the progress event's
  // `total`; only the persistence was missing. Same shape as `timings`: emitted is not recorded.
  agentsPlanned?: number
  // Chunk coverage for a --chunk run. `reviewed < total` means the chunk loop stopped early
  // (chunkRunner breaks on a chunk's earlyExit), so whole chunks of the diff were never seen.
  //
  // WHY this is not expressed as `truncation`: truncation means a single pass was cut short and
  // carries exit code 3, whose documented remedy is "re-run with --chunk". Stopping a chunked
  // run early is a different state with a different remedy, and routing it to exit 3 would tell
  // a consumer to re-run with a flag it already passed. Recorded as its own field so the
  // surfaces can say what happened without moving any exit code.
  //
  // `reviewed` is an execution count (chunks whose run() returned), NOT proof of coverage.
  // `reviewed === total` still allows a chunk the runner truncated, agents that failed (those
  // are in agentStatus), and binary payloads omitted before the split. Truncation inside a
  // chunk is also absent from this envelope: mergeResults drops `truncation` under --chunk,
  // which leaves exit 3 unreachable there. That is parked as an operator decision because
  // fixing it changes what PMB's /change-review Job 7 branches on (memory-bank/progress.md).
  chunking?: { total: number; reviewed: number }
  context?: {
    mode: 'none' | 'memory-bank'
    filesLoaded: string[]
    truncated: boolean
    estimatedTokens: number
  }
  sanitizer?: SanitizerMetadata
  policy?: PolicyResult
  // Sibling of PolicyResult, not a field on it: PolicyResult is only ever surfaced below when
  // agentsSkipped is non-empty (see runner.ts), but the scenario this field covers is exactly the
  // opposite case -- an agent that still RAN, just with some file sections removed from its own
  // view of the diff via agentPolicy.exclude (see Task 7). Nesting inside PolicyResult would mean
  // this field never appears in the one case it exists to report.
  filteredFiles?: Partial<Record<AgentName, string[]>>
  agentStatus?: Partial<Record<AgentName, AgentStatus>>
  truncation?: TruncationMetadata
  hallucinationFilter?: HallucinationFilterMetadata
  coverageGapFilter?: CoverageGapFilterMetadata
  evidenceCheckFilter?: EvidenceCheckFilterMetadata
  toolAvailability?: ToolAvailabilityMetadata
  // One row per SwarmRunner.run() call -- concatenated across chunks, never summed.
  //
  // Optional in the type but set by both producers on every path, so any result this tool
  // produces has it. It stays optional because results that predate it are real inputs: an
  // archived findings.json from CI, or a hand-built fixture. Renderers must therefore treat
  // absent and empty as the same "nothing measured" case rather than reaching for `!`.
  timings?: RunTiming[]
}

export const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export type FailOnLevel = 'critical' | 'high' | 'medium' | 'any' | 'never'
export const FAIL_ON_OPTIONS: FailOnLevel[] = ['critical', 'high', 'medium', 'any', 'never']

export interface AgentProgressEvent {
  phase: 'start' | 'end'
  name: AgentName
  index: number
  total: number
  findings?: Finding[]
  // Set on 'end' only. `elapsedMs` spans every retry attempt plus backoff; `attemptMs` is the
  // single attempt that produced the agent's status, and is the one comparable to the timeout.
  // See AgentTiming above for why both exist.
  elapsedMs?: number
  attemptMs?: number
  attempts?: number
  earlyExit?: boolean
  // Set on 'end' only. Every emission site already computes this value into `agentStatus` in the
  // same statement -- it was simply never passed through. Without it, a dead agent (fetch failed,
  // timeout) and a clean one both render as "Ns -- 0 raw findings" on the stderr progress line,
  // distinguishable only by duration, which nothing parses. Reported from a real multi-chunk run
  // where that ambiguity forced a hand-built reconstruction from timing alone.
  status?: AgentStatus
}

// --- Incompleteness predicate, shared by every surface that renders a verdict ---
//
// WHY these live here rather than being recomputed per formatter: the first version of the
// earlyExit fix inlined `result.agentsPlanned ?? Object.keys(agentStatus ?? {}).length` and the
// four-term incompleteness gate into cli/formatter.ts, mcp/formatter.ts, sarif.ts and
// githubAnnotations.ts independently. A reviewer flagged it as the same drift this project has
// already been burned by three times -- `toolAvailability` reached some surfaces and missed
// others, `locationCheck` missed SARIF and MCP, and `earlyExit` reached none at all. Four copies
// of a predicate is four places a fifth incompleteness cause has to be remembered.
//
// Two consumers deliberately do NOT use these and keep their own copies, both for hard reasons
// rather than convenience: `scripts/reviewIncompleteness.cjs` must be CommonJS because
// actions/github-script and `node -e` can only `require`, and `vscode-extension` is a separate
// package that cannot import from this one. Those are the only two, and each says so in place.

/** Agents that actually ran. `agentStatus` is written only for agents the runner started. */
export function agentsRanCount(result: ReviewResult): number {
  return Object.keys(result.agentStatus ?? {}).length
}

/**
 * The denominator for any "N of M agents" statement.
 *
 * Falls back to the count that RAN only for envelopes predating `agentsPlanned` (an archived
 * findings.json, a hand-built fixture). That fallback reproduces the old shrinking denominator,
 * which is why `isIncomplete` never gates on the ratio -- it reads `earlyExit` directly.
 */
export function agentsPlannedCount(result: ReviewResult): number {
  return result.agentsPlanned ?? agentsRanCount(result)
}

/**
 * The chunk ratio when the chunk loop stopped early, or undefined when coverage was complete.
 *
 * Returns the object rather than a boolean so callers narrow `chunking` naturally at the use site.
 * A boolean helper forces every consumer to re-assert non-undefined, and a `!` there is exactly
 * the kind of assertion that outlives the invariant that justified it.
 */
export function missedChunks(
  result: ReviewResult
): { total: number; reviewed: number } | undefined {
  const c = result.chunking
  return c !== undefined && c.reviewed < c.total ? c : undefined
}

/**
 * Agents that were scheduled but never started, or undefined when it cannot be known.
 *
 * Undefined for envelopes predating `agentsPlanned`; callers must treat that as "unknown", not
 * as zero. Floored at 0 defensively -- chunkRunner already floors the denominator, but this
 * function also runs over archived results it did not produce.
 */
export function agentsNotRun(result: ReviewResult): number | undefined {
  if (result.agentsPlanned === undefined) return undefined
  return Math.max(0, result.agentsPlanned - agentsRanCount(result))
}

/**
 * Whether `earlyExit` actually cost coverage.
 *
 * NOT the same as `earlyExit !== undefined`, and the difference is a false claim we shipped once:
 * `shouldEarlyExit` is evaluated after EVERY sequential agent including the last one, so a run can
 * stop "early" having already executed its whole roster. Gating the banners on the mere presence
 * of the field produced `INCOMPLETE - 0 findings from 3/3 agents that completed` alongside "the
 * unrun agents' domains were not examined at all" -- a report contradicting itself in two lines,
 * about a review that was in fact complete.
 *
 * Unknown counts as lost coverage: an old envelope carries `earlyExit` without `agentsPlanned`,
 * and over-reporting incompleteness is the safe direction when the question cannot be answered.
 */
export function earlyExitLostCoverage(result: ReviewResult): boolean {
  if (result.earlyExit === undefined) return false
  const notRun = agentsNotRun(result)
  return notRun === undefined || notRun > 0
}

/**
 * Whether this run may be described as a complete review.
 *
 * Four causes, and they are genuinely distinct: part of the diff never read (truncation), part of
 * the review never performed (a failed agent), the rest deliberately abandoned (`earlyExit`), and
 * whole chunks skipped. Agents that never started are ABSENT from `agentStatus` rather than
 * failed, which is why the earlyExit term cannot be folded into the failed-agent one.
 */
export function isIncomplete(result: ReviewResult): boolean {
  const anyAgentFailed = Object.values(result.agentStatus ?? {}).some((s) => s !== 'ok')
  return (
    Boolean(result.truncation?.truncated) ||
    anyAgentFailed ||
    earlyExitLostCoverage(result) ||
    missedChunks(result) !== undefined
  )
}
