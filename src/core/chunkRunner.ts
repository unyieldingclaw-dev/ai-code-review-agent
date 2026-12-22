// Orchestration wrapper for --chunk: splits an oversized diff into maxDiffLines-sized chunks and
// calls the existing SwarmRunner.run() once per chunk, UNCHANGED, then merges the resulting
// ReviewResults into one. Lives outside SwarmRunner deliberately -- this is new orchestration
// built on top of the existing review capability, not a change to how that capability itself
// works. See docs/superpowers/specs/2026-08-16-review-reliability-fixes-design.md, Issue 1.
//
// Chunks are split on `diff --git` file boundaries (splitByFileBoundary below), never mid-file --
// fixes a real, non-cosmetic bug caught in a pre-merge review of an earlier version of this file,
// which split on raw line count instead: each chunk's own OrchestratorAgent.synthesize() call
// computes changedFiles from ONLY that chunk's content, so if a file's `diff --git`/`+++ b/`
// header landed in chunk N but the hunk body an agent reads from continued into chunk N+1, that
// chunk's changedFiles wouldn't include the file, and filterNonexistentFiles would drop any
// genuine finding an agent reported on it as "likely a hallucinated or malicious finding" --
// indistinguishable in the output from an actual hallucination. A single file's diff section
// larger than maxDiffLines still becomes its own oversized chunk (SwarmRunner.run()'s existing
// internal truncation applies within it, same as it always has for an over-max-lines diff) -- a
// much narrower, already-handled edge case than the general boundary-split this replaces.
//
// Known, accepted simplification: purely diagnostic metadata (context)
// reflects whichever chunk ran LAST, not a true merge across chunks -- acceptable for an opt-in
// feature, since none of it gates an exit code, and losing an earlier chunk's copy of it costs
// nothing the user-facing report still depends on.
// toolAvailability was on that list until 'partial' existed, and no longer qualifies: a partial
// first chunk followed by a clean one rendered as a COMPLETED tool scan, which is a claim about
// security coverage rather than a diagnostic detail. See mergeToolAvailability below.
// filteredFiles left that list for the same reason and by the same test: it was diagnostic only
// while nothing rendered it, and four formatters now raise a coverage warning from it. Under
// last-chunk-wins an agent handed a reduced diff in chunk 1 but a full one in chunk 3 reports as
// fully covered -- which is precisely the defect that warning was added to prevent, reappearing
// one layer up. See mergeFilteredFiles below.
// policy followed it for the same reason and in the same change: this class of exclusion is now
// rendered on all four formatters, so last-chunk-wins could assert an agent had been skipped
// entirely on the strength of the final chunk alone. See mergePolicy and attributeChunkSkips.
// agentStatus and evidenceCheckFilter are the two exceptions and ARE merged across all chunks
// (see mergeAgentStatus/mergeEvidenceCheckFilter below): agentStatus feeds cli/index.ts's exit
// code 2, so a last-chunk-wins simplification there would let a real failure in an earlier chunk
// go unreported by the very feature meant to guarantee complete coverage. evidenceCheckFilter's
// `flagged` array names specific Critical/High findings STILL IN the final report whose own cited
// evidence may not support them -- unlike hallucinationFilter/coverageGapFilter (which only
// explain findings already dropped, so an incomplete explanation costs nothing the report itself
// depends on), losing an earlier chunk's flagged entries would silently under-report which of the
// findings a reader is looking at right now might be unreliable. The actual review output
// (findings, testFiles, summary, sanitizer) IS fully merged
// below too, including a global severity-sort + maxFindings cap (see capAndSort) so a large diff's
// merged report doesn't silently exceed the documented cap or order findings chunk-then-severity.
// Cross-chunk duplicate findings are deduped for npm-audit only (see dropRepeatedAuditFindings):
// each chunk holding a root manifest audits the whole project, so its findings do repeat. Other
// findings describe their own chunk's non-overlapping diff content, and are left alone.
// Known limitation: each chunk's synthesize() has already applied maxFindings to its own list, so
// the merge cannot recover a finding a chunk's cap removed.
import type { SwarmRunner } from './runner.js'
import { applyIgnoreFilter } from './runner.js'
import type {
  ReviewInput,
  ReviewResult,
  AgentProgressEvent,
  RunTiming,
  GeneratedTestFile,
  AgentName,
  AgentStatus,
  PolicyResult,
  EvidenceCheckFilterMetadata,
  ToolAvailability,
  ToolAvailabilityMetadata,
  TruncationMetadata,
} from './schema.js'
import { SEVERITY_RANK, TOOL_LABELS } from './schema.js'
import { splitByFileBoundary, omitBinaryPatches, describeBinaryOmission } from './diffSplit.js'
import type { BinaryOmissionResult } from './diffSplit.js'
import { extractChangedFiles } from './policyFilter.js'

