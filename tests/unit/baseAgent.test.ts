import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'fs'
import { BaseAgent } from '../../src/core/agents/base.js'
import { OrchestratorAgent } from '../../src/core/agents/orchestrator.js'
import { parseGitleaksOutput } from '../../src/core/gitleaksParser.js'
import { parseNpmAuditOutput } from '../../src/core/npmAuditParser.js'
import { validateAndNormalizeFindings, ParseFailureError } from '../../src/core/parsing.js'
import type { LLMProvider } from '../../src/core/llm/provider.js'
import type { DroppedHallucinatedFinding, Finding } from '../../src/core/schema.js'
import { DEFAULT_CONFIG } from '../../src/core/config.js'

// Concrete subclass for testing
class TestAgent extends BaseAgent {
  get name() {
    return 'security' as const
  }
  get systemPrompt() {
    return 'You are a test agent.'
  }
}

const makeProvider = (response: string): LLMProvider => ({
  chat: vi.fn().mockResolvedValue(response),
  ping: vi.fn().mockResolvedValue({ ok: true }),
})

describe('BaseAgent', () => {
  it('requests structured JSON output from the provider', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        file: 'src/foo.ts',
        line: 10,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
      },
    ])
    const provider = makeProvider(raw)
    await new TestAgent(provider, DEFAULT_CONFIG).run({ diff: 'diff content' })
    expect(provider.chat).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ format: expect.objectContaining({ type: 'array' }) })
    )
  })

  it('sends an array-typed JSON Schema instead of the bare "json" string', async () => {
    const provider = makeProvider('[]')
    await new TestAgent(provider, DEFAULT_CONFIG).run({ diff: 'x' })
    expect(provider.chat).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        format: expect.objectContaining({ type: 'array' }),
      })
    )
  })

  it('recovers complete findings from a truncated response instead of discarding all of them', async () => {
    // Response cut off mid-generation on the second finding -- first one is complete.
    const raw =
      '[{"severity":"high","basis":"VERIFIED","file":"a.ts","line":1,"title":"First","detail":"D1","suggestion":"S1"},{"severity":"medium","basis":"VERIFIED","file":"b.ts","line":2,"title":"Sec'
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings).toHaveLength(1)
    expect(findings[0].title).toBe('First')
  })

  it('still throws ParseFailureError when nothing recoverable passes schema validation', async () => {
    // A trivially parseable but empty/garbage object must not be silently treated as
    // "0 findings, clean run" -- it's a real parse failure.
    const agent = new TestAgent(makeProvider('{}'), DEFAULT_CONFIG)
    await expect(agent.run({ diff: 'diff' })).rejects.toThrow(ParseFailureError)
  })

  it('throws ParseFailureError when a non-empty .findings array has every item fail schema validation', async () => {
    // Stage 1 (bare array) already guards against "parsed but nothing valid" by falling
    // through instead of returning an empty array silently. Stage 2 (object with .findings)
    // did not have the same guard -- a non-empty but entirely garbage .findings array
    // resolved to "[], no throw" instead of surfacing the parse failure.
    const raw = JSON.stringify({
      findings: [{ bogus: 'garbage', missing: 'required fields' }],
    })
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    await expect(agent.run({ diff: 'diff' })).rejects.toThrow(ParseFailureError)
  })

  it('wraps a single bare finding-shaped object without claiming truncation', async () => {
    // The LLM returned one finding as a bare `{...}` instead of the required `[...]` array.
    // Nothing was truncated -- Stage 4's "appears truncated" message would be misleading here.
    const raw = JSON.stringify({
      severity: 'high',
      basis: 'VERIFIED',
      file: 'a.ts',
      line: 1,
      title: 'T',
      detail: 'D',
      suggestion: 'S',
    })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings).toHaveLength(1)
    expect(findings[0].title).toBe('T')
    const loggedTruncated = consoleSpy.mock.calls.some((args) =>
      String(args[0]).includes('appears truncated')
    )
    const loggedAutoWrapped = consoleSpy.mock.calls.some((args) =>
      String(args[0]).includes('auto-wrapped')
    )
    expect(loggedTruncated).toBe(false)
    expect(loggedAutoWrapped).toBe(true)
    consoleSpy.mockRestore()
  })

  it('parses bare JSON array', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        file: 'src/foo.ts',
        line: 10,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff content' })
    expect(findings).toHaveLength(1)
    expect(findings[0].agent).toBe('security')
    expect(findings[0].id).toBe('security-0')
    expect(findings[0].title).toBe('T')
  })

  it('parses JSON wrapped in markdown code fence', async () => {
    const raw =
      '```json\n[{"severity":"high","basis":"VERIFIED","file":"f.ts","line":1,"title":"T","detail":"D","suggestion":"S"}]\n```'
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings).toHaveLength(1)
  })

  it('parses object with findings array', async () => {
    const raw = JSON.stringify({
      findings: [
        {
          severity: 'medium',
          basis: 'INFERRED',
          file: 'x.ts',
          line: 5,
          title: 'T',
          detail: 'D',
          suggestion: 'S',
        },
      ],
    })
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings).toHaveLength(1)
  })

  it('throws ParseFailureError on parse failure', async () => {
    const agent = new TestAgent(makeProvider('not json at all'), DEFAULT_CONFIG)
    await expect(agent.run({ diff: 'diff' })).rejects.toThrow(ParseFailureError)
  })

  it('filters out findings missing required fields', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        file: 'f.ts',
        line: 1,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
      },
      { severity: 'high' }, // missing required fields
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings).toHaveLength(1)
  })

  it('fills domain from agentDefaultDomain when LLM omits it', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 1,
        title: 'Test',
        detail: 'Detail',
        suggestion: 'Fix it',
        // domain intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].domain).toBe('Security')
    expect(findings[0].domain).not.toBeUndefined()
  })

  it('fills evidence from detail when LLM omits evidence', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 1,
        title: 'Test',
        detail: 'The detail text',
        suggestion: 'Fix it',
        // evidence intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].evidence).toBe('The detail text')
  })

  it('fills impact as empty string when LLM omits it', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 1,
        title: 'Test',
        detail: 'Detail',
        suggestion: 'Fix it',
        // impact intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].impact).toBe('')
    expect(findings[0].impact).not.toBeUndefined()
  })

  it('fills blocking=true for critical severity when LLM omits blocking', async () => {
    const raw = JSON.stringify([
      {
        severity: 'critical',
        basis: 'VERIFIED',
        confidence: 90,
        file: 'src/a.ts',
        line: 1,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
        // blocking intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].blocking).toBe(true)
  })

  it("fills blocking=true for high severity when LLM omits blocking (matches every agent prompt's stated policy)", async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 90,
        file: 'src/a.ts',
        line: 1,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
        // blocking intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].blocking).toBe(true)
  })

  it('fills blocking=false for medium severity when LLM omits blocking', async () => {
    const raw = JSON.stringify([
      {
        severity: 'medium',
        basis: 'VERIFIED',
        confidence: 90,
        file: 'src/a.ts',
        line: 1,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
        // blocking intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].blocking).toBe(false)
  })

  it('fills source as llm when LLM omits source', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 1,
        title: 'T',
        detail: 'D',
        suggestion: 'S',
        // source intentionally omitted
      },
    ])
    const agent = new TestAgent(makeProvider(raw), DEFAULT_CONFIG)
    const findings = await agent.run({ diff: 'diff' })
    expect(findings[0].source).toBe('llm')
    expect(findings[0].source).not.toBeUndefined()
  })

  it('clamps lineEnd to line when lineEnd < line', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 42,
        lineEnd: 5,
        title: 'Test',
        detail: 'Detail',
        suggestion: 'Fix it',
      },
    ])
    const findings = await new TestAgent(makeProvider(raw), DEFAULT_CONFIG).run({ diff: 'diff' })
    expect(findings[0].lineEnd).toBeGreaterThanOrEqual(findings[0].line)
    expect(findings[0].lineEnd).toBe(42)
  })

  it('preserves valid lineEnd when lineEnd >= line', async () => {
    const raw = JSON.stringify([
      {
        severity: 'high',
        basis: 'VERIFIED',
        confidence: 80,
        file: 'src/a.ts',
        line: 10,
        lineEnd: 20,
        title: 'Test',
        detail: 'Detail',
        suggestion: 'Fix it',
      },
    ])
    const findings = await new TestAgent(makeProvider(raw), DEFAULT_CONFIG).run({ diff: 'diff' })
    expect(findings[0].lineEnd).toBe(20)
  })
})

