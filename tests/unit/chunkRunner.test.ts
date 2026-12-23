import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'child_process'
import { createRequire } from 'module'
import { createHash } from 'crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { runChunked, splitByFileBoundary } from '../../src/core/chunkRunner.js'
import { omitBinaryPatches, describeBinaryOmission } from '../../src/core/diffSplit.js'
import { SwarmRunner } from '../../src/core/runner.js'
import { DEFAULT_CONFIG } from '../../src/core/config.js'
import type { AgentName } from '../../src/core/schema.js'
import type { LLMProvider } from '../../src/core/llm/provider.js'
import type { ReviewResult } from '../../src/core/schema.js'
import { isIncomplete } from '../../src/core/schema.js'
import { formatMarkdown } from '../../src/cli/formatter.js'
import { formatSarif } from '../../src/cli/formatters/sarif.js'
import { formatGithubAnnotations } from '../../src/cli/formatters/githubAnnotations.js'
import { formatMcpOutput } from '../../src/mcp/formatter.js'
import { runTool } from '../../src/utils/shell.js'

// Loaded as review.yml loads it; see reviewIncompleteness.test.ts.
const { incompletenessLines, noFindingsVerdict } = createRequire(import.meta.url)(
  '../../scripts/reviewIncompleteness.cjs'
) as {
  incompletenessLines: (r: unknown) => string[]
  noFindingsVerdict: (r: unknown) => string
}

// Wraps the real runTool, so every test that does not install its own implementation is unaffected.
vi.mock('../../src/utils/shell.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/utils/shell.js')>()
  return { ...actual, runTool: vi.fn(actual.runTool) }
})

function makeResult(overrides: Partial<ReviewResult> = {}): ReviewResult {
  return {
    findings: [],
    testFiles: [],
    summary: { totalFindings: 0, bySeverity: {}, byAgent: {}, durationMs: 100 },
    sanitizer: { enabled: true, applied: false, redactedLines: 0, warnings: [] },
    ...overrides,
  }
}

// Each file section is deliberately sized larger than maxLines (2000 in these tests) so it always
// becomes its own chunk regardless of packing order -- keeps the orchestration tests below
// (merge/sort/cap/earlyExit behavior) independent of splitByFileBoundary's own packing details,
// which get their own dedicated test coverage further down.
function makeFileDiff(path: string, bodyLines: number): string {
  const body = Array.from({ length: bodyLines }, (_, i) => `+line ${i}`).join('\n')
  return `diff --git a/${path} b/${path}\n${body}`
}

function makeMultiFileDiff(fileCount: number, linesPerFile = 2500): string {
  return Array.from({ length: fileCount }, (_, i) =>
    makeFileDiff(`file${i}.ts`, linesPerFile)
  ).join('\n')
}