// Re-exported for the existing chunkRunner.test.ts contract tests; defined in diffSplit.ts so
// leaf consumers (claimSupport) need not import this orchestration module.
//
// Merge policy across chunks is per-field, and the reason differs per field -- see each
// helper's own comment rather than inferring a rule from the grouping. The shapes in use:
//   last-chunk-wins  context, coverageGapFilter
//   merged           agentStatus, toolAvailability, evidenceCheckFilter, filteredFiles, policy,
//                    truncation
//   concatenated     hallucinationFilter.dropped, timings
//   summed           summary.durationMs, sanitizer.redactedLines
//   concat + re-cap  findings (via capAndSort, to restore the global ordering invariant)
export { splitByFileBoundary }

export async function runChunked(
  runner: SwarmRunner,
  input: ReviewInput,
  maxDiffLines: number,
  maxFindings: number,
  onProgress?: (event: AgentProgressEvent) => void,
  contextMode: 'none' | 'memory-bank' = 'none'
): Promise<ReviewResult> {
  // Ignored files first, binary payloads second, both BEFORE the split, in the same order each
  // chunk's preprocessDiff applies them. Its repeat of both changes nothing here, and it is told
  // not to report binary sections, because its per-chunk view differs (see preprocessDiff) and
  // this whole-diff pass reports each section once. Ignored files first so the omission counts
  // below describe review input only. Binary before the split
  // because, left in, one image's base85 lines became a single oversized chunk that the runner
  // then truncated to its first maxDiffLines lines -- data no agent can read.
  const reviewable = applyIgnoreFilter(input.diff, input.projectPath, runner.ignorePaths)
  const binary = omitBinaryPatches(reviewable)
  const chunks = splitByFileBoundary(binary.diff, maxDiffLines)

  // WHY this line claims nothing about coverage: it prints before any chunk runs, a text section
  // larger than maxDiffLines is still its own chunk that the runner truncates, and omitted binary
  // content is never reviewed at all. What happened is reported after the loop instead, from the
  // per-chunk results.
  console.warn(
    `[ai-review] prepared ${chunks.length} chunk(s); configured line limit ${maxDiffLines} (--chunk).`
  )
  // The count-only malformed-binary WARNING a non-chunked run prints from preprocessDiff, printed
  // here once for the whole diff (each chunk's run is told not to repeat it). Only the WARNING:
  // the omitted and unavailable counts are in the summary after the run, so zeroing them here
  // keeps each count on stderr once.
  const malformedOnly = { ...binary, omittedSections: 0, unavailableSections: 0 }
  for (const line of describeBinaryOmission(malformedOnly)) console.warn(line)

  const results: ReviewResult[] = []
  for (const [i, chunkDiff] of chunks.entries()) {
    // WHY this line exists: `runner.run()` resets its own per-agent progress index to 1 on every
    // call, and chunkRunner calls it once per chunk with the same onProgress callback -- so
    // `[1/4] security` prints with the IDENTICAL index on every chunk, with nothing else in the
    // stderr stream marking where one chunk ends and the next begins. A real multi-chunk report
    // had to be hand-reconstructed into a chunk-by-chunk table by the reader for exactly this
    // reason. The one-time "prepared N chunk(s)" line above announces the total once; this says
    // which one is running now.
    console.warn(
      `[ai-review] chunk ${i + 1}/${chunks.length} (${chunkDiff.split('\n').length} lines)`
    )
    const chunkInput: ReviewInput = { ...input, diff: chunkDiff }
    const result = await runner.run(chunkInput, onProgress, contextMode, { binaryReported: true })
    results.push(attributeChunkSkips(result, chunkDiff))
    if (result.earlyExit) break // --fail-fast should stop across chunks too, not just within one
  }

  console.warn(describeChunkedRun(results, chunks, binary))
  // chunks.length, not results.length: the break above leaves results short, and the gap between
  // the two IS the finding. Passing both is what lets the merged envelope say "2 of 5 reviewed"
  // instead of looking identical to a complete 2-chunk run -- which is exactly what it looked
  // like before, since mergeResults only ever sees the chunks that ran.
  return mergeResults(results, maxFindings, chunks)
}