describe('validateAndNormalizeFindings', () => {
  const AGENT = 'security' as const

  it('keeps a finding that has evidence (canonical) but no basis (legacy), defaulting basis to INFERRED', () => {
    const item = {
      severity: 'high',
      evidence: 'src/foo.ts:42 — unescaped input',
      file: 'src/foo.ts',
      line: 42,
      title: 'XSS risk',
      detail: 'User input not escaped',
      recommendation: 'Escape before render',
    }
    const result = validateAndNormalizeFindings([item], AGENT)
    expect(result).toHaveLength(1)
    expect(result[0].evidence).toBe('src/foo.ts:42 — unescaped input')
    expect(result[0].basis).toBe('INFERRED')
  })

  it('keeps a finding that has basis (legacy) but no evidence (canonical)', () => {
    const item = {
      severity: 'medium',
      basis: 'VERIFIED',
      file: 'src/bar.ts',
      line: 10,
      title: 'Missing null check',
      detail: 'Potential NPE',
      suggestion: 'Add null guard',
    }
    const result = validateAndNormalizeFindings([item], AGENT)
    expect(result).toHaveLength(1)
  })

  it('drops findings missing required fields and logs the count', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const badItem = { severity: 'high' } // missing file, line, title, detail, basis/evidence
    const result = validateAndNormalizeFindings([badItem], AGENT)
    expect(result).toHaveLength(0)
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('dropped 1/1'))
    consoleSpy.mockRestore()
  })

  it('drops a finding with an unrecognized severity value instead of letting it corrupt downstream SEVERITY_RANK lookups', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const item = {
      severity: 'sev3', // not a real Severity
      basis: 'VERIFIED',
      file: 'src/a.ts',
      line: 1,
      title: 'T',
      detail: 'D',
      recommendation: 'R',
    }
    const result = validateAndNormalizeFindings([item], AGENT)
    expect(result).toHaveLength(0)
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('dropped 1/1'))
    consoleSpy.mockRestore()
  })

  it('drops a finding with an unrecognized basis value instead of letting it corrupt downstream basisOrder lookups', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const item = {
      severity: 'high',
      basis: 'MAYBE', // not a real Basis
      file: 'src/a.ts',
      line: 1,
      title: 'T',
      detail: 'D',
      recommendation: 'R',
    }
    const result = validateAndNormalizeFindings([item], AGENT)
    expect(result).toHaveLength(0)
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('dropped 1/1'))
    consoleSpy.mockRestore()
  })

  it('keeps a finding with a valid non-default basis value (SPECULATIVE)', () => {
    const item = {
      severity: 'medium',
      basis: 'SPECULATIVE',
      file: 'src/a.ts',
      line: 1,
      title: 'T',
      detail: 'D',
      recommendation: 'R',
    }
    const result = validateAndNormalizeFindings([item], AGENT)
    expect(result).toHaveLength(1)
    expect(result[0].basis).toBe('SPECULATIVE')
  })
})