// WIRING SEAM, not a predicate test. Every other test in this describe hands runChunked a mocked
// `run`, which proves mergeResults concatenates whatever it is given but proves nothing about
// whether a real SwarmRunner actually produces those rows, or whether the field survives the trip.
// That is the exact gap that let isPreImageOnlyEvidence ship inert: its predicate tests all
// passed, and so did a scratch probe, because neither went through the real path. Only the LLM
// is mocked here; preprocessing, timeout scaling, the progress channel and the merge are real.
describe('runChunked timing through a real SwarmRunner', () => {
  it('produces one real row per chunk, each with its own line count and ceiling', async () => {
    const provider: LLMProvider = {
      chat: vi.fn().mockResolvedValue('[]'),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const maxDiffLines = 2000
    const runner = new SwarmRunner(
      { ...DEFAULT_CONFIG, agents: ['security'] as AgentName[], maxDiffLines },
      provider
    )
    // Deliberately different sizes: identical chunks would pass even if every row were a copy
    // of the first one.
    const diff = [makeFileDiff('a.ts', 2500), makeFileDiff('b.ts', 3500)].join('\n')

    const merged = await runChunked(runner, { diff }, maxDiffLines, 15)

    expect(merged.timings).toHaveLength(2)
    const [first, second] = merged.timings!
    // Each chunk is truncated to maxDiffLines by the real preprocessDiff, and both oversized
    // sections land there -- what matters is that two distinct rows survive with real agent
    // entries, not one merged row.
    expect(first!.diffLines).toBe(maxDiffLines)
    expect(second!.diffLines).toBe(maxDiffLines)
    expect(first!.agents.map((a) => a.name)).toEqual(['security'])
    expect(second!.agents.map((a) => a.name)).toEqual(['security'])
    expect(first!.effectiveTimeoutMs).toBeGreaterThan(0)
    // The aggregate is still available for anyone who wants it -- it just is not the only thing
    // available any more.
    expect(merged.summary.durationMs).toBeGreaterThanOrEqual(0)
  })
})

// `truncation` used to be dropped here, so a run whose chunks were cut looked complete in the
// envelope, on every report and in the exit code. Only stderr said otherwise.
describe('runChunked truncation', () => {
  const LIMIT = 2000
  const cut = (originalLines: number, overrides: Partial<ReviewResult> = {}) =>
    makeResult({
      agentStatus: { security: 'ok' },
      agentsPlanned: 1,
      truncation: { truncated: true, originalLines, keptLines: LIMIT },
      ...overrides,
    })
  const whole = () => makeResult({ agentStatus: { security: 'ok' }, agentsPlanned: 1 })

  async function run(diff: string, ...results: ReviewResult[]): Promise<ReviewResult> {
    const runMock = vi.fn()
    for (const r of results) runMock.mockResolvedValueOnce(r)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const merged = await runChunked({ run: runMock } as unknown as SwarmRunner, { diff }, LIMIT, 15)
    warnSpy.mockRestore()
    expect(runMock).toHaveBeenCalledTimes(results.length)
    return merged
  }

  // Sections of 2501, 11 and 3001 lines. They never share a chunk: the first and last are over the
  // limit on their own.
  const BIG_SMALL_BIG = ['a.ts:2500', 'b.ts:10', 'c.ts:3000']
    .map((s) => s.split(':'))
    .map(([path, lines]) => makeFileDiff(path!, Number(lines)))
    .join('\n')

  it('counts one cut chunk against the lines of the whole prepared diff', async () => {
    const merged = await run(
      [makeFileDiff('a.ts', 2500), makeFileDiff('b.ts', 10)].join('\n'),
      cut(2502),
      whole()
    )
    expect(merged.truncation).toEqual({ truncated: true, originalLines: 2512, keptLines: 2011 })
  })

  it('adds up several cut chunks, counting each omitted line once', async () => {
    const merged = await run(BIG_SMALL_BIG, cut(2502), whole(), cut(3001))
    expect(merged.truncation).toEqual({ truncated: true, originalLines: 5513, keptLines: 4011 })
  })

  it('keeps executed chunks and reviewed lines apart: every chunk ran, the diff was not all read', async () => {
    const merged = await run(BIG_SMALL_BIG, cut(2502), whole(), cut(3001))
    expect(merged.chunking).toEqual({ total: 3, reviewed: 3 })
    expect(isIncomplete(merged)).toBe(true)
  })

  it('does not count a chunk that never ran as reviewed when the run stops early', async () => {
    const merged = await run(BIG_SMALL_BIG, cut(2502, { earlyExit: { stoppedAt: 'security' } }))
    expect(merged.chunking).toEqual({ total: 3, reviewed: 1 })
    expect(merged.truncation).toEqual({ truncated: true, originalLines: 5513, keptLines: 2000 })
  })

  it('leaves an early stop without a cut chunk to `chunking` alone', async () => {
    const stopped = { ...whole(), earlyExit: { stoppedAt: 'security' as AgentName } }
    const merged = await run(
      [makeFileDiff('a.ts', 1500), makeFileDiff('b.ts', 1500)].join('\n'),
      stopped
    )
    expect(merged.chunking).toEqual({ total: 2, reviewed: 1 })
    expect(merged.truncation).toBeUndefined()
  })

  it('keeps a failed agent and a cut chunk as separate facts', async () => {
    const merged = await run(
      [makeFileDiff('a.ts', 2500), makeFileDiff('b.ts', 10)].join('\n'),
      cut(2502),
      makeResult({ agentStatus: { security: 'timeout' }, agentsPlanned: 1 })
    )
    expect(merged.agentStatus).toEqual({ security: 'timeout' })
    expect(merged.truncation?.truncated).toBe(true)
  })

  it('never shows a cut run with no findings as clean, on any surface', async () => {
    const merged = await run(BIG_SMALL_BIG, cut(2502), whole(), cut(3001))
    const markdown = formatMarkdown(merged)
    const mcp = formatMcpOutput(merged)
    for (const report of [markdown, mcp]) {
      expect(report).toContain('4011/5513 lines')
      expect(report).toMatch(/incomplete/i)
      expect(report).not.toContain('✅')
    }
    expect(formatGithubAnnotations(merged)).toContain('4011/5513 lines')
    expect(incompletenessLines(merged).join('\n')).toContain('4011/5513 lines')
    expect(noFindingsVerdict(merged)).not.toContain('✅')
    const sarif = JSON.parse(formatSarif(merged)).runs[0]
    expect(sarif.invocations[0].executionSuccessful).toBe(false)
    expect(sarif.properties.truncation).toEqual(merged.truncation)
    expect(sarif.properties.chunking).toEqual({ total: 3, reviewed: 3 })
  })

  // Real preprocessing from here on: only the model is a stub.
  async function runReal(diff: string, maxDiffLines: number) {
    const provider: LLMProvider = {
      chat: vi.fn().mockResolvedValue('[]'),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const runner = new SwarmRunner(
      { ...DEFAULT_CONFIG, agents: ['security'] as AgentName[], maxDiffLines },
      provider
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const merged = await runChunked(runner, { diff }, maxDiffLines, 15)
    const summary = warnLines(warnSpy).at(-1)
    warnSpy.mockRestore()
    return { merged, summary }
  }

  it("takes the cut from the real runner's own metadata", async () => {
    const { merged } = await runReal(
      [makeFileDiff('a.ts', 34), makeFileDiff('b.ts', 5), makeFileDiff('c.ts', 24)].join('\n') +
        '\n',
      20
    )
    // 35 + 6 + 25 lines; 15 and 5 of them cut.
    expect(merged.truncation).toEqual({ truncated: true, originalLines: 66, keptLines: 46 })
  })

  // The runner counts the newline that ends a section as one more line, so a section of exactly the
  // limit is "cut" by one empty line. Nothing was left unread, and the run must stay complete.
  it('does not call a run incomplete because a section of exactly the limit ends in a newline', async () => {
    const { merged, summary } = await runReal(
      makeFileDiff('a.ts', 19) + '\n' + makeFileDiff('b.ts', 19) + '\n',
      20
    )
    expect(merged.chunking).toEqual({ total: 2, reviewed: 2 })
    expect(merged.truncation).toBeUndefined()
    expect(isIncomplete(merged)).toBe(false)
    expect(formatMarkdown(merged)).toContain('✅ No issues found.')
    expect(summary).toMatch(/truncated in 0 chunk\(s\) \(0 prepared lines excluded\)/)
  })

  it('still reports one real line over the limit', async () => {
    const { merged } = await runReal(
      makeFileDiff('a.ts', 20) + '\n' + makeFileDiff('b.ts', 19) + '\n',
      20
    )
    expect(merged.truncation).toEqual({ truncated: true, originalLines: 41, keptLines: 40 })
  })
})

describe('runChunked timing rows', () => {
  // REGRESSION. `summary.durationMs` directly beside this IS summed, and summing is what makes a
  // chunked run unreadable: the agent timeout applies per run() call, so an aggregate larger than
  // any ceiling looks like a timeout problem whether or not one exists. The three chunks carry
  // distinct, non-uniform values so a sum, a mean, and a last-chunk-wins read each produce a
  // different answer from the concatenation asserted here.
  it('concatenates one row per chunk instead of summing them', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({
          summary: { totalFindings: 0, bySeverity: {}, byAgent: {}, durationMs: 100 },
          timings: [
            {
              diffLines: 900,
              effectiveTimeoutMs: 261000,
              durationMs: 100,
              agents: [
                { name: 'security', elapsedMs: 60, attemptMs: 60, attempts: 1, status: 'ok' },
              ],
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeResult({
          summary: { totalFindings: 0, bySeverity: {}, byAgent: {}, durationMs: 250 },
          timings: [
            {
              diffLines: 1500,
              effectiveTimeoutMs: 315000,
              durationMs: 250,
              agents: [
                {
                  name: 'security',
                  elapsedMs: 240,
                  attemptMs: 240,
                  attempts: 1,
                  status: 'timeout',
                },
              ],
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeResult({
          summary: { totalFindings: 0, bySeverity: {}, byAgent: {}, durationMs: 50 },
          timings: [
            {
              diffLines: 300,
              effectiveTimeoutMs: 207000,
              durationMs: 50,
              agents: [
                { name: 'security', elapsedMs: 30, attemptMs: 30, attempts: 1, status: 'ok' },
              ],
            },
          ],
        })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(merged.timings).toHaveLength(3)
    expect(merged.timings!.map((t) => t.diffLines)).toEqual([900, 1500, 300])
    expect(merged.timings!.map((t) => t.durationMs)).toEqual([100, 250, 50])
    expect(merged.timings!.map((t) => t.effectiveTimeoutMs)).toEqual([261000, 315000, 207000])
    // The chunk that hit its ceiling stays individually identifiable -- the whole point.
    expect(merged.timings![1]!.agents[0]!.status).toBe('timeout')
    // Guard, not regression: the pre-existing aggregate contract is unchanged by this field.
    expect(merged.summary.durationMs).toBe(400)
  })
})

describe('runChunked', () => {
  it('splits a diff into one chunk per file section and calls run() once per chunk', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(3)

    await runChunked(runner, { diff }, 2000, 15)

    expect(runMock).toHaveBeenCalledTimes(3)
  })

  // REGRESSION: runner.run() resets its own per-agent progress index to 1 on every call, and this
  // function calls it once per chunk with the same onProgress callback -- so "[1/4] security"
  // prints with the IDENTICAL index on every chunk, with nothing else in the stderr stream marking
  // a chunk boundary. A real multi-chunk report had to be hand-reconstructed into a chunk-by-chunk
  // table by its reader for exactly this reason.
  it('announces which chunk is running, not just the total chunk count', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(3)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await runChunked(runner, { diff }, 2000, 15)

    const chunkLines = warnSpy.mock.calls.map((c) => c[0]).filter((m) => /chunk \d+\/\d+/.test(m))
    expect(chunkLines).toEqual([
      expect.stringContaining('chunk 1/3'),
      expect.stringContaining('chunk 2/3'),
      expect.stringContaining('chunk 3/3'),
    ])
    warnSpy.mockRestore()
  })

  it('merges findings, testFiles, and summary counts across chunks', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({
          findings: [{ id: 'a', severity: 'high', agent: 'security' } as never],
          summary: {
            totalFindings: 1,
            bySeverity: { high: 1 },
            byAgent: { security: 1 },
            durationMs: 50,
          },
        })
      )
      .mockResolvedValueOnce(
        makeResult({
          findings: [{ id: 'b', severity: 'medium', agent: 'security' } as never],
          summary: {
            totalFindings: 1,
            bySeverity: { medium: 1 },
            byAgent: { security: 1 },
            durationMs: 60,
          },
        })
      )
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    expect(merged.findings).toHaveLength(2)
    expect(merged.summary.totalFindings).toBe(2)
    expect(merged.summary.bySeverity).toEqual({ high: 1, medium: 1 })
    expect(merged.summary.durationMs).toBe(110)
  })

  it('stops after a chunk reports earlyExit, matching --fail-fast semantics', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ earlyExit: { stoppedAt: 'security' } }))
      .mockResolvedValueOnce(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(3)

    await runChunked(runner, { diff }, 2000, 15)

    expect(runMock).toHaveBeenCalledTimes(1) // stopped after the first chunk's earlyExit
  })

  it('does not report truncation on the merged result when no chunk was cut', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(3)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    expect(merged.truncation).toBeUndefined()
  })

  it('merges agentStatus across chunks -- a failure in an earlier chunk is not hidden by a later chunk succeeding', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ agentStatus: { security: 'timeout' } }))
      .mockResolvedValueOnce(makeResult({ agentStatus: { security: 'ok' } }))
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    // Last-chunk-wins would report 'ok' here, silently hiding chunk 1's real timeout and letting
    // cli/index.ts's exit code 2 (hasAgentFailures) miss it entirely.
    expect(merged.agentStatus?.security).toBe('timeout')
  })

  it('reports ok for an agent only when every chunk that ran it reported ok', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ agentStatus: { security: 'ok', dependencies: 'ok' } }))
      .mockResolvedValueOnce(makeResult({ agentStatus: { security: 'ok', dependencies: 'ok' } }))
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    expect(merged.agentStatus).toEqual({ security: 'ok', dependencies: 'ok' })
  })

  // Regression: toolAvailability was last-chunk-wins, so a partial gitleaks scan in chunk 1
  // followed by a clean chunk 2 rendered as a COMPLETED scan -- reintroducing at the chunk layer
  // the exact false claim that adding 'partial' removed at the agent layer.
  it('merges toolAvailability -- a partial scan in an earlier chunk is not hidden by a later clean one', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'partial' } }))
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'used' } }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability?.gitleaks).toBe('partial')
  })

  // Regression, and the same shape as the toolAvailability one above. filteredFiles was
  // last-chunk-wins on the premise that it was purely diagnostic. Four formatters now raise a
  // coverage warning from it, so a narrowing in chunk 1 followed by a clean chunk 2 reported as
  // fully covered -- the exact defect that warning was added to prevent, reappearing one layer up.
  it('merges filteredFiles -- a narrowing in an earlier chunk is not hidden by a later clean one', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ filteredFiles: { security: ['docs/a.md'] } }))
      .mockResolvedValueOnce(makeResult({}))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.filteredFiles?.security).toEqual(['docs/a.md'])
  })

  it('unions filteredFiles per agent across chunks, deduped and sorted', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({ filteredFiles: { security: ['docs/b.md', 'docs/a.md'] } })
      )
      .mockResolvedValueOnce(
        makeResult({ filteredFiles: { security: ['docs/b.md'], adversarial: ['docs/c.md'] } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    // Sorted, so the rendered warning does not change wording with chunk order.
    expect(merged.filteredFiles?.security).toEqual(['docs/a.md', 'docs/b.md'])
    expect(merged.filteredFiles?.adversarial).toEqual(['docs/c.md'])
  })

  // makeFileDiff above omits the '--- a/' / '+++ b/' headers a real git diff carries, and
  // extractChangedFiles reads exactly those. Attribution of a per-chunk skip therefore needs a
  // realistic diff; the shared helper is left alone because other tests depend on its line counts.
  const withHeaders = (p: string, bodyLines: number) =>
    `diff --git a/${p} b/${p}\n--- a/${p}\n+++ b/${p}\n` +
    Array.from({ length: bodyLines }, (_, i) => `+line ${i}`).join('\n')
  const twoFilesWithHeaders = () =>
    [withHeaders('file0.ts', 2500), withHeaders('file1.ts', 2500)].join('\n')
  const threeFilesWithHeaders = () =>
    [
      withHeaders('file0.ts', 2500),
      withHeaders('file1.ts', 2500),
      withHeaders('file2.ts', 2500),
    ].join('\n')

  // policy was last-chunk-wins, so an agent skipped only on the final chunk was reported as
  // skipped for the whole run and vice versa. Intersection is the only reading under which the
  // rendered "skipped entirely -- their domains were not reviewed" is true.
  it('keeps agentsSkipped only for an agent skipped in EVERY chunk', async () => {
    const skipped = {
      policy: { agentsSkipped: ['security' as const], reason: { security: 'all files excluded' } },
    }
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult(skipped))
      .mockResolvedValueOnce(makeResult(skipped))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: twoFilesWithHeaders() }, 2000, 15)

    expect(merged.policy?.agentsSkipped).toEqual(['security'])
    expect(merged.policy?.reason.security).toBe('all files excluded')
    // Reported once, as a skip -- not also as a narrowed view of the same agent.
    expect(merged.filteredFiles?.security).toBeUndefined()
  })

  it('demotes a partial skip to a narrowed view instead of claiming the agent was skipped entirely', async () => {
    // Chunk 2 omits `policy` entirely -- the real shape runner.ts:938 emits when nothing was
    // skipped, not an explicit empty object. Using the wrong shape here is what let the
    // 2026-09-12 denominator bug through: an explicit `{ agentsSkipped: [], reason: {} }` is
    // truthy and was (wrongly) counted toward the total, masking the bug it should have caught.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({ policy: { agentsSkipped: ['security'], reason: { security: 'excluded' } } })
      )
      .mockResolvedValueOnce(makeResult({}))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: twoFilesWithHeaders() }, 2000, 15)

    // It ran on chunk 2, so "skipped entirely" would be false. `policy` must be absent entirely,
    // not a truthy-but-empty object -- runner.ts's own non-chunked path can never produce
    // { agentsSkipped: [], reason: {} }, since it gates on agentsSkipped.length > 0 before ever
    // setting the field, so a chunked run doing so would contradict the documented --format json
    // contract for any consumer checking `if (result.policy)` rather than `.agentsSkipped.length`.
    expect(merged.policy).toBeUndefined()
    // But it never saw chunk 1's files, which is exactly a reduced diff.
    expect(merged.filteredFiles?.security).toEqual(['file0.ts'])
  })

  // The case that separates intersection from last-chunk-wins, and the one the previous two
  // tests did not reach: both of those had a final chunk that happened to agree with the
  // intersection, so a reverted merge passed them. Mutation testing surfaced the gap.
  it('does not claim a whole-run skip on the strength of the last chunk alone', async () => {
    // Chunk 1 omits `policy` entirely -- see the comment in the previous test for why an
    // explicit empty object here would mask the exact bug this test exists to catch.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({}))
      .mockResolvedValueOnce(
        makeResult({ policy: { agentsSkipped: ['security'], reason: { security: 'excluded' } } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: twoFilesWithHeaders() }, 2000, 15)

    // It ran on chunk 1; last-chunk-wins would have asserted it was skipped for the whole run.
    expect(merged.policy).toBeUndefined()
    expect(merged.filteredFiles?.security).toEqual(['file1.ts'])
  })

  // REGRESSION (2026-09-12): reported by the PMB peer against a real 7-chunk run, reproduced
  // independently here. `policy.agentsSkipped` claimed a whole-run skip for an agent that had
  // plainly run and found something, in the same result object -- verified by cross-referencing
  // `agentStatus` (`ok`) and `summary.byAgent` (nonzero) at the time. Root cause: the denominator
  // was `withPolicy.length` (chunks reporting ANY skip), not the total chunk count, so a chunk
  // where the agent ran cleanly (no `.policy` field, per runner.ts:938) was silently excluded from
  // both sides of the fraction and could never disprove a full-run skip.
  it('does not claim a whole-run skip when an untouched-by-skip chunk found something', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({ policy: { agentsSkipped: ['security'], reason: { security: 'excluded' } } })
      )
      .mockResolvedValueOnce(
        makeResult({ policy: { agentsSkipped: ['security'], reason: { security: 'excluded' } } })
      )
      // The chunk where security ran cleanly. No `.policy` field at all -- that is what "nothing
      // was skipped in this chunk" looks like in real output (agentStatus.security: 'ok' there,
      // in the real report this reproduces).
      .mockResolvedValueOnce(makeResult({}))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: threeFilesWithHeaders() }, 2000, 15)

    // It ran cleanly on chunk 3, so "skipped entirely" would be false -- the buggy denominator
    // (chunks-with-any-skip = 2) missed this and claimed a whole-run skip anyway.
    expect(merged.policy).toBeUndefined()
    expect(merged.filteredFiles?.security).toEqual(['file0.ts', 'file1.ts'])
  })

  // Found by opposition review of the #83/#84 merge: "skipped in every chunk that ran" is only
  // "skipped entirely" when every chunk RAN. `earlyExit` breaking the loop early means the
  // remaining chunks were never examined -- they might not have excluded this agent at all -- so
  // the same demotion mergeToolAvailability applies via coverageIncomplete must apply here too.
  it('demotes a full-run skip to a narrowed view when the chunk loop broke early', async () => {
    const skippedLicense = {
      policy: { agentsSkipped: ['license' as const], reason: { license: 'excluded' } },
    }
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult(skippedLicense))
      .mockResolvedValueOnce({
        ...makeResult(skippedLicense),
        earlyExit: { stoppedAt: 'security' },
      })
    const runner = { run: runMock } as unknown as SwarmRunner
    const fiveFilesWithHeaders = [0, 1, 2, 3, 4]
      .map((i) => withHeaders(`file${i}.ts`, 2500))
      .join('\n')

    const merged = await runChunked(runner, { diff: fiveFilesWithHeaders }, 2000, 15)

    // Only 2 of 5 planned chunks ran (the loop broke on chunk 2's earlyExit) -- license was
    // skipped in both, but chunks 3-5 were never seen, so "skipped entirely" is not provable.
    expect(merged.policy).toBeUndefined()
    // Demoted, not dropped: the files license was excluded from in the chunks that DID run are
    // still reported, as a narrowed view rather than a full-run skip.
    expect(merged.filteredFiles?.license).toEqual(['file0.ts', 'file1.ts'])
  })

  it('omits filteredFiles entirely when no chunk withheld anything', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult({}))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.filteredFiles).toBeUndefined()
  })

  // A tool that ran on one chunk and not another covered part of the diff and not the rest, which
  // is what 'partial' means. Reporting 'unavailable-llm-fallback' here would claim it never ran.
  it('collapses a used/unavailable disagreement to partial rather than to unavailable', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'used' } }))
      .mockResolvedValueOnce(
        makeResult({ toolAvailability: { gitleaks: 'unavailable-llm-fallback' } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability?.gitleaks).toBe('partial')
  })

  it('reports used for a tool only when every chunk that reported it said used', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'used', lizard: 'used' } }))
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'used', lizard: 'used' } }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability).toEqual({ gitleaks: 'used', lizard: 'used' })
  })

  // 'not-applicable' is neutral: a chunk with no manifest changes says nothing about npm audit and
  // must not degrade a verdict another chunk legitimately earned. Ordered with 'used' FIRST on
  // purpose -- the reverse order passes under last-chunk-wins too, so it would not be falsifying.
  it('ignores not-applicable chunks when another chunk reported a substantive value', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { npmAudit: 'used' } }))
      .mockResolvedValueOnce(makeResult({ toolAvailability: { npmAudit: 'not-applicable' } }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability?.npmAudit).toBe('used')
  })

  it('keeps not-applicable when it is the only value any chunk reported', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { npmAudit: 'not-applicable' } }))
      .mockResolvedValueOnce(makeResult({ toolAvailability: { npmAudit: 'not-applicable' } }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability?.npmAudit).toBe('not-applicable')
  })

  it('omits toolAvailability entirely when no chunk reported any tool', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability).toBeUndefined()
  })

  it('caps merged findings at maxFindings instead of returning chunkCount x maxFindings', async () => {
    const makeFindings = (n: number, prefix: string) =>
      Array.from(
        { length: n },
        (_, i) =>
          ({
            id: `${prefix}${i}`,
            severity: 'medium',
            basis: 'VERIFIED',
            agent: 'security',
          }) as never
      )
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ findings: makeFindings(10, 'a') }))
      .mockResolvedValueOnce(makeResult({ findings: makeFindings(10, 'b') }))
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    // A plain flatMap would report 20 -- every other code path in this project caps at
    // maxFindings, and --chunk should not be the one exception.
    expect(merged.findings).toHaveLength(15)
    expect(merged.summary.totalFindings).toBe(15)
  })

  it('sorts merged findings globally by severity, not chunk-then-severity', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({
          findings: [
            { id: 'a', severity: 'medium', basis: 'VERIFIED', agent: 'security' } as never,
          ],
        })
      )
      .mockResolvedValueOnce(
        makeResult({
          findings: [
            { id: 'b', severity: 'critical', basis: 'VERIFIED', agent: 'security' } as never,
          ],
        })
      )
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    // Chunk 2's critical finding must sort ahead of chunk 1's medium finding in the final report,
    // not just appear after it because its chunk ran later.
    expect(merged.findings.map((f) => (f as { id: string }).id)).toEqual(['b', 'a'])
  })

  it('merges evidenceCheckFilter across chunks instead of only keeping the last chunk', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({
          evidenceCheckFilter: {
            checkedCount: 2,
            unavailableCount: 0,
            unavailableReasons: [],
            flagged: [
              {
                agent: 'security',
                title: 'Chunk 1 flagged finding',
                file: 'a.ts',
                line: 1,
                claim: 'x',
                evidence: 'y',
                reason: 'z',
                preFilterAgreed: null,
              } as never,
            ],
          },
        })
      )
      .mockResolvedValueOnce(
        makeResult({
          evidenceCheckFilter: {
            checkedCount: 1,
            unavailableCount: 1,
            unavailableReasons: ['timeout'],
            flagged: [],
          },
        })
      )
    const runner = { run: runMock } as unknown as SwarmRunner
    const diff = makeMultiFileDiff(2)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    // A last-chunk-wins merge would silently drop chunk 1's flagged finding -- exactly the kind
    // of possibly-unsupported finding a reader relying on --verify-evidence needs to see.
    expect(merged.evidenceCheckFilter?.flagged).toHaveLength(1)
    expect(merged.evidenceCheckFilter?.flagged[0].title).toBe('Chunk 1 flagged finding')
    expect(merged.evidenceCheckFilter?.checkedCount).toBe(3)
    expect(merged.evidenceCheckFilter?.unavailableCount).toBe(1)
    expect(merged.evidenceCheckFilter?.unavailableReasons).toEqual(['timeout'])
  })
})