// WHY not the runner's own `originalLines`: it counts the newline that ends a file section as one more
// line. A section of exactly the limit is then "cut" by one empty line, and a run that read
// everything would be reported as partial.
function countLines(chunk: string): number {
  return chunk.replace(/\n$/, '').split('\n').length
}

// Lines of this chunk that the runner cut before any agent saw them.
function cutLines(result: ReviewResult, chunk: string): number {
  if (!result.truncation?.truncated) return 0
  return Math.max(0, countLines(chunk) - result.truncation.keptLines)
}

// Both counts are of the whole prepared diff, so "reviewed X/Y lines" is true on every surface. A
// chunk that never ran adds to Y and not to X. If no chunk was cut the field is absent, and
// `chunking` alone says that a run stopped early.
function mergeTruncation(
  results: ReviewResult[],
  chunks: string[]
): TruncationMetadata | undefined {
  const cut = results.reduce((sum, r, i) => sum + cutLines(r, chunks[i]!), 0)
  if (cut === 0) return undefined
  const sum = (part: string[]) => part.reduce((total, chunk) => total + countLines(chunk), 0)
  return {
    truncated: true,
    originalLines: sum(chunks),
    keptLines: sum(chunks.slice(0, results.length)) - cut,
  }
}

// The post-run stderr summary. It reports what was left out before review (binary payloads),
// what git never sent (unavailable binary), what was kept but not recognised (malformed), what
// the runner cut per chunk (from each chunk's own `truncation` metadata, measured on the prepared
// chunk), and how many chunks ran. Binary counts exclude ignored files. "Prepared input", not
// "text": a truncated chunk can hold preserved malformed binary rather than text. Every count is
// printed even when zero, and the line asserts no coverage: "executed" counts run() calls, as
// `chunking.reviewed` does.
export function describeChunkedRun(
  results: ReviewResult[],
  chunks: string[],
  binary: BinaryOmissionResult
): string {
  const cuts = results.map((r, i) => cutLines(r, chunks[i]!)).filter((lines) => lines > 0)
  const excluded = cuts.reduce((sum, lines) => sum + lines, 0)
  return (
    `[ai-review] --chunk summary: executed ${results.length} of ${chunks.length} prepared chunk(s); ` +
    `prepared input truncated in ${cuts.length} chunk(s) ` +
    `(${excluded} prepared lines excluded); ` +
    `binary payloads omitted from ${binary.omittedSections} section(s) ` +
    `(${binary.omittedLines} lines); binary content unavailable in ` +
    `${binary.unavailableSections} section(s); malformed binary sections left unchanged: ` +
    `${binary.malformedSections}.`
  )
}

// Mirrors OrchestratorAgent.capAndSort exactly (severity desc, then VERIFIED > INFERRED >
// SPECULATIVE) -- each chunk's own OrchestratorAgent already capped/sorted WITHIN that chunk, but
// merging N already-capped-at-maxFindings lists via a plain flatMap (as this function used to)
// both re-exceeds maxFindings (up to chunkCount x maxFindings in the final report) and orders
// findings chunk-then-severity instead of globally by severity, breaking an invariant every other
// code path in this project maintains.
function capAndSort(findings: ReviewResult['findings'], maxFindings: number) {
  return [...findings]
    .sort((a, b) => {
      const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
      if (sevDiff !== 0) return sevDiff
      const basisOrder = { VERIFIED: 2, INFERRED: 1, SPECULATIVE: 0 }
      return basisOrder[b.basis] - basisOrder[a.basis]
    })
    .slice(0, maxFindings)
}

// WHY before the cap: package.json and package-lock.json can land in different chunks, and then each
// reports the same whole-project audit. The repeats used up the cap and pushed out distinct
// findings, including genuine gitleaks ones.
//
// WHY the key is the content the audit reported: ids are numbered per chunk, every audit finding is
// shown at package.json:1, and several packages can share one advisory. A difference in any of
// these fields keeps both findings.
function dropRepeatedAuditFindings(findings: ReviewResult['findings']): ReviewResult['findings'] {
  const kept: ReviewResult['findings'] = []
  const indexByContent = new Map<string, number>()
  for (const f of findings) {
    if (f.source !== 'npm-audit') {
      kept.push(f)
      continue
    }
    const key = JSON.stringify([
      f.title,
      f.severity,
      f.detail,
      f.evidence,
      f.impact,
      f.recommendation,
    ])
    const index = indexByContent.get(key)
    if (index === undefined) {
      indexByContent.set(key, kept.length)
      kept.push(f)
    } else if (f.corroboratingAgents?.length) {
      // Only the chunk holding package.json can have merged a model finding into its copy.
      kept[index] = f
    }
  }
  return kept
}