// `source` decides whether a finding is trusted as deterministic tool output (DETERMINISTIC_SOURCES
// in orchestrator.ts), so nothing the model writes may influence it. These run the model's raw
// response through the real agent and orchestrator, because the orchestrator's own tests build
// findings directly and cannot show where a label came from.
describe('LLM finding provenance', () => {
  const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -9,1 +9,2 @@
 const y = 2
+const x = 1`

  const runWithLabel = (source?: string, overrides: Record<string, unknown> = {}) => {
    const response = JSON.stringify([
      {
        severity: 'high',
        basis: 'INFERRED',
        confidence: 80,
        file: 'src/a.ts',
        line: 10,
        title: 'Wrong constant',
        detail: 'The constant is wrong',
        evidence: 'const x = 1',
        recommendation: 'Use 2',
        ...(source === undefined ? {} : { source }),
        ...overrides,
      },
    ])
    return new TestAgent(makeProvider(response), DEFAULT_CONFIG).run({ diff: DIFF })
  }

  // A second agent must be present or the orchestrator skips its corroboration check entirely.
  const unrelatedFinding: Finding = {
    id: 'design-0',
    agent: 'design',
    domain: 'Architecture Drift',
    severity: 'medium',
    basis: 'INFERRED',
    file: 'src/b.ts',
    line: 200,
    title: 'Unrelated',
    detail: 'Unrelated',
    evidence: '',
    impact: '',
    recommendation: '',
    suggestion: '',
    blocking: false,
    source: 'llm',
  }

  it.each([undefined, 'llm'])('keeps source llm when the model supplies %s', async (label) => {
    const [finding] = await runWithLabel(label)
    expect(finding.source).toBe('llm')
  })

  it.each(['gitleaks', 'npm-audit', 'lizard', 'heuristic', 'made-up'])(
    'overrides a model-supplied source of %s with llm',
    async (label) => {
      const [finding] = await runWithLabel(label)
      expect(finding.source).toBe('llm')
    }
  )

  it.each(['gitleaks', 'npm-audit'])(
    'downgrades an uncorroborated High even when the model claims it came from %s',
    async (label) => {
      const findings = await runWithLabel(label)
      const published = new OrchestratorAgent(DEFAULT_CONFIG).synthesize([
        ...findings,
        unrelatedFinding,
      ])
      expect(published.find((f) => f.agent === 'security')?.severity).toBe('medium')
    }
  )

  it.each(['gitleaks', 'npm-audit'])(
    'drops an unsupported injection claim even when the model claims it came from %s',
    async (label) => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const findings = await runWithLabel(label, {
        title: 'SQL injection in query',
        detail: 'User input allows SQL injection',
      })
      const dropped: DroppedHallucinatedFinding[] = []
      const published = new OrchestratorAgent(DEFAULT_CONFIG).synthesize(
        findings,
        ['src/a.ts'],
        dropped,
        DIFF
      )
      consoleSpy.mockRestore()
      expect(published).toEqual([])
      expect(dropped.map((d) => d.reason)).toEqual(['unsupported-injection-claim'])
    }
  )

  it.each([
    [
      'gitleaks',
      () =>
        parseGitleaksOutput(
          readFileSync('tests/fixtures/gitleaks-leak-found.json', 'utf-8'),
          'secrets'
        ),
    ],
    [
      'npm-audit',
      () =>
        parseNpmAuditOutput(
          readFileSync('tests/fixtures/npm-audit-sample.json', 'utf-8'),
          'dependencies'
        ),
    ],
  ])('preserves the source and severity of genuine %s findings', (label, parse) => {
    const serious = parse().filter((f) => f.severity === 'high' || f.severity === 'critical')
    expect(serious.length).toBeGreaterThan(0)
    const published = new OrchestratorAgent(DEFAULT_CONFIG).synthesize([
      ...serious,
      unrelatedFinding,
    ])
    for (const f of serious) {
      expect(published).toContainEqual(
        expect.objectContaining({ title: f.title, source: label, severity: f.severity })
      )
    }
  })
})