// Every chunk holding a root manifest audits the whole project, so when the two manifests land in
// different chunks the same audit is reported twice. Only the tools and the model are stubbed: the
// parsers, agents, orchestrator, split and merge are real.
describe('runChunked — npm audit findings repeated by several chunks (real SwarmRunner)', () => {
  const LIMIT = 64
  const section = (file: string, lines: number) =>
    `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -0,0 +1,${lines} @@\n` +
    Array.from({ length: lines }, (_, i) => `+line ${i}`).join('\n') +
    '\n'
  const LOCKFILE = section('package-lock.json', 60)
  const MANIFEST = section('package.json', 5)
  const SOURCE = section('src/core/parsing.ts', 60)

  type Vuln = { severity?: string; range?: string; title?: string; url?: string }
  const auditReport = (vulns: Record<string, Vuln>) =>
    JSON.stringify({
      auditReportVersion: 2,
      vulnerabilities: Object.fromEntries(
        Object.entries(vulns).map(([name, v]) => [
          name,
          {
            name,
            severity: v.severity ?? 'high',
            via: [
              { title: v.title ?? `Flaw in ${name}`, url: v.url ?? `https://advisory/${name}` },
            ],
            range: v.range ?? '<2.0.0',
            fixAvailable: true,
          },
        ])
      ),
    })
  const packages = (n: number): Record<string, Vuln> =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`pkg-${i}`, {}]))
  const reversed = (vulns: Record<string, Vuln>) =>
    Object.fromEntries(Object.entries(vulns).reverse())

  // Each call to npm audit returns the next report. gitleaks finds one leak, in the source file.
  const stubTools = (...audits: string[]) => {
    const [leak] = JSON.parse(readFileSync('tests/fixtures/gitleaks-leak-found.json', 'utf-8'))
    vi.mocked(runTool).mockImplementation(async (cmd, args) => {
      if (cmd === 'npm') return audits.shift() ?? null
      const file = args[args.indexOf('--source') + 1]
      return file === 'src/core/parsing.ts' ? JSON.stringify([{ ...leak, File: file }]) : '[]'
    })
  }
  const review = async (diff: string, agents: AgentName[], modelFinding?: object) => {
    const provider: LLMProvider = {
      chat: vi.fn().mockResolvedValue(JSON.stringify(modelFinding ? [modelFinding] : [])),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const runner = new SwarmRunner({ ...DEFAULT_CONFIG, agents }, provider)
    return runChunked(runner, { diff, projectPath: '.' }, LIMIT, DEFAULT_CONFIG.maxFindings)
  }
  const npmAudits = () => vi.mocked(runTool).mock.calls.filter(([cmd]) => cmd === 'npm').length
  const auditTitles = (result: ReviewResult) =>
    result.findings.filter((f) => f.source === 'npm-audit').map((f) => f.title)

  beforeEach(() => {
    vi.mocked(runTool).mockClear()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    const actual = await vi.importActual<typeof import('../../src/utils/shell.js')>(
      '../../src/utils/shell.js'
    )
    vi.mocked(runTool).mockImplementation(actual.runTool)
  })

  it.each([
    { order: 'lockfile first', diff: LOCKFILE + MANIFEST + SOURCE },
    { order: 'package.json first', diff: MANIFEST + LOCKFILE + SOURCE },
  ])(
    'publishes each once, so repeats cannot push a gitleaks High past the cap ($order)',
    async ({ diff }) => {
      stubTools(auditReport(packages(10)), auditReport(reversed(packages(10))))
      const result = await review(diff, ['dependencies', 'secrets'])

      expect(result.findings.filter((f) => f.source === 'gitleaks')).toHaveLength(1)
      expect(auditTitles(result).sort()).toEqual(
        Object.keys(packages(10)).map((name) => `Known vulnerability in ${name}`)
      )
      expect(result.summary.totalFindings).toBe(11)
      expect(result.summary.bySeverity).toEqual({ high: 11 })
      expect(result.summary.byAgent).toEqual({ dependencies: 10, secrets: 1 })
      // Only the merged findings change: every chunk still runs, and both audits still happen.
      expect(npmAudits()).toBe(2)
      expect(result.chunking).toEqual({ reviewed: 3, total: 3 })
      expect(result.agentStatus).toEqual({ dependencies: 'ok', secrets: 'ok' })
      expect(result.toolAvailability).toEqual({ npmAudit: 'used', gitleaks: 'used' })
      expect(result.earlyExit).toBeUndefined()
    }
  )

  it('matches findings listed in a different order, not by their generated ids', async () => {
    // Ids are numbered by position, so id 0 is pkg-0 in the first chunk and pkg-2 in the second.
    stubTools(
      auditReport({ 'pkg-0': {}, 'pkg-1': {} }),
      auditReport({ 'pkg-2': {}, 'pkg-1': {}, 'pkg-0': {} })
    )
    const result = await review(LOCKFILE + MANIFEST, ['dependencies'])
    expect(auditTitles(result).sort()).toEqual(
      ['pkg-0', 'pkg-1', 'pkg-2'].map((name) => `Known vulnerability in ${name}`)
    )
  })

  it('publishes each once when both manifests share a chunk', async () => {
    stubTools(auditReport(packages(3)))
    const result = await review(section('package-lock.json', 5) + MANIFEST, ['dependencies'])
    expect(npmAudits()).toBe(1)
    expect(auditTitles(result)).toHaveLength(3)
    expect(result.summary.bySeverity).toEqual({ high: 3 })
  })

  it.each([
    ['severity', { severity: 'critical' }],
    ['affected range', { range: '<3.0.0' }],
    ['advisory', { title: 'Another flaw' }],
  ])('keeps both findings for one package when the %s differs', async (_, change) => {
    stubTools(auditReport({ 'pkg-0': {} }), auditReport({ 'pkg-0': change }))
    const result = await review(LOCKFILE + MANIFEST, ['dependencies'])
    expect(auditTitles(result)).toHaveLength(2)
  })

  it('keeps both packages when they share one advisory', async () => {
    const shared = { title: 'Shared flaw', url: 'https://advisory/shared' }
    const report = auditReport({ 'pkg-0': shared, 'pkg-1': shared })
    stubTools(report, report)
    const result = await review(LOCKFILE + MANIFEST, ['dependencies'])
    expect(auditTitles(result).sort()).toEqual([
      'Known vulnerability in pkg-0',
      'Known vulnerability in pkg-1',
    ])
  })

  it('keeps the copy that records a merged model finding, whichever chunk ran first', async () => {
    stubTools(auditReport(packages(1)), auditReport(packages(1)))
    const result = await review(LOCKFILE + MANIFEST, ['dependencies', 'design'], {
      severity: 'medium',
      basis: 'VERIFIED',
      file: 'package.json',
      line: 1,
      title: 'Model finding',
      detail: 'detail',
      suggestion: 'suggestion',
    })
    expect(auditTitles(result)).toHaveLength(1)
    expect(result.findings[0].corroboratingAgents).toEqual(['design'])
  })

  it.each(['llm', 'gitleaks'])('does not merge repeated %s findings', async (source) => {
    const repeated = { id: 'x', severity: 'high', basis: 'VERIFIED', title: 'Same', source }
    const run = vi.fn().mockResolvedValue(makeResult({ findings: [repeated as never] }))
    const runner = { run } as unknown as SwarmRunner
    const result = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)
    expect(result.findings).toHaveLength(2)
  })
})