function mergeResults(
  results: ReviewResult[],
  maxFindings: number,
  chunks: string[]
): ReviewResult {
  const totalChunks = chunks.length
  const mergedTruncation = mergeTruncation(results, chunks)
  const findings = capAndSort(
    dropRepeatedAuditFindings(results.flatMap((r) => r.findings)),
    maxFindings
  )
  const testFiles: GeneratedTestFile[] = results.flatMap((r) => r.testFiles)
  const durationMs = results.reduce((sum, r) => sum + r.summary.durationMs, 0)

  const bySeverity: Record<string, number> = {}
  const byAgent: Record<string, number> = {}
  for (const f of findings) {
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1
    byAgent[f.agent] = (byAgent[f.agent] ?? 0) + 1
  }

  const last = results[results.length - 1]
  const mergedAgentStatus = mergeAgentStatus(results)
  const mergedEvidenceCheckFilter = mergeEvidenceCheckFilter(results)
  const sanitizerApplied = results.some((r) => r.sanitizer?.applied)
  const sanitizerRedacted = results.reduce((sum, r) => sum + (r.sanitizer?.redactedLines ?? 0), 0)
  const sanitizerWarnings = results.flatMap((r) => r.sanitizer?.warnings ?? [])

  // WHY this is merged rather than last-chunk-wins like coverageGapFilter: when the only writer
  // was filterNonexistentFiles, an incomplete explanation cost nothing -- those findings were
  // fabrications referencing files outside the diff. filterUnsupportedClaims now also writes here,
  // and it CAN drop a real finding (a claim matcher misfiring on genuine prose -- measured twice).
  // This line is then the only user-visible trace that anything was dropped, so losing earlier
  // chunks' entries would hide exactly the drops most worth auditing.
  const droppedAcrossChunks = results.flatMap((r) => r.hallucinationFilter?.dropped ?? [])
  const mergedHallucinationFilter =
    droppedAcrossChunks.length > 0 ? { dropped: droppedAcrossChunks } : undefined
  const coverageIncomplete = results.length < totalChunks
  const mergedToolAvailability = mergeToolAvailability(results, coverageIncomplete)
  const mergedPolicy = mergePolicy(results, coverageIncomplete)
  // A fully-skipped agent is reported by agentsSkipped; leaving it in filteredFiles too would
  // render both "skipped entirely" and "reviewed a reduced diff" for the same agent.
  const mergedFilteredFilesAll = mergeFilteredFiles(results)
  const mergedFilteredFiles = mergedFilteredFilesAll
    ? (() => {
        const out = { ...mergedFilteredFilesAll }
        for (const agent of mergedPolicy?.agentsSkipped ?? []) delete out[agent]
        return Object.keys(out).length > 0 ? out : undefined
      })()
    : undefined

  // CONCATENATED, never summed -- and this is the one line the whole field depends on.
  // `durationMs` (summed at the top of this function) is correct for a "how long did the review
  // take" total but destroys the only question timings exist to answer. The agent timeout applies
  // per run() call, so whether any invocation approached its ceiling is a per-row fact; summing N
  // chunks produces a number larger than any ceiling that no single agent ever spent, which reads
  // as a timeout problem whether or not one exists. Keeping one row per run() call means the
  // reader never has to guess. Same shape as `droppedAcrossChunks` above, for the same reason.
  const timings: RunTiming[] = results.flatMap((r) => r.timings ?? [])

  return {
    findings,
    testFiles,
    summary: { totalFindings: findings.length, bySeverity, byAgent, durationMs },
    ...(last.earlyExit ? { earlyExit: last.earlyExit } : {}),
    // Always set, not only when short: every surface gates its banner on `reviewed < total`, so
    // an absent field on a complete run and an absent field on an old archived result would be
    // indistinguishable. Stating the counts explicitly is what makes the short case legible.
    // `reviewed` is an EXECUTION count -- chunks whose run() returned -- not proof of coverage: a
    // chunk the runner truncated, whose agents failed, or whose binary payloads were omitted
    // before the split still counts. `truncation` below says how much of the diff was read.
    chunking: { total: totalChunks, reviewed: results.length },
    // MAX, not last-chunk-wins. `total` inside runner.run() is derived per chunk -- the
    // migration-safety gate and agentPolicy both consult that chunk's changed files -- so the
    // roster legitimately differs between chunks, and `last` would report whichever chunk
    // happened to end the run. Max is still only a floor: if the break skipped the one chunk
    // whose content would have enabled a diff-gated agent, that agent is in nobody's count.
    // The chunk ratio above, not this number, is what carries coverage for a chunked run.
    //
    // FLOORED by the merged agentStatus size, and that term is load-bearing rather than defensive.
    // `mergeAgentStatus` builds the UNION of agent names across chunks, while this is the MAX of
    // per-chunk roster sizes -- and a max of sizes is not an upper bound on a union of sets. Two
    // chunks whose agentPolicy allows disjoint agents ({security, correctness} and {design,
    // dependencies}) each report 2, while the union is 4. Every surface then renders
    // `agentsPlanned - agentsRan`, which would be -2: a negative "agents never ran" count printed
    // into a PR annotation. The floor makes the denominator incapable of falling below the
    // numerator on any surface, which is stronger than guarding each subtraction separately.
    ...(results.some((r) => r.agentsPlanned !== undefined)
      ? {
          agentsPlanned: Math.max(
            ...results.map((r) => r.agentsPlanned ?? 0),
            Object.keys(mergedAgentStatus ?? {}).length
          ),
        }
      : {}),
    ...(last.context ? { context: last.context } : {}),
    sanitizer: {
      enabled: last.sanitizer?.enabled ?? true,
      applied: sanitizerApplied,
      redactedLines: sanitizerRedacted,
      warnings: sanitizerWarnings,
    },
    // A file section longer than the limit is cut even here, because the split never divides one.
    // This is what gives a chunked run exit code 3 and the INCOMPLETE headline.
    ...(mergedTruncation ? { truncation: mergedTruncation } : {}),
    ...(mergedPolicy ? { policy: mergedPolicy } : {}),
    ...(mergedAgentStatus ? { agentStatus: mergedAgentStatus } : {}),
    ...(mergedHallucinationFilter ? { hallucinationFilter: mergedHallucinationFilter } : {}),
    ...(last.coverageGapFilter ? { coverageGapFilter: last.coverageGapFilter } : {}),
    ...(mergedToolAvailability ? { toolAvailability: mergedToolAvailability } : {}),
    ...(mergedEvidenceCheckFilter ? { evidenceCheckFilter: mergedEvidenceCheckFilter } : {}),
    ...(mergedFilteredFiles ? { filteredFiles: mergedFilteredFiles } : {}),
    ...(timings.length > 0 ? { timings } : {}),
  }
}

// See the header comment above for why this field is merged (unlike hallucinationFilter/
// coverageGapFilter, which stay last-chunk-wins): its `flagged` array names specific findings
// still in the final report, not just an explanation of ones already dropped.
function mergeEvidenceCheckFilter(
  results: ReviewResult[]
): EvidenceCheckFilterMetadata | undefined {
  const present = results
    .map((r) => r.evidenceCheckFilter)
    .filter((m): m is EvidenceCheckFilterMetadata => m !== undefined)
  if (present.length === 0) return undefined

  return {
    checkedCount: present.reduce((sum, m) => sum + m.checkedCount, 0),
    unavailableCount: present.reduce((sum, m) => sum + m.unavailableCount, 0),
    unavailableReasons: present.flatMap((m) => m.unavailableReasons),
    flagged: present.flatMap((m) => m.flagged),
  }
}

/**
 * Per-tool availability across chunks, replacing a last-chunk-wins read.
 *
 * WHY this is merged rather than left as last-chunk-wins with the other diagnostic metadata: once
 * 'partial' existed, a first chunk reporting a partial gitleaks scan followed by a clean second
 * chunk rendered as a COMPLETED scan -- reintroducing, at the chunk layer, the exact false claim
 * that adding 'partial' removed at the agent layer. Unlike policy or filteredFiles, this field
 * makes an assertion about how much of the diff a security tool actually covered.
 *
 * Any disagreement between chunks collapses to 'partial'. That is the whole rule: a mixed set is
 * two or more distinct values drawn from {used, partial, unavailable-llm-fallback}, and every such
 * pair contains 'used' or 'partial', so the tool demonstrably covered part of the diff and not the
 * rest -- which is what 'partial' means. (An earlier draft carried an "else unavailable" branch
 * for mixed sets; no input can reach it.)
 *
 * 'not-applicable' is neutral and ignored unless it is the only value: a chunk with no manifest
 * changes says nothing about npm audit, and must not degrade a verdict another chunk legitimately
 * earned.
 */