describe('splitByFileBoundary', () => {
  it('never splits a single file section across two chunks', () => {
    // file0 alone (2500 lines) exceeds maxLines (2000) -- the old raw-line-count chunker would
    // have cut it mid-file; this must keep the whole file --git header + hunk body together.
    const diff = makeFileDiff('file0.ts', 2500)

    const chunks = splitByFileBoundary(diff, 2000)

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toBe(diff)
    // Every line of the file's own diff --git header must land in the same chunk as its body --
    // this is the exact bug class being fixed: a header in chunk N with body spilling into N+1.
    expect(chunks[0]).toContain('diff --git a/file0.ts b/file0.ts')
  })

  it('packs multiple small file sections into one chunk when they fit under maxLines', () => {
    const diff = [makeFileDiff('a.ts', 500), makeFileDiff('b.ts', 500)].join('\n')

    const chunks = splitByFileBoundary(diff, 2000)

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toContain('a.ts')
    expect(chunks[0]).toContain('b.ts')
  })

  it('starts a new chunk when adding the next file section would exceed maxLines', () => {
    const diff = [makeFileDiff('a.ts', 1500), makeFileDiff('b.ts', 1500)].join('\n')

    const chunks = splitByFileBoundary(diff, 2000)

    expect(chunks).toHaveLength(2)
    expect(chunks[0]).toContain('a.ts')
    expect(chunks[0]).not.toContain('b.ts')
    expect(chunks[1]).toContain('b.ts')
    expect(chunks[1]).not.toContain('a.ts')
  })

  it('returns a single chunk containing everything when the whole diff fits under maxLines', () => {
    const diff = makeMultiFileDiff(2, 100)

    const chunks = splitByFileBoundary(diff, 10000)

    expect(chunks).toHaveLength(1)
  })

  it('handles an empty diff without crashing', () => {
    expect(splitByFileBoundary('', 2000)).toEqual([''])
  })
})