// An agent skipped for THIS chunk saw none of THIS chunk's files -- but it may have run on other
// chunks, so carrying that into the merged agentsSkipped would render "skipped entirely ... their
// domains were not reviewed", which would be false. A per-chunk skip is precisely a narrowed view
// of the overall diff, which filteredFiles already renders truthfully, so the chunk's files are
// attributed there instead. mergePolicy then keeps agentsSkipped for agents skipped in EVERY
// chunk, and mergeResults strips those agents back out of filteredFiles so a full skip is reported
// once rather than twice.
function attributeChunkSkips(result: ReviewResult, chunkDiff: string): ReviewResult {
  const skipped = result.policy?.agentsSkipped ?? []
  if (skipped.length === 0) return result
  const files = extractChangedFiles(chunkDiff)
  if (files.length === 0) return result
  const filteredFiles: Partial<Record<AgentName, string[]>> = { ...(result.filteredFiles ?? {}) }
  for (const agent of skipped) {
    filteredFiles[agent] = [...new Set([...(filteredFiles[agent] ?? []), ...files])].sort()
  }
  return { ...result, filteredFiles }
}

// Intersection, not union: "skipped entirely" is only true if every chunk skipped it. Was
// last-chunk-wins, which reported whatever the final chunk happened to say -- arbitrary for an
// agent skipped on some chunks and not others.
//
// BUG FIXED 2026-09-12, found by the PMB peer and reproduced independently. The denominator
// must be the total chunk count, not the count of chunks that reported ANY skip.
// `runner.ts:938` attaches `policy` to a chunk result ONLY when something was skipped in that
// chunk -- a chunk where the agent ran cleanly has NO policy field at all, not an empty one.
// Dividing by `withPolicy.length` silently dropped exactly the chunks that would disprove a
// full-run skip from both the numerator and the denominator. Reproduced: two all-`.md` chunks
// (agent skipped in both) plus one `.ts` chunk (agent ran and found something) still reported
// the agent as skipped for the ENTIRE run -- directly contradicting `agentStatus` and
// `summary.byAgent` in the same result object. The test fixtures meant to catch this modeled
// "nothing skipped this chunk" as an explicit `{ agentsSkipped: [], reason: {} }` object, which
// is truthy and so was counted correctly by the buggy code -- masking the bug, because that is
// not the shape `runner.ts` actually emits.
// coverageIncomplete mirrors mergeToolAvailability's parameter of the same name, for the same
// reason: "skipped in every chunk that ran" is only "skipped entirely" when every chunk RAN. An
// earlyExit break leaves chunks after it unexamined -- they might not have excluded this agent at
// all -- so the claim is unprovable, not merely unlikely. When coverage is incomplete, no agent is
// promoted to a full-run skip; attributeChunkSkips already recorded its files in filteredFiles per
// chunk, so simply not promoting it here demotes the claim to a narrowed view instead of dropping
// it. Found by opposition review of the #83/#84 merge, reproduced in the test above.
function mergePolicy(
  results: ReviewResult[],
  coverageIncomplete: boolean
): PolicyResult | undefined {
  const withPolicy = results.filter((r) => r.policy)
  if (withPolicy.length === 0) return undefined
  const counts = new Map<AgentName, number>()
  const firstReason: Partial<Record<AgentName, string>> = {}
  for (const r of withPolicy) {
    for (const agent of r.policy!.agentsSkipped) {
      counts.set(agent, (counts.get(agent) ?? 0) + 1)
      firstReason[agent] ??= r.policy!.reason[agent]
    }
  }
  // results.length (every chunk), NOT withPolicy.length (chunks with any skip) -- see the
  // incident note above.
  const agentsSkipped = coverageIncomplete
    ? []
    : [...counts.entries()]
        .filter(([, n]) => n === results.length)
        .map(([agent]) => agent)
        .sort()
  const reason: Partial<Record<AgentName, string>> = {}
  for (const agent of agentsSkipped) {
    const r = firstReason[agent]
    if (r !== undefined) reason[agent] = r
  }
  // undefined, not a truthy-but-empty object, when nothing survived the intersection (or
  // coverageIncomplete suppressed it entirely) -- runner.ts:938 gates the non-chunked path on
  // `agentsSkipped.length > 0` before ever setting `policy` at all, and mergeToolAvailability /
  // mergeFilteredFiles both end the same way. Without this, a chunked run could attach
  // `policy: { agentsSkipped: [], reason: {} }` to the envelope in a shape the non-chunked path
  // can never produce, contradicting the documented --format json contract ("policy only appears
  // when at least one agent was skipped") for any consumer that checks truthiness rather than
  // `.agentsSkipped.length`. Found by change-review of this PR.
  return agentsSkipped.length > 0 ? { agentsSkipped, reason } : undefined
}