describe('runChunked — chunk coverage when the loop breaks early', () => {
  it('records how many chunks were reviewed when a chunk stops the run', async () => {
    // The sibling test above already asserts run() was called twice and it passes today, which is
    // exactly why it proves nothing: mergeResults only ever sees the chunks that RAN, so a
    // complete 2-chunk run and a 3-chunk run that broke at 2 are identical inputs to it. The
    // ratio is the only thing that can tell them apart.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult())
      .mockResolvedValueOnce(makeResult({ earlyExit: { stoppedAt: 'security' } }))
      .mockResolvedValueOnce(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(runMock).toHaveBeenCalledTimes(2)
    expect(merged.chunking).toEqual({ total: 3, reviewed: 2 })
  })

  it('records full coverage on a run that reviewed every chunk', async () => {
    // Always set, never conditional: every surface gates on `reviewed < total`, so an absent field
    // on a complete run would be indistinguishable from an absent field on an old archived result.
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(merged.chunking).toEqual({ total: 3, reviewed: 3 })
  })

  it('reports the largest agent roster any chunk planned, not the last chunk that ran', async () => {
    // runner.ts derives its roster from THAT CHUNK'S diff -- the migration-safety gate and
    // agentPolicy both consult the changed files -- so the count legitimately differs per chunk.
    // The larger value is deliberately FIRST: the reverse order passes under last-chunk-wins too,
    // which would make this test decorative rather than falsifying.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ agentsPlanned: 15 }))
      .mockResolvedValueOnce(makeResult({ agentsPlanned: 14 }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.agentsPlanned).toBe(15)
  })

  it('omits agentsPlanned entirely when no chunk reported one', async () => {
    // Guard: Math.max() of an empty list is -Infinity, and a negative denominator would render
    // worse than no denominator at all.
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.agentsPlanned).toBeUndefined()
  })
})

describe('runChunked — a deterministic tool must not claim coverage it did not have', () => {
  it('degrades a tool from used to partial when the chunk loop stopped early', async () => {
    // Every chunk that RAN reported 'used', so they agree and the merge reported 'used' -- a
    // positive claim that gitleaks scanned the whole diff, made about chunks it never saw.
    // 'used' renders nothing on any surface, so the claim was made by silence.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ toolAvailability: { gitleaks: 'used' } }))
      .mockResolvedValueOnce(
        makeResult({ toolAvailability: { gitleaks: 'used' }, earlyExit: { stoppedAt: 'security' } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(merged.toolAvailability?.gitleaks).toBe('partial')
  })

  it('leaves a tool as used when every chunk was reviewed', async () => {
    // Guard: only an INCOMPLETE run degrades. A complete chunked run must still be able to report
    // that gitleaks genuinely covered everything, or the signal becomes meaningless.
    const runMock = vi
      .fn()
      .mockResolvedValue(makeResult({ toolAvailability: { gitleaks: 'used' } }))
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(merged.toolAvailability?.gitleaks).toBe('used')
  })

  it('does not promote not-applicable or unavailable to partial on a short run', async () => {
    // Only a positive coverage claim is degraded. 'unavailable-llm-fallback' asserts the tool did
    // not run at all, which stays true regardless of how many chunks were reviewed -- rewriting it
    // would tell the reader to investigate skipped files instead of installing the tool.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({ toolAvailability: { gitleaks: 'unavailable-llm-fallback' } })
      )
      .mockResolvedValueOnce(
        makeResult({
          toolAvailability: { gitleaks: 'unavailable-llm-fallback' },
          earlyExit: { stoppedAt: 'security' },
        })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(merged.toolAvailability?.gitleaks).toBe('unavailable-llm-fallback')
  })

  it('floors agentsPlanned at the merged agentStatus size so it cannot fall below it', async () => {
    // Math.max of per-chunk roster SIZES is not an upper bound on the UNION of agent names
    // mergeAgentStatus builds: two chunks whose agentPolicy allows disjoint agents each report 2
    // while the union is 4, and every surface then renders agentsPlanned - agentsRan as -2.
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeResult({ agentsPlanned: 2, agentStatus: { security: 'ok', correctness: 'ok' } })
      )
      .mockResolvedValueOnce(
        makeResult({ agentsPlanned: 2, agentStatus: { design: 'ok', dependencies: 'ok' } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner

    const merged = await runChunked(runner, { diff: makeMultiFileDiff(2) }, 2000, 15)

    expect(Object.keys(merged.agentStatus ?? {})).toHaveLength(4)
    expect(merged.agentsPlanned).toBe(4)
  })
})

// ---------------------------------------------------------------------------------------------
// Binary payload omission. BIN_SECTION is real `git diff --binary` output (two blocks, each
// ending in an empty line), so a structural check that drifts from git's format fails here.
// ---------------------------------------------------------------------------------------------
const BIN_SECTION =
  'diff --git a/img.png b/img.png\n' +
  'index a6a3e7f..c9e924a 100644\n' +
  'GIT binary patch\n' +
  'literal 13\n' +
  'UcmeAS@N?(olHy|E<X~q5021i|$N&HU\n' +
  '\n' +
  'literal 11\n' +
  'ScmeAS@N?(olHy`uWC8#WNdc_@\n' +
  '\n'
const BIN_PREPARED =
  'diff --git a/img.png b/img.png\n' +
  'index a6a3e7f..c9e924a 100644\n' +
  '[ai-review] binary content not reviewed (7 lines of patch data omitted)\n'
const TEXT_A =
  'diff --git a/a.ts b/a.ts\nindex 1111111..2222222 100644\n--- a/a.ts\n+++ b/a.ts\n' +
  '@@ -1 +1,2 @@\n a\n+b\n'
const TEXT_B =
  'diff --git a/b.ts b/b.ts\nindex 3333333..4444444 100644\n--- a/b.ts\n+++ b/b.ts\n' +
  '@@ -1 +1,2 @@\n x\n+y\n'
// A large but structurally valid payload: 'z' declares 52 bytes, so 65 base85 characters.
function bigBinarySection(path: string, dataLines: number): string {
  const data = Array.from({ length: dataLines }, () => 'z' + '0'.repeat(65)).join('\n')
  return (
    `diff --git a/${path} b/${path}\nindex 1111111..2222222 100644\n` +
    `GIT binary patch\nliteral 9999\n${data}\n\n`
  )
}
const BASE85_DATA_LINE = /^[A-Za-z][0-9A-Za-z!#$%&()*+\-;<=>?@^_`{|}~]{20,}$/m
const warnLines = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => String(c[0]))

describe('omitBinaryPatches — recognised payloads', () => {
  it('replaces a payload with one placeholder, keeps headers, leaves text byte-identical', () => {
    const r = omitBinaryPatches(TEXT_A + BIN_SECTION + TEXT_B)

    expect(r.diff).toBe(TEXT_A + BIN_PREPARED + TEXT_B)
    expect(r).toMatchObject({ omittedSections: 1, omittedLines: 7, unavailableSections: 0 })
    expect(r.malformedSections).toBe(0)
  })

  it('accepts a forward block with no reverse block', () => {
    const forwardOnly = BIN_SECTION.replace('literal 11\nScmeAS@N?(olHy`uWC8#WNdc_@\n\n', '')

    const r = omitBinaryPatches(forwardOnly)

    expect(r.diff).toContain('(4 lines of patch data omitted)')
    expect(r.omittedLines).toBe(4)
  })

  it('accepts a delta block', () => {
    expect(omitBinaryPatches(BIN_SECTION.replace('literal 11', 'delta 11')).omittedSections).toBe(1)
  })

  it('replaces each repeated section on its own and counts every occurrence', () => {
    const r = omitBinaryPatches([TEXT_A, BIN_SECTION, TEXT_A, BIN_SECTION].join(''))

    expect(r.diff).toBe([TEXT_A, BIN_PREPARED, TEXT_A, BIN_PREPARED].join(''))
    expect(r.omittedSections).toBe(2)
    expect(r.omittedLines).toBe(14)
  })

  it('is idempotent: a second pass changes nothing and finds nothing to omit', () => {
    const once = omitBinaryPatches(TEXT_A + BIN_SECTION + TEXT_B)
    const twice = omitBinaryPatches(once.diff)

    expect(twice.diff).toBe(once.diff)
    expect(twice).toMatchObject({
      omittedSections: 0,
      unavailableSections: 0,
      malformedSections: 0,
    })
  })

  it('keeps a final section without a trailing newline byte-identical', () => {
    const last = 'diff --git a/c.ts b/c.ts\n@@ -1 +1 @@\n-p\n+q'

    expect(omitBinaryPatches(TEXT_A + last).diff).toBe(TEXT_A + last)
  })
})

describe('omitBinaryPatches — ordinary text is preserved with no warning', () => {
  it('does not count a conflict section after a binary one as part of it', () => {
    const conflict = 'diff --cc c.txt\nindex 1,2..0\nGIT binary patch\n'
    const r = omitBinaryPatches(BIN_SECTION + conflict)
    expect(r).toMatchObject({ omittedSections: 1, malformedSections: 0 })
    expect(r.diff.endsWith(conflict)).toBe(true)
  })

  it('never inspects a preamble before the first diff --git, even one holding the marker', () => {
    const preamble = 'From abc\nSubject: x\n\nGIT binary patch\nliteral 3\n\n'
    const r = omitBinaryPatches(preamble + TEXT_A)

    expect(r.diff).toBe(preamble + TEXT_A)
    expect(r).toMatchObject({ omittedSections: 0, unavailableSections: 0, malformedSections: 0 })
    expect(describeBinaryOmission(r)).toEqual([])
  })

  it('treats +GIT binary patch inside a text hunk as content, not a marker', () => {
    const text =
      'diff --git a/n.md b/n.md\n--- a/n.md\n+++ b/n.md\n@@ -0,0 +1,3 @@\n' +
      '+GIT binary patch\n+literal 13\n+UcmeAS@N?(olHy|E<X~q5021i|$N&HU\n'
    const r = omitBinaryPatches(text)

    expect(r.diff).toBe(text)
    expect(r).toMatchObject({ omittedSections: 0, unavailableSections: 0, malformedSections: 0 })
    expect(describeBinaryOmission(r)).toEqual([])
  })
})

describe('omitBinaryPatches — Binary files ... differ', () => {
  it('keeps the section intact and counts it as unavailable, without a warning', () => {
    const section =
      'diff --git a/old.png b/new.png\nindex a6a3e7f..c9e924a 100644\n' +
      'Binary files a/old.png and b/new.png differ\n'
    const r = omitBinaryPatches(TEXT_A + section)

    expect(r.diff).toBe(TEXT_A + section)
    expect(r).toMatchObject({ omittedSections: 0, unavailableSections: 1, malformedSections: 0 })
    const lines = describeBinaryOmission(r)
    expect(lines).toEqual([expect.stringContaining('Binary content unavailable for review: 1')])
    expect(lines.join('\n')).not.toMatch(/WARNING/)
  })

  it('keeps and warns about an unprefixed marker after the "Binary files" line', () => {
    const section =
      'diff --git a/u.png b/u.png\nBinary files a/u.png and b/u.png differ\n' +
      'GIT binary patch\nliteral 13\nUcmeAS@N?(olHy|E<X~q5021i|$N&HU\n\n'
    const r = omitBinaryPatches(TEXT_A + section)

    expect(r.diff).toBe(TEXT_A + section)
    expect(r).toMatchObject({ omittedSections: 0, unavailableSections: 1, malformedSections: 1 })
    expect(describeBinaryOmission(r)).toContainEqual(expect.stringMatching(/WARNING: 1 section/))
  })
})

describe('omitBinaryPatches — malformed binary sections are kept whole and warned', () => {
  const head = 'diff --git a/m.png b/m.png\nindex 1111111..2222222 100644\nGIT binary patch\n'
  const goodLine = 'UcmeAS@N?(olHy|E<X~q5021i|$N&HU'
  const cases: Array<[string, string]> = [
    ['marker with no block', head + 'not a block\n'],
    ['non-numeric block header', head + `literal x\n${goodLine}\n\n`],
    ['block header with no data line', head + 'literal 0\n\n'],
    ['character outside the base85 alphabet', head + `literal 13\n${goodLine.slice(0, -1)}"\n\n`],
    [
      'data line shorter than its declared length',
      head + `literal 13\n${goodLine.slice(0, -1)}\n\n`,
    ],
    ['invalid length character', head + `literal 13\n0${goodLine.slice(1)}\n\n`],
    ['block not terminated by an empty line', head + `literal 13\n${goodLine}\n`],
    ['block size with a leading zero', head + `literal 013\n${goodLine}\n\n`],
    ['CRLF line endings', BIN_SECTION.replace(/\n/g, '\r\n')],
    [
      'unprefixed marker after a text hunk',
      'diff --git a/w.ts b/w.ts\n--- a/w.ts\n+++ b/w.ts\n@@ -1 +1 @@\n-a\n+b\nGIT binary patch\n',
    ],
    // The damaged headers that are detected after a recognised block, here in the forward
    // position: the whole section is kept and warned about.
    ['forward header with no size (`literal`)', head + `literal\n${goodLine}\n\n`],
    ['capitalised forward header (`Literal 13`)', head + `Literal 13\n${goodLine}\n\n`],
    ['forward header with no space (`literal13`)', head + `literal13\n${goodLine}\n\n`],
    ['indented forward header (` literal 13`)', head + ` literal 13\n${goodLine}\n\n`],
    ['upper-case forward header (`LITERAL 13`)', head + `LITERAL 13\n${goodLine}\n\n`],
  ]

  it.each(cases)('%s', (_name, section) => {
    const r = omitBinaryPatches(TEXT_A + section + TEXT_B)

    expect(r.diff).toBe(TEXT_A + section + TEXT_B)
    expect(r).toMatchObject({ omittedSections: 0, omittedLines: 0, malformedSections: 1 })
    expect(describeBinaryOmission(r)).toEqual([
      expect.stringMatching(
        /^\[ai-review\] WARNING: 1 section\(s\) contain "GIT binary patch" data/
      ),
    ])
  })
})

// Amended R3: only the recognised block span is replaced; every byte after it is kept. These pin
// both directions -- trailing lines are never dropped (the concealment risk of a looser check), and
// trailing lines no longer stop the span from being replaced (the C1 failure on real packets).
describe('omitBinaryPatches — bytes after the recognised span are preserved', () => {
  const head = 'diff --git a/m.png b/m.png\nindex 1111111..2222222 100644\n'
  const forward = 'GIT binary patch\nliteral 13\nUcmeAS@N?(olHy|E<X~q5021i|$N&HU\n\n'
  const placeholder = (n: number) =>
    `[ai-review] binary content not reviewed (${n} lines of patch data omitted)\n`

  it('keeps the /change-review commit separator that follows the last block', () => {
    const separator = '\ncommit 88a65cbde603224d41eadb4fc0fd158b03486e81\n'
    const r = omitBinaryPatches(TEXT_A + BIN_SECTION + separator + TEXT_B)

    expect(r.diff).toBe(TEXT_A + BIN_PREPARED + separator + TEXT_B)
    expect(r).toMatchObject({ omittedSections: 1, omittedLines: 7, malformedSections: 0 })
  })

  it('keeps junk after a forward and reverse block, without dropping or counting it as binary', () => {
    const r = omitBinaryPatches(BIN_SECTION + 'junk\n')

    expect(r.diff).toBe(BIN_PREPARED + 'junk\n')
    expect(r).toMatchObject({ omittedSections: 1, omittedLines: 7, malformedSections: 0 })
  })

  // A damaged block with a header after a recognised forward block must be reported, not just
  // kept.
  const reverseData = 'ScmeAS@N?(olHy`uWC8#WNdc_@\n\n'
  const damagedReverses: Array<[string, string]> = [
    ['a reverse data line of the wrong length', 'literal 11\nScmeAS\n\n'],
    ['a reverse block cut off before its empty line', 'literal 11\nScmeAS@N?(olHy`uWC8#WNdc_@\n'],
    ['a header with no size (`literal`)', 'literal\n' + reverseData],
    ['a capitalised header (`Literal 11`)', 'Literal 11\n' + reverseData],
    ['a header with no space (`literal11`)', 'literal11\n' + reverseData],
    ['an indented header (` literal 11`)', ' literal 11\n' + reverseData],
    ['an upper-case header (`LITERAL 11`)', 'LITERAL 11\n' + reverseData],
    ['a CRLF header (`literal 11\\r`)', 'literal 11\r\n' + reverseData],
  ]
  it.each(damagedReverses)(
    'omits the forward block, keeps %s byte-for-byte, and reports it',
    (_name, damaged) => {
      const r = omitBinaryPatches(head + forward + damaged + TEXT_B)

      expect(r.diff).toBe(head + placeholder(4) + damaged + TEXT_B)
      expect(r).toMatchObject({ omittedSections: 1, omittedLines: 4, malformedSections: 1 })
      expect(describeBinaryOmission(r)).toContainEqual(
        expect.stringMatching(
          /^\[ai-review\] WARNING: 1 section\(s\) contain "GIT binary patch" data/
        )
      )
    }
  )

  it('keeps and reports a third block after a recognised forward and reverse block', () => {
    const third = 'literal 11\n' + reverseData
    const r = omitBinaryPatches(head + forward + 'literal 11\n' + reverseData + third + TEXT_B)

    expect(r.diff).toBe(head + placeholder(7) + third + TEXT_B)
    expect(r).toMatchObject({ omittedSections: 1, omittedLines: 7, malformedSections: 1 })
  })

  // Legitimate text after the span -- what a /change-review packet appends, or a line that only
  // resembles a block -- is kept and never counted or warned about.
  const legitimateTrailing: Array<[string, string]> = [
    ['the /change-review commit separator', '\ncommit 88a65cbde603224d41eadb4fc0fd158b03486e81\n'],
    ['the separator without its empty line', 'commit 88a65cbde603224d41eadb4fc0fd158b03486e81\n'],
    ['text that starts with a block keyword', 'delta of the change is small\n'],
    ['a lone word that starts with a keyword', 'literally\n'],
    ['a capitalised keyword followed by prose', 'Literal translation follows\n'],
    ['a word that is base85-shaped by length alone', 'Bugfix\n'],
    ['a short word with a symbol and digit (`Dump-1`)', 'Dump-1\n'],
    ['a short word with a symbol and digits (`Hotfix-2024`)', 'Hotfix-2024\n'],
    ['a sentence', 'See the README for details.\n'],
  ]
  it.each(legitimateTrailing)(
    'keeps %s after the span without counting or warning',
    (_name, text) => {
      for (const blocks of [forward, forward + 'literal 11\n' + reverseData]) {
        const r = omitBinaryPatches(head + blocks + text + TEXT_B)

        expect(r.diff).toBe(head + placeholder(blocks === forward ? 4 : 7) + text + TEXT_B)
        expect(r.malformedSections).toBe(0)
        expect(describeBinaryOmission(r).join('\n')).not.toMatch(/WARNING/)
      }
    }
  )

  // Documented detection limits, pinned so a change to them is deliberate: base85 data with no
  // header can have the shape of ordinary text (`Dump-1` above has the exact shape of a data
  // line), so it is kept byte-for-byte but not counted.
  it('keeps, without counting, base85 data with no block header after the span', () => {
    const r = omitBinaryPatches(head + forward + reverseData + TEXT_B)

    expect(r.diff).toBe(head + placeholder(4) + reverseData + TEXT_B)
    expect(r.malformedSections).toBe(0)
  })

  // Damage that leaves the line after the span empty cannot be told from the separator's empty
  // line, so it is kept byte-for-byte but not counted either.
  it('keeps, without counting, a reverse block separated from the span by an empty line', () => {
    const gapped = '\nliteral 11\n' + reverseData
    const r = omitBinaryPatches(head + forward + gapped + TEXT_B)

    expect(r.diff).toBe(head + placeholder(4) + gapped + TEXT_B)
    expect(r.malformedSections).toBe(0)
  })

  it('keeps a second, unrecognised marker after the span and flags it as malformed', () => {
    const r = omitBinaryPatches(head + forward + 'GIT binary patch\nliteral x\n\n')

    expect(r.diff).toBe(head + placeholder(4) + 'GIT binary patch\nliteral x\n\n')
    expect(r).toMatchObject({ omittedSections: 1, malformedSections: 1 })
    expect(omitBinaryPatches(r.diff).diff).toBe(r.diff) // still idempotent
  })
})

describe('describeBinaryOmission', () => {
  it('reports counts only, never a file path', () => {
    const named = BIN_SECTION.replace(/img\.png/g, 'customer-acme-secret.png')
    const unavailable =
      'diff --git a/q-secret.png b/q-secret.png\n' +
      'Binary files a/q-secret.png and b/q-secret.png differ\n'

    const lines = describeBinaryOmission(omitBinaryPatches(named + unavailable))

    expect(lines).toHaveLength(2)
    expect(lines.join('\n')).not.toMatch(/secret/)
  })

  it('prints nothing for a text-only diff', () => {
    expect(describeBinaryOmission(omitBinaryPatches(TEXT_A + TEXT_B))).toEqual([])
  })
})

describe('runChunked — preparation and stderr coverage messages (stub runner)', () => {
  it('opens with the prepared count and configured limit, and never claims full coverage', async () => {
    const runner = { run: vi.fn().mockResolvedValue(makeResult()) } as unknown as SwarmRunner
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    const lines = warnLines(warnSpy)
    expect(lines[0]).toBe('[ai-review] prepared 3 chunk(s); configured line limit 2000 (--chunk).')
    expect(lines.join('\n')).not.toMatch(/full (diff )?coverage/i)
    warnSpy.mockRestore()
  })

  it('omits binary payloads before the split, so an image is not its own oversized chunk', async () => {
    const runMock = vi.fn().mockResolvedValue(makeResult())
    const runner = { run: runMock } as unknown as SwarmRunner
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const diff = TEXT_A + bigBinarySection('big.png', 3000) + TEXT_B

    await runChunked(runner, { diff }, 2000, 15)

    expect(runMock).toHaveBeenCalledTimes(1)
    const sent = (runMock.mock.calls[0]![0] as { diff: string }).diff
    expect(sent).toBe(
      TEXT_A +
        'diff --git a/big.png b/big.png\nindex 1111111..2222222 100644\n' +
        '[ai-review] binary content not reviewed (3003 lines of patch data omitted)\n' +
        TEXT_B
    )
    expect(sent).not.toMatch(BASE85_DATA_LINE)
    warnSpy.mockRestore()
  })

  it('reports omissions, per-chunk truncation and execution counts after the run', async () => {
    // Three prepared chunks: a.ts (oversized), the binary + unavailable sections together, b.ts.
    const runMock = vi
      .fn()
      .mockResolvedValue(makeResult())
      .mockResolvedValueOnce(
        makeResult({ truncation: { truncated: true, originalLines: 2501, keptLines: 2000 } })
      )
    const runner = { run: runMock } as unknown as SwarmRunner
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const unavailable = 'diff --git a/u.png b/u.png\nBinary files a/u.png and b/u.png differ\n'
    const diff =
      makeFileDiff('a.ts', 2500) + '\n' + BIN_SECTION + unavailable + makeFileDiff('b.ts', 2500)

    const merged = await runChunked(runner, { diff }, 2000, 15)

    expect(warnLines(warnSpy)[0]).toBe(
      '[ai-review] prepared 3 chunk(s); configured line limit 2000 (--chunk).'
    )
    expect(warnLines(warnSpy).at(-1)).toBe(
      '[ai-review] --chunk summary: executed 3 of 3 prepared chunk(s); prepared input truncated ' +
        'in 1 chunk(s) (501 prepared lines excluded); binary payloads omitted from 1 section(s) ' +
        '(7 lines); binary content unavailable in 1 section(s); malformed binary sections left ' +
        'unchanged: 0.'
    )
    // The envelope says the same as this line: 501 lines not read. `chunking` counts executed chunks.
    const { originalLines, keptLines } = merged.truncation!
    expect(originalLines - keptLines).toBe(501)
    expect(merged.chunking).toEqual({ total: 3, reviewed: 3 })
    warnSpy.mockRestore()
  })

  it('counts executed chunks, not prepared ones, when the loop stops early', async () => {
    const runMock = vi
      .fn()
      .mockResolvedValueOnce(makeResult({ earlyExit: { stoppedAt: 'security' } }))
    const runner = { run: runMock } as unknown as SwarmRunner
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await runChunked(runner, { diff: makeMultiFileDiff(3) }, 2000, 15)

    expect(warnLines(warnSpy).at(-1)).toMatch(/executed 1 of 3 prepared chunk\(s\)/)
    warnSpy.mockRestore()
  })

  it('reports a non-zero malformed count in the summary', async () => {
    const runner = { run: vi.fn().mockResolvedValue(makeResult()) } as unknown as SwarmRunner
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const malformed = 'diff --git a/m.png b/m.png\nGIT binary patch\nliteral 3\nnot base85\n\n'

    await runChunked(runner, { diff: TEXT_A + malformed }, 2000, 15)

    expect(warnLines(warnSpy).at(-1)).toMatch(/malformed binary sections left unchanged: 1\.$/)
    warnSpy.mockRestore()
  })
})

describe('runChunked — omission counts exclude ignored files (real SwarmRunner)', () => {
  it('neither prepares nor counts a binary section in an ignored path', async () => {
    const provider: LLMProvider = {
      chat: vi.fn().mockResolvedValue('[]'),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const runner = new SwarmRunner(
      {
        ...DEFAULT_CONFIG,
        agents: ['security'] as AgentName[],
        maxDiffLines: 2000,
        ignorePaths: ['ignored.png'],
      },
      provider
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ignored = BIN_SECTION.replace(/img\.png/g, 'ignored.png')
    const unavailableIgnored =
      'diff --git a/ignored.png b/ignored.png\n' +
      'Binary files a/ignored.png and b/ignored.png differ\n'

    await runChunked(
      runner,
      { diff: TEXT_A + ignored + BIN_SECTION + unavailableIgnored },
      2000,
      15
    )

    const lines = warnLines(warnSpy)
    expect(lines.at(-1)).toMatch(/binary payloads omitted from 1 section\(s\) \(7 lines\)/)
    expect(lines.at(-1)).toMatch(/binary content unavailable in 0 section\(s\)/)
    const prompts = vi.mocked(provider.chat).mock.calls.map((c) => JSON.stringify(c))
    expect(prompts.some((p) => p.includes('ignored.png'))).toBe(false)
    warnSpy.mockRestore()
  })

  it('applies the project .aiignore the same way, before counting', async () => {
    const projectPath = mkdtempSync(join(tmpdir(), 'acr-aiignore-'))
    try {
      writeFileSync(join(projectPath, '.aiignore'), '# test\nvendor-art/\n')
      const provider: LLMProvider = {
        chat: vi.fn().mockResolvedValue('[]'),
        ping: vi.fn().mockResolvedValue({ ok: true }),
      }
      const runner = new SwarmRunner(
        { ...DEFAULT_CONFIG, agents: ['correctness'] as AgentName[], maxDiffLines: 2000 },
        provider
      )
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const ignored = BIN_SECTION.replace(/img\.png/g, 'vendor-art/logo.png')

      await runChunked(runner, { diff: TEXT_A + ignored + BIN_SECTION, projectPath }, 2000, 15)

      const lines = warnLines(warnSpy)
      warnSpy.mockRestore()
      expect(lines.at(-1)).toMatch(/binary payloads omitted from 1 section\(s\) \(7 lines\)/)
      const prompts = vi.mocked(provider.chat).mock.calls.map((c) => JSON.stringify(c))
      expect(prompts.length).toBeGreaterThan(0)
      expect(prompts.some((p) => p.includes('vendor-art/logo.png'))).toBe(false)
      expect(prompts.some((p) => p.includes('img.png'))).toBe(true)
    } finally {
      rmSync(projectPath, { recursive: true, force: true })
    }
  })
})

// The stub-runner tests above prove preparation and messaging only. This runs the REAL
// preprocessDiff, so the truncation reported is the runner's own, measured on the prepared chunk.
describe('runChunked through a real SwarmRunner — binary removal does not conceal truncation', () => {
  it('still truncates an oversized text section that shares the run with omitted binary', async () => {
    const provider: LLMProvider = {
      chat: vi.fn().mockResolvedValue('[]'),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const maxDiffLines = 20
    const runner = new SwarmRunner(
      { ...DEFAULT_CONFIG, agents: ['security'] as AgentName[], maxDiffLines },
      provider
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // Prepared: the 503-line payload becomes one placeholder, so the binary section is a small
    // chunk of its own; the text section (diff --git + 34 body lines) is a second chunk of 35
    // prepared lines -- its header counted, as the runner counts it -- and 35 - 20 = 15 are cut.
    // (The placeholder inside a truncated count is covered in runner.test.ts, since the split
    // never packs a section into a chunk that is already over the limit.)
    const diff = bigBinarySection('big.png', 500) + makeFileDiff('t.ts', 34)

    const merged = await runChunked(runner, { diff }, maxDiffLines, 15)

    const lines = warnLines(warnSpy)
    expect(lines[0]).toBe('[ai-review] prepared 2 chunk(s); configured line limit 20 (--chunk).')
    expect(lines).toContainEqual(expect.stringContaining('Diff truncated: 15 of 35 lines'))
    expect(lines.at(-1)).toMatch(/executed 2 of 2 prepared chunk\(s\)/)
    expect(lines.at(-1)).toMatch(
      /prepared input truncated in 1 chunk\(s\) \(15 prepared lines excluded\)/
    )
    // The runner's own truncation hint prints inside a --chunk run too; it must not claim
    // that --chunk reviews the whole diff (the split never divides a file section).
    expect(lines.join('\n')).not.toMatch(/whole diff|full (diff )?coverage/i)
    expect(lines.at(-1)).toMatch(/binary payloads omitted from 1 section\(s\) \(503 lines\)/)
    // The omitted payload lines are not in either count: they were never review input.
    const { originalLines, keptLines } = merged.truncation!
    expect(originalLines - keptLines).toBe(15)
    expect(originalLines).toBeLessThan(50)
    const prompts = vi.mocked(provider.chat).mock.calls.map((c) => JSON.stringify(c))
    expect(prompts.some((p) => p.includes('binary content not reviewed'))).toBe(true)
    warnSpy.mockRestore()
  })
})

// ---------------------------------------------------------------------------------------------
// Packets built the way /change-review builds them (.claude/commands/change-review.md:113-118):
// the net patch, then `\ncommit <sha>\n` and that commit's own patch. The separator lands inside
// the last section before the next `diff --git`, after its binary blocks -- the case that left
// logo-original.png's base85 in the model input before R3 was amended (review C1).
// ---------------------------------------------------------------------------------------------
const PAYLOAD_LINE = /^[A-Za-z][0-9A-Za-z!#$%&()*+\-;<=>?@^_`{|}~]{4,}$/
const promptLines = (chat: LLMProvider['chat']) =>
  vi
    .mocked(chat)
    .mock.calls.flatMap(([messages]) => messages.flatMap((m) => String(m.content).split('\n')))

async function runPacketThroughRealRunner(packet: string, maxDiffLines = 2000) {
  const provider: LLMProvider = {
    chat: vi.fn().mockResolvedValue('[]'),
    ping: vi.fn().mockResolvedValue({ ok: true }),
  }
  // correctness, not security: the default agentPolicy hides **/*.md from security, and these
  // packets' text is Markdown, so security's prompts would not carry the text being checked.
  const runner = new SwarmRunner(
    { ...DEFAULT_CONFIG, agents: ['correctness'] as AgentName[], maxDiffLines },
    provider
  )
  const runSpy = vi.spyOn(runner, 'run')
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await runChunked(runner, { diff: packet }, maxDiffLines, 15)
  const sent = runSpy.mock.calls.map(([input]) => input.diff).join('')
  const warnings = warnLines(warnSpy)
  warnSpy.mockRestore()
  const prompt = promptLines(provider.chat)
  // Guard against a vacuous pass: "no payload line in the prompts" means nothing if no prompt
  // was ever sent.
  expect(vi.mocked(provider.chat).mock.calls.length).toBeGreaterThan(0)
  return { sent, warnings, prompt }
}

describe('runChunked — /change-review packets (real SwarmRunner, stub model)', () => {
  it('keeps every recognised payload out of model input and the separator and text in it', async () => {
    const sha = '88a65cbde603224d41eadb4fc0fd158b03486e81'
    const net = TEXT_A + BIN_SECTION
    const packet = net + `\ncommit ${sha}\n` + net

    const { sent, warnings, prompt } = await runPacketThroughRealRunner(packet)

    expect(sent).toBe(TEXT_A + BIN_PREPARED + `\ncommit ${sha}\n` + TEXT_A + BIN_PREPARED)
    expect(prompt).not.toContain('UcmeAS@N?(olHy|E<X~q5021i|$N&HU')
    expect(prompt).not.toContain('ScmeAS@N?(olHy`uWC8#WNdc_@')
    expect(prompt).toContain(`commit ${sha}`)
    expect(prompt).toContain('+b')
    expect(warnings.at(-1)).toMatch(/binary payloads omitted from 2 section\(s\) \(14 lines\)/)
    expect(warnings.at(-1)).toMatch(/malformed binary sections left unchanged: 0\.$/)
  })

  it('reports, and keeps visible, a damaged reverse block that follows a recognised one', async () => {
    const damaged = 'literal 11\nScmeAS@N?(olHy`uWC8#WNdc_\n\n' // one character short
    const forwardOnly = BIN_SECTION.replace('literal 11\nScmeAS@N?(olHy`uWC8#WNdc_@\n\n', '')
    const packet = TEXT_A + forwardOnly + damaged + TEXT_B

    const { warnings, prompt } = await runPacketThroughRealRunner(packet)

    expect(prompt).not.toContain('UcmeAS@N?(olHy|E<X~q5021i|$N&HU') // forward block omitted
    expect(prompt).toContain('ScmeAS@N?(olHy`uWC8#WNdc_') // damaged data kept, not hidden
    expect(warnings.filter((l) => l.includes('WARNING'))).toEqual([
      expect.stringMatching(
        /^\[ai-review\] WARNING: 1 section\(s\) contain "GIT binary patch" data/
      ),
    ])
    expect(warnings.at(-1)).toMatch(/binary payloads omitted from 1 section\(s\) \(4 lines\)/)
    expect(warnings.at(-1)).toMatch(/malformed binary sections left unchanged: 1\.$/)
  })

  // The complete stderr of a chunked run, pinned line for line: each binary count appears once
  // however the split distributes the sections -- the WARNING before the run, the omitted,
  // unavailable and malformed counts in the summary after it. The per-chunk pass would re-warn a
  // section whose forward block never parsed and could not see a damaged block after an
  // already-replaced span.
  it('prints each binary count once across chunks (complete stderr)', async () => {
    const damagedReverse = BIN_SECTION.replace('literal 11', 'Literal 11')
    const forwardMalformed =
      'diff --git a/m.png b/m.png\nGIT binary patch\nliteral 3\nnot base85\n\n'
    const unavailable = 'diff --git a/u.png b/u.png\nBinary files a/u.png and b/u.png differ\n'
    const packet = [TEXT_A, damagedReverse, TEXT_B, forwardMalformed, TEXT_A, unavailable].join('')

    // console.warn is captured by the helper; the runner's other stderr routes must stay silent
    // for the captured lines to be the whole of stderr.
    const errorSpy = vi.spyOn(console, 'error')
    const writeSpy = vi.spyOn(process.stderr, 'write')
    const { warnings } = await runPacketThroughRealRunner(packet, 8)
    const otherStderr = [...errorSpy.mock.calls, ...writeSpy.mock.calls]
    errorSpy.mockRestore()
    writeSpy.mockRestore()

    expect(otherStderr).toEqual([])
    expect(warnings).toEqual([
      '[ai-review] prepared 6 chunk(s); configured line limit 8 (--chunk).',
      '[ai-review] WARNING: 2 section(s) contain "GIT binary patch" data that did not match ' +
        "git's binary patch structure; that data was left unchanged and sent to review as-is.",
      '[ai-review] chunk 1/6 (8 lines)',
      '[ai-review] chunk 2/6 (7 lines)',
      '[ai-review] chunk 3/6 (8 lines)',
      '[ai-review] chunk 4/6 (6 lines)',
      '[ai-review] chunk 5/6 (8 lines)',
      '[ai-review] chunk 6/6 (3 lines)',
      '[ai-review] --chunk summary: executed 6 of 6 prepared chunk(s); prepared input truncated ' +
        'in 0 chunk(s) (0 prepared lines excluded); binary payloads omitted from 1 section(s) ' +
        '(4 lines); binary content unavailable in 1 section(s); malformed binary sections left ' +
        'unchanged: 2.',
    ])
  })

  // The exact packet from the 2026-12-05 branding review (sha256 4df69ae5...), rebuilt from
  // history: #122's product patch, the /change-review separator, the same patch again. It needs
  // commits 8efda79 and 5c50601, so it is skipped -- saying so -- when they are absent, as in a
  // shallow clone such as CI's default checkout; the synthetic case above covers the same shape
  // there. A git execution error fails the test instead of skipping it.
  //
  // What the rebuild controls, and no more: global and system config are ignored, config injected
  // through GIT_CONFIG_PARAMETERS / GIT_CONFIG_COUNT is dropped, and the command line pins the diff
  // options below, an empty order file (a diff.orderFile reorders the sections) and zlib level 1.
  // core.loosecompression sets the level of this deflate and, once set, takes precedence over
  // core.compression, so the core.compression pin is redundant beside it; both are pinned so
  // neither can come from repository config. Level 1 is the level that reproduces EXACT_SHA256.
  // The pins are not exercised by this suite (no repository config sets them);
  // they matter only on a machine that does. GIT_DIR-family variables and repository-local config
  // are inherited, and git's own version is not pinned, so anything not covered here could still
  // change the bytes -- the hash check then fails, it does not skip.
  const EXACT_SHA256 = '4df69ae5c3111d0d69b50dfce37ae8452dc0187cc93aebb6b43d5a5e524c5ec2'
  // `rev-parse --verify --quiet` exits 1, silently, only for a revision that does not resolve;
  // any other failure (git missing, not a repository) is kept and rethrown inside the test.
  const history = (() => {
    try {
      for (const rev of ['8efda79^{commit}', '5c50601^{commit}']) {
        execFileSync('git', ['rev-parse', '--verify', '--quiet', rev], { stdio: 'ignore' })
      }
      return 'present'
    } catch (e) {
      return (e as { status?: unknown }).status === 1 ? 'absent' : e
    }
  })()
  // Empty files, not os.devNull: Git for Windows cannot open \\.\nul as a config file.
  const rebuildExactPacket = () => {
    const dir = mkdtempSync(join(tmpdir(), 'acr-gitcfg-'))
    try {
      const emptyConfig = join(dir, 'gitconfig')
      const emptyOrder = join(dir, 'orderfile')
      writeFileSync(emptyConfig, '')
      writeFileSync(emptyOrder, '')
      const env = { ...process.env, GIT_CONFIG_GLOBAL: emptyConfig, GIT_CONFIG_NOSYSTEM: '1' }
      delete env.GIT_CONFIG_PARAMETERS
      delete env.GIT_CONFIG_COUNT
      const git = (args: string[]) =>
        execFileSync('git', args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 })
      const patch = git([
        '-c',
        'diff.relative=false',
        '-c',
        'core.quotePath=true',
        '-c',
        'diff.suppressBlankEmpty=false',
        '-c',
        'core.compression=1',
        '-c',
        'core.loosecompression=1',
        'diff',
        `-O${emptyOrder}`,
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        '--no-renames',
        '--diff-algorithm=myers',
        '--indent-heuristic',
        '--unified=3',
        '--inter-hunk-context=0',
        '--src-prefix=a/',
        '--dst-prefix=b/',
        '--binary',
        '--full-index',
        '8efda79',
        '5c50601',
        '--',
        'README.md',
        'assets',
      ])
      return patch + '\ncommit 88a65cbde603224d41eadb4fc0fd158b03486e81\n' + patch
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  if (history === 'absent') {
    console.warn('[test] exact branding packet skipped: commits 8efda79/5c50601 not in this clone')
  }

  it.skipIf(history === 'absent')(
    'exact branding packet: no recognised base85 line reaches the model',
    async () => {
      if (history !== 'present') throw history
      const packet = rebuildExactPacket()
      expect(createHash('sha256').update(packet, 'utf8').digest('hex')).toBe(EXACT_SHA256)
      const payload = new Set(packet.split('\n').filter((l) => PAYLOAD_LINE.test(l)))
      expect(payload.size).toBeGreaterThan(30000) // the three PNGs' base85, deduplicated

      const { sent, warnings, prompt } = await runPacketThroughRealRunner(packet)

      expect(prompt.filter((l) => payload.has(l))).toEqual([])
      // Separator and every non-binary section arrive intact.
      expect(sent).toContain('\ncommit 88a65cbde603224d41eadb4fc0fd158b03486e81\n')
      for (const section of packet.split(/(?=^diff --git )/m)) {
        if (!section.includes('\nGIT binary patch\n')) expect(sent).toContain(section)
      }
      expect(prompt).toContain('commit 88a65cbde603224d41eadb4fc0fd158b03486e81')
      expect(warnings.at(-1)).toMatch(/binary payloads omitted from 6 section\(s\)/)
      expect(warnings.at(-1)).toMatch(/prepared input truncated in 0 chunk\(s\)/)
      expect(warnings.at(-1)).toMatch(/malformed binary sections left unchanged: 0\.$/)
    },
    60_000
  )
})

describe('runChunked — sections and paths come from headers (real SwarmRunner, stub model)', () => {
  // The stub reports the finding only if it is sent the code, as a model would.
  const run = async (diff: string, response: string, maxDiffLines: number) => {
    const provider: LLMProvider = {
      chat: vi.fn(async (messages) =>
        JSON.stringify(messages).includes('code()') ? response : '[]'
      ),
      ping: vi.fn().mockResolvedValue({ ok: true }),
    }
    const runner = new SwarmRunner(
      { ...DEFAULT_CONFIG, agents: ['security', 'correctness'] as AgentName[], maxDiffLines },
      provider
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const merged = await runChunked(runner, { diff }, maxDiffLines, 15)
    const lines = warnLines(warnSpy)
    warnSpy.mockRestore()
    errorSpy.mockRestore()
    const prompts = vi.mocked(provider.chat).mock.calls.map(([m]) => m.map((x) => x.content).join())
    return { merged, lines, prompts }
  }
  const finding = (files: string[]) =>
    JSON.stringify(
      files.map((file) => ({
        severity: 'medium',
        basis: 'VERIFIED',
        confidence: 80,
        file,
        line: 3,
        title: 'Real',
        detail: 'detail',
        suggestion: 'suggestion',
      }))
    )

  it('keeps a finding on a file whose content looks like another section', async () => {
    const diff =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,4 @@\n x\n' +
      '+//\u2028diff --git a/src/b.ts b/src/b.ts\n+++ b/src/b.ts\n+code()\n'
    // 9 lines: the whole section fits, but read as two sections it would become two chunks.
    const { merged, lines } = await run(diff, finding(['src/a.ts']), 9)
    expect(merged.findings.map((f) => f.file)).toEqual(['src/a.ts'])
    expect(merged.hallucinationFilter).toBeUndefined()
    expect(lines[0]).toMatch(/prepared 1 chunk\(s\)/)
  })

  it('reads a quoted name the same way in the whole diff and in each chunk', async () => {
    const quoted =
      'diff --git "a/src/\\303\\251.ts" "b/src/\\303\\251.ts"\n--- "a/src/\\303\\251.ts"\n' +
      '+++ "b/src/\\303\\251.ts"\n@@ -1 +1 @@\n-x\n+code()\n'
    const md = 'diff --git a/n.md b/n.md\n--- a/n.md\n+++ b/n.md\n@@ -1 +1 @@\n-x\n+y\n'
    const response = finding(['src/é.ts', 'src/elsewhere.ts'])
    const { merged, prompts } = await run(quoted + md, response, 7)
    expect(merged.chunking).toEqual({ total: 2, reviewed: 2 })
    expect(merged.findings.map((f) => f.file)).toEqual(['src/é.ts'])
    expect(new Set(merged.hallucinationFilter?.dropped.map((d) => d.file))).toEqual(
      new Set(['src/elsewhere.ts'])
    )
    expect(merged.filteredFiles).toEqual({ security: ['n.md'] })
    const withCode = prompts.filter((prompt) => prompt.includes('code()'))
    expect(withCode).toHaveLength(2)
    for (const prompt of withCode) expect(prompt).toContain('diff --git a/src/é.ts b/src/é.ts')
  })

  it.each([
    [
      'a conflict',
      'diff --cc src/b.ts\nindex 1,2..0\n--- a/src/b.ts\n+++ b/src/b.ts\n@@@ -1 -1 +1 @@@\n++code()\n',
    ],
    ['a patch without a `diff` line', '--- a/src/b.ts\n+++ b/src/b.ts\n@@ -1 +1 @@\n-x\n+code()\n'],
    ['a submodule', 'Submodule src/b.ts 5dde120...a37a161 (code())\n'],
  ])('sends the code to every agent and keeps a finding on it: %s', async (_name, change) => {
    const md = 'diff --git a/n.md b/n.md\n--- a/n.md\n+++ b/n.md\n@@ -1 +1 @@\n-x\n+y\n'
    // 13 lines keep every section whole; two of them do not fit in one chunk.
    for (const max of [13, 100]) {
      const { merged, prompts } = await run(md + change, finding(['src/b.ts']), max)
      expect(prompts.filter((prompt) => prompt.includes('code()'))).toHaveLength(2)
      expect(new Set(merged.findings.map((f) => f.file))).toEqual(new Set(['src/b.ts']))
    }
  })

  it('records a skip once if every chunk has only excluded files, deleted ones too', async () => {
    const deleted = (f: string) =>
      `diff --git a/${f} b/${f}\ndeleted file mode 100644\n--- a/${f}\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n`
    const { merged } = await run(deleted('a.md') + deleted('b.md'), '[]', 7)
    expect(merged.policy?.agentsSkipped).toEqual(['security'])
    expect(merged.filteredFiles).toBeUndefined()
  })

  it('excludes a file with a space in its name in every chunk', async () => {
    const md = (f: string) =>
      `diff --git a/${f} b/${f}\n--- a/${f}\t\n+++ b/${f}\t\n@@ -1 +1 @@\n-x\n+y\n`
    const { merged } = await run(md('a a.md') + md('b b.md'), '[]', 7)
    expect(merged.chunking).toEqual({ total: 2, reviewed: 2 })
    expect(merged.policy?.agentsSkipped).toEqual(['security'])
  })

  it('records a deleted excluded file of a chunk that an agent skipped', async () => {
    const deletedMd =
      'diff --git a/old.md b/old.md\ndeleted file mode 100644\n--- a/old.md\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n'
    const code =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-x\n+y\n'
    const { merged } = await run(deletedMd + code, '[]', 7)
    expect(merged.chunking).toEqual({ total: 2, reviewed: 2 })
    expect(merged.filteredFiles).toEqual({ security: ['old.md'] })
  })
})