// See the header comment for why this is merged rather than last-chunk-wins. Union per agent:
// a file withheld from an agent in ANY chunk was withheld from that agent for the run, so the
// warning must survive a later chunk that happened to exclude nothing. Sorted so the rendered
// output is deterministic regardless of chunk order, matching agentsWithNarrowedView's sort.
function mergeFilteredFiles(
  results: ReviewResult[]
): Partial<Record<AgentName, string[]>> | undefined {
  const merged: Partial<Record<AgentName, string[]>> = {}
  for (const r of results) {
    for (const [agent, files] of Object.entries(r.filteredFiles ?? {})) {
      const key = agent as AgentName
      merged[key] = [...new Set([...(merged[key] ?? []), ...(files ?? [])])].sort()
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}

function mergeToolAvailability(
  results: ReviewResult[],
  coverageIncomplete: boolean
): ToolAvailabilityMetadata | undefined {
  const merged: ToolAvailabilityMetadata = {}
  for (const key of Object.keys(TOOL_LABELS) as (keyof ToolAvailabilityMetadata)[]) {
    const reported = results
      .map((r) => r.toolAvailability?.[key])
      .filter((v): v is ToolAvailability => v !== undefined)
    if (reported.length === 0) continue

    const substantive = reported.filter((v) => v !== 'not-applicable')
    if (substantive.length === 0) {
      merged[key] = 'not-applicable'
      continue
    }
    const distinct = new Set(substantive)
    const agreed = distinct.size === 1 ? [...distinct][0]! : 'partial'
    // WHY an early chunk break degrades 'used' to 'partial': this function sees only the chunks
    // that RAN. If each of them reported 'used', they agree, and the merge reports 'used' -- a
    // claim that gitleaks (or npm audit) covered the whole diff, when the loop abandoned the rest
    // of it. `used` renders nothing on any surface, so that claim is made by SILENCE, which is
    // the one form of it a reader cannot notice.
    //
    // 'partial' is exactly the right word and already exists for this: this file's header
    // describes it as covering "some of the reviewed surface but not all of it", and every
    // formatter already renders it as "findings for the remainder came from the model, not the
    // tool". A deterministic tool that never saw two of five chunks is in precisely that state.
    // Only a positive claim is degraded -- 'not-applicable' and 'unavailable-llm-fallback' are
    // unaffected, because neither asserts coverage.
    merged[key] = coverageIncomplete && agreed === 'used' ? 'partial' : agreed
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}

// A last-chunk-wins merge here would let a real failure in an earlier chunk go unreported --
// e.g. `security` times out on chunk 1 but succeeds on chunk 2 -- because cli/index.ts's exit
// code 2 is driven directly by this field (hasAgentFailures checks `status !== 'ok'` across it).
//
// An agent's merged status is 'ok' only if every chunk that reported a status for it said 'ok';
// otherwise it keeps the first non-'ok' status seen (which specific failure reason wins doesn't
// change the exit-code outcome, since any non-'ok' value triggers it the same way).
function mergeAgentStatus(
  results: ReviewResult[]
): Partial<Record<AgentName, AgentStatus>> | undefined {
  const merged: Partial<Record<AgentName, AgentStatus>> = {}
  for (const r of results) {
    if (!r.agentStatus) continue
    for (const [name, status] of Object.entries(r.agentStatus) as [AgentName, AgentStatus][]) {
      const existing = merged[name]
      if (existing === undefined || existing === 'ok') merged[name] = status
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}
