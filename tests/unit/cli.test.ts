// tests/unit/cli.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ReviewResult } from '../../src/core/schema.js'

// Mock child_process so tests never shell out to git. The question for git's version is answered here, so
// that mockSpawnSync sees only the other calls.
const { git, mockSpawnSync, files, project, DEFAULT_POLICY } = vi.hoisted(() => ({
  git: { version: '' },
  mockSpawnSync: vi.fn(),
  // Contents by the end of the path; `project` is what ai-review.config.json sets.
  files: {} as Record<string, string>,
  project: {} as object,
  DEFAULT_POLICY: { security: { exclude: ['**/*.md'] } },
}))
vi.mock('child_process', () => ({
  spawnSync: (program: string, args: string[], options: object) =>
    args[0] === '--version'
      ? { status: 0, stdout: git.version }
      : mockSpawnSync(program, args, options),
}))

// A fixed answer, so that the tests below also show that the tool is started by the path it was found
// at. toolPath.test.ts covers the search.
vi.mock('../../src/utils/toolPath.js', () => ({
  findTool: vi.fn((name: string, project: string) => `/trusted for ${project}/${name}`),
  toolEnv: vi.fn((project: string) => ({ PATH: `without ${project}` })),
}))

// Mock fs so tests can control diff file existence
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>()
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(true),
    readFileSync: vi.fn().mockImplementation((path: string) => {
      if (String(path).endsWith('package.json'))
        return JSON.stringify({ name: 'ai-review-agent', version: '0.0.0-test' })
      // Three file sections of 5 lines each, for the --chunk exit code tests.
      if (String(path).endsWith('three-sections.diff'))
        return ['a', 'b', 'c'].map((f) => `diff --git a/${f} b/${f}\n+1\n+2\n+3\n+4\n`).join('')
      const known = Object.keys(files).find((end) => String(path).endsWith(end))
      if (known) return files[known]
      if (String(path).endsWith('.aiignore')) return ''
      return '+ added line\n- removed line'
    }),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
  }
})

// Mock update-notifier so tests never hit the network or print notifier output
vi.mock('update-notifier', () => ({
  default: vi.fn().mockReturnValue({
    notify: vi.fn(),
  }),
}))

// Minimal ReviewResult factory
const makeResult = (overrides: Partial<ReviewResult> = {}): ReviewResult => ({
  findings: [],
  testFiles: [],
  summary: { totalFindings: 0, bySeverity: {}, byAgent: {}, durationMs: 10 },
  schemaVersion: 'ai-review-agent/v1',
  toolVersion: '0.0.0-test',
  profile: null,
  earlyExit: undefined,
  ...overrides,
})

// Mock SwarmRunner
vi.mock('../../src/core/runner.js', () => ({
  SwarmRunner: vi.fn().mockImplementation(function () {
    return {
      run: vi.fn().mockResolvedValue(makeResult()),
    }
  }),
  // Used by the real chunkRunner in the --chunk exit code tests. No file is ignored there.
  applyIgnoreFilter: (diff: string) => diff,
}))

// Mock chunkRunner — same pattern as SwarmRunner above (mocked module, not a spy on a real
// export), since runChunked is a standalone function, not a class method. WHY no
// .mockResolvedValue(makeResult()) here (unlike SwarmRunner's mock above, which wraps its
// makeResult() call inside an extra mockImplementation lambda): calling makeResult() directly
// inside this factory would run eagerly when the mock is registered, before the top-level
// `const makeResult` below has initialized (vi.mock factories are hoisted above it) --
// ReferenceError. Tests that need a resolved value set it explicitly via mockRunChunked below.
vi.mock('../../src/core/chunkRunner.js', () => ({
  runChunked: vi.fn(),
}))

// Mock OllamaProvider — valid URL check is bypassed by mock
vi.mock('../../src/core/llm/ollamaProvider.js', () => ({
  OllamaProvider: vi.fn().mockImplementation(function () {
    return {}
  }),
}))

// Mock loadConfig — returns a fresh object each call. cli/index.ts mutates the returned
// config in place (e.g. --timeout sets agentTimeoutMs/timeoutScalingEnabled directly on it),
// so a shared object reference here would leak mutations from one test into the next.
vi.mock('../../src/core/config.js', () => ({
  DEFAULT_CONFIG: { agentPolicy: DEFAULT_POLICY },
  loadConfig: vi.fn().mockImplementation(function () {
    return {
      model: 'devstral:latest',
      provider: 'ollama',
      ollamaUrl: 'http://localhost:11434',
      maxFindings: 15,
      agents: ['security', 'correctness'],
      contextLines: 10,
      testOutputDir: './ai-review-tests',
      maxDiffLines: 2000,
      agentTimeoutMs: 60000,
      timeoutScalingEnabled: true,
      ignorePaths: [],
      sanitize: true,
      failOn: 'high',
      failFast: false,
      parallel: false,
      retryAttempts: 2,
      retryDelayMs: 2000,
      contextBudgetChars: 4000,
      contextMode: 'static',
      agentPolicy: {},
      verifyEvidence: false,
      verifierModel: 'qwen3:latest',
      verifyEvidenceSeverity: 'high',
      ...project,
    }
  }),
}))

import { resolve } from 'path'
import { SwarmRunner } from '../../src/core/runner.js'
import { runChunked } from '../../src/core/chunkRunner.js'

const MockSwarmRunner = vi.mocked(SwarmRunner)
const mockRunChunked = vi.mocked(runChunked)

beforeEach(() => {
  vi.clearAllMocks()
  git.version = 'git version 2.38.0'
  // Default: git returns a non-empty diff
  mockSpawnSync.mockReturnValue({
    stdout: '+ added line\n- removed line',
    stderr: '',
    status: 0,
    pid: 1,
    output: [],
    signal: null,
    error: undefined,
  })
})

afterEach(() => {
  vi.resetModules()
})

async function runCli(
  args: string[]
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const stdoutChunks: string[] = []
  const stderrChunks: string[] = []
  const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdoutChunks.push(String(chunk))
    return true
  })
  const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderrChunks.push(String(chunk))
    return true
  })
  // console.error routes through a different path than process.stderr.write in Node.js
  const consoleSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
    stderrChunks.push(args.map(String).join(' ') + '\n')
  })

  // WHY process.exitCode instead of a process.exit() spy: the CLI sets process.exitCode and
  // returns rather than calling process.exit(), so the event loop can drain naturally instead
  // of being torn down mid-flight (process.exit() forcing immediate termination while async
  // handles -- e.g. fetch/AbortController cleanup -- are still settling was reproduced as the
  // cause of a Windows-only libuv crash, "Assertion failed: !(handle->flags &
  // UV_HANDLE_CLOSING)"). Reset before and after each run since process.exitCode is a real
  // mutable global that would otherwise leak between tests and into vitest's own exit code.
  process.exitCode = undefined
  try {
    const { program } = await import('../../src/cli/index.js')
    await program.parseAsync(['node', 'cli', ...args])
  } finally {
    stdoutSpy.mockRestore()
    stderrSpy.mockRestore()
    consoleSpy.mockRestore()
  }

  const exitCode = Number(process.exitCode ?? 0)
  process.exitCode = undefined
  return { exitCode, stdout: stdoutChunks.join(''), stderr: stderrChunks.join('') }
}

describe('CLI — agent-count announcement', () => {
  it('announces the post-policy agent count, not the configured one', async () => {
    // Reported externally: `--profile fast` announced "3 agents" then printed [1/2] and [2/2],
    // because the diff was all markdown and `security` defaults to exclude '**/*.md'. The count
    // was read from config.agents.length before evaluatePolicy ran inside SwarmRunner.run.
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockImplementation(async (_input, onProgress) => {
          onProgress?.({ phase: 'start', name: 'correctness', index: 1, total: 2 })
          onProgress?.({ phase: 'end', name: 'correctness', index: 1, total: 2, findings: [] })
          return makeResult({ findings: [] })
        }),
      }
    })
    const { stderr } = await runCli([])
    expect(stderr).toContain('with 2 agents')
    expect(stderr).not.toMatch(/with (?!2 agents)\d+ agents/)
  })

  it('says so explicitly when policy skipped every agent and none ran', async () => {
    // Degenerate case the lazy announce cannot cover: no progress event ever fires. A run that
    // reviewed nothing must not look like a run that found nothing.
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [],
            policy: { agentsSkipped: ['security', 'adversarial'], reason: {} },
          })
        ),
      }
    })
    const { stderr } = await runCli([])
    expect(stderr).toContain('No agents ran')
    expect(stderr).toContain('security, adversarial')
  })

  it('singularises the count when exactly one agent runs', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockImplementation(async (_input, onProgress) => {
          onProgress?.({ phase: 'end', name: 'secrets', index: 1, total: 1, findings: [] })
          return makeResult({ findings: [] })
        }),
      }
    })
    const { stderr } = await runCli([])
    expect(stderr).toContain('with 1 agent...')
  })

  // REGRESSION: a dead agent and a clean one both printed "0 raw findings" here, distinguishable
  // only by duration -- which nothing parses, and a real multi-chunk report needed a hand-built
  // table to tell them apart. This proves the CLI actually renders the distinguishing signal now
  // that the event carries it.
  it('marks a non-ok agent status on the progress line instead of printing an identical clean line', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockImplementation(async (_input, onProgress) => {
          onProgress?.({
            phase: 'end',
            name: 'security',
            index: 1,
            total: 1,
            findings: [],
            elapsedMs: 610000,
            status: 'timeout',
          })
          return makeResult({ findings: [] })
        }),
      }
    })
    const { stderr } = await runCli([])
    expect(stderr).toContain('0 raw findings (timeout)')
  })

  it('adds no suffix when the agent status is ok', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockImplementation(async (_input, onProgress) => {
          onProgress?.({
            phase: 'end',
            name: 'security',
            index: 1,
            total: 1,
            findings: [],
            elapsedMs: 13000,
            status: 'ok',
          })
          return makeResult({ findings: [] })
        }),
      }
    })
    const { stderr } = await runCli([])
    expect(stderr).toContain('0 raw findings\n')
    expect(stderr).not.toMatch(/0 raw findings \(/)
  })
})

describe('CLI — argument parsing and output', () => {
  it('exits 0 when no blocking findings and --fail-on high (default)', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult({ findings: [] })),
      }
    })
    const { exitCode } = await runCli([])
    expect(exitCode).toBe(0)
  })

  it('exits 1 when a critical finding is present and --fail-on high', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [
              {
                id: 'f1',
                agentName: 'security',
                severity: 'critical',
                title: 'SQL injection',
                description: 'desc',
                file: 'src/db.ts',
                line: 1,
                lineEnd: 1,
                confidence: 90,
                domain: 'security',
                evidence: 'e',
                impact: 'i',
                recommendation: 'r',
                blocking: true,
                source: 'llm',
                corroboratingAgents: [],
              },
            ],
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'high'])
    expect(exitCode).toBe(1)
  })

  it('exits 0 for a high finding when --fail-on critical', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [
              {
                id: 'f1',
                agentName: 'security',
                severity: 'high',
                title: 'XSS',
                description: 'desc',
                file: 'src/ui.ts',
                line: 5,
                lineEnd: 5,
                confidence: 80,
                domain: 'security',
                evidence: 'e',
                impact: 'i',
                recommendation: 'r',
                blocking: false,
                source: 'llm',
                corroboratingAgents: [],
              },
            ],
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'critical'])
    expect(exitCode).toBe(0)
  })

  it('produces valid JSON when --format json', async () => {
    const { stdout } = await runCli(['--format', 'json'])
    const parsed = JSON.parse(stdout.trim())
    expect(parsed).toHaveProperty('findings')
    expect(Array.isArray(parsed.findings)).toBe(true)
  })

  const SAFE = ['-c', 'safe.bareRepository=explicit']
  it.each([
    [[], '.', [...SAFE, '-C', '.', 'diff', '--staged']],
    [['--dir', 'some/repo'], 'some/repo', [...SAFE, '-C', 'some/repo', 'diff', 'HEAD']],
  ])('starts the git found outside the project (%j)', async (args, project, git) => {
    await runCli(args)
    expect(mockSpawnSync).toHaveBeenCalledWith(
      `/trusted for ${project}/git`,
      git,
      expect.objectContaining({ env: { PATH: `without ${project}` } })
    )
  })

  it.each([[[]], [['--dir', 'some/repo']]])(
    'reads nothing from a git that is too old, and exits 4 (%j)',
    async (args) => {
      git.version = 'git version 2.37.9'
      const { exitCode, stderr } = await runCli(args)
      expect(exitCode).toBe(4) // STARTUP_FAILURE_EXIT_CODE
      expect(stderr + '').toMatch(/2\.38 or newer.*2\.37\.9/)
      expect(mockSpawnSync).not.toHaveBeenCalled()
      expect(MockSwarmRunner).not.toHaveBeenCalled()
    }
  )

  it('needs no git for --diff', async () => {
    git.version = 'git version 2.37.9'
    await runCli(['--diff', 'my.diff'])
    expect(MockSwarmRunner).toHaveBeenCalled()
    expect(mockSpawnSync).not.toHaveBeenCalled()
  })

  it('exits 1 and prints actionable error when no diff available', async () => {
    mockSpawnSync.mockReturnValue({
      stdout: '',
      stderr: '',
      status: 0,
      pid: 1,
      output: [],
      signal: null,
      error: undefined,
    })
    const { exitCode, stderr } = await runCli([])
    expect(exitCode).toBe(1)
    expect(stderr + '').toMatch(/No diff to review/)
  })

  it('prints Ollama hint when runner throws connection error, using the distinct startup-failure exit code (not 1, which also means "blocker found")', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockRejectedValue(new Error('Ollama not reachable at http://localhost:11434')),
      }
    })
    const { exitCode, stderr } = await runCli([])
    expect(exitCode).toBe(4) // STARTUP_FAILURE_EXIT_CODE
    expect(stderr).toMatch(/ollama serve/)
  })

  it('checkForUpdates calls update-notifier with a 7-day interval and the expected message', async () => {
    const updateNotifier = (await import('update-notifier')).default
    const notifyMock = vi.fn()
    vi.mocked(updateNotifier).mockReturnValue({ notify: notifyMock } as ReturnType<
      typeof updateNotifier
    >)
    const { checkForUpdates } = await import('../../src/cli/index.js')

    checkForUpdates()

    expect(updateNotifier).toHaveBeenCalledWith({
      pkg: { name: 'ai-review-agent', version: expect.any(String) },
      updateCheckInterval: 1000 * 60 * 60 * 24 * 7,
    })
    expect(notifyMock).toHaveBeenCalledWith({
      isGlobal: true,
      message: expect.stringContaining('newer version'),
    })
  })

  it('does not call update-notifier automatically when NODE_ENV=test', async () => {
    const updateNotifier = (await import('update-notifier')).default
    await import('../../src/cli/index.js')
    expect(updateNotifier).not.toHaveBeenCalled()
  })

  it('passes --fail-on never: exits 0 even with critical finding', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [
              {
                id: 'f1',
                agentName: 'security',
                severity: 'critical',
                title: 'RCE',
                description: 'desc',
                file: 'src/eval.ts',
                line: 1,
                lineEnd: 1,
                confidence: 95,
                domain: 'security',
                evidence: 'e',
                impact: 'i',
                recommendation: 'r',
                blocking: true,
                source: 'llm',
                corroboratingAgents: [],
              },
            ],
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'never'])
    expect(exitCode).toBe(0)
  })

  it('exits 2 when any agent failed, even if remaining findings would pass --fail-on', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [],
            agentStatus: { security: 'timeout' },
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'never'])
    expect(exitCode).toBe(2)
  })

  it('exits 2 (not 1) when agents failed AND findings would also trip --fail-on', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [
              {
                id: 'f-0',
                agent: 'security',
                severity: 'critical',
                basis: 'VERIFIED',
                file: 'a.ts',
                line: 1,
                title: 'T',
                detail: 'D',
                domain: 'Security',
                evidence: 'E',
                impact: 'I',
                recommendation: 'R',
                suggestion: 'S',
                blocking: true,
                source: 'llm',
                confidence: 90,
              },
            ],
            agentStatus: { security: 'ok', correctness: 'timeout' },
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'high'])
    expect(exitCode).toBe(2)
  })

  it('exits 0 when all agents succeed and no findings trip --fail-on', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi
          .fn()
          .mockResolvedValue(makeResult({ findings: [], agentStatus: { security: 'ok' } })),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'high'])
    expect(exitCode).toBe(0)
  })

  it('exits 1 (not 3) when a truncated run also contains a blocker finding', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [
              {
                id: 'f-0',
                agent: 'security',
                severity: 'critical',
                basis: 'VERIFIED',
                file: 'a.ts',
                line: 1,
                title: 'T',
                detail: 'D',
                domain: 'Security',
                evidence: 'E',
                impact: 'I',
                recommendation: 'R',
                suggestion: 'S',
                blocking: true,
                source: 'llm',
                confidence: 90,
              },
            ],
            truncation: { truncated: true, originalLines: 5000, keptLines: 2000 },
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--fail-on', 'high'])
    expect(exitCode).toBe(1)
  })

  it('exits 3 when truncated with no blocker finding', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [],
            truncation: { truncated: true, originalLines: 5000, keptLines: 2000 },
          })
        ),
      }
    })
    const { exitCode } = await runCli([])
    expect(exitCode).toBe(3)
  })

  it('exits 0 on a truncated-but-clean run when --allow-truncation is passed', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [],
            truncation: { truncated: true, originalLines: 5000, keptLines: 2000 },
          })
        ),
      }
    })
    const { exitCode } = await runCli(['--allow-truncation'])
    expect(exitCode).toBe(0)
  })

  it('exits 2 (not 3) when agents failed AND the run was also truncated', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            findings: [],
            agentStatus: { security: 'ok', correctness: 'timeout' },
            truncation: { truncated: true, originalLines: 5000, keptLines: 2000 },
          })
        ),
      }
    })
    const { exitCode } = await runCli([])
    expect(exitCode).toBe(2)
  })

  it('--timeout sets agentTimeoutMs and disables timeout scaling', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli(['--timeout', '5000'])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.agentTimeoutMs).toBe(5000)
    expect(config.timeoutScalingEnabled).toBe(false)
  })

  it('leaves timeout scaling enabled when --timeout is not passed', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli([])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.timeoutScalingEnabled).toBe(true)
  })

  it('--parallel enables parallel execution', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli(['--parallel'])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.parallel).toBe(true)
  })

  it('leaves parallel execution off by default when --parallel is not passed', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli([])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.parallel).toBe(false)
  })

  it('--verify-evidence enables evidence verification and constructs a verifier provider using verifierModel, not the main review model', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    const { OllamaProvider } = await import('../../src/core/llm/ollamaProvider.js')
    const MockOllamaProvider = vi.mocked(OllamaProvider)

    await runCli(['--verify-evidence'])

    const config = MockSwarmRunner.mock.calls[0][0]
    const verifierProvider = MockSwarmRunner.mock.calls[0][2]
    expect(config.verifyEvidence).toBe(true)
    expect(verifierProvider).toBeDefined()
    // Cross-model verification only works if the verifier is a genuinely separate instance/model
    // from the main review provider (see cli/index.ts's own WHY comment on this construction) --
    // asserting just `toBeDefined()` can't tell a correctly-wired verifier from one accidentally
    // sharing the main review's model, since the mocked OllamaProvider returns `{}` either way.
    expect(MockOllamaProvider).toHaveBeenCalledTimes(2)
    const [, mainModel] = MockOllamaProvider.mock.calls[0]
    const [, verifierModel] = MockOllamaProvider.mock.calls[1]
    expect(mainModel).toBe('devstral:latest') // DEFAULT_CONFIG.model in this file's loadConfig mock
    expect(verifierModel).toBe('qwen3:latest') // DEFAULT_CONFIG.verifierModel in the same mock
    expect(verifierModel).not.toBe(mainModel)
  })

  it('falls back to qwen3:latest when config.verifierModel is an empty string', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    const { loadConfig } = await import('../../src/core/config.js')
    vi.mocked(loadConfig).mockReturnValueOnce({
      model: 'devstral:latest',
      provider: 'ollama',
      ollamaUrl: 'http://localhost:11434',
      maxFindings: 15,
      agents: ['security'],
      contextLines: 10,
      testOutputDir: './ai-review-tests',
      maxDiffLines: 2000,
      agentTimeoutMs: 60000,
      ignorePaths: [],
      sanitize: true,
      verifyEvidence: false,
      verifierModel: '', // config file setting it to "" should fall back to the default, not construct an empty-model provider
    })
    const { OllamaProvider } = await import('../../src/core/llm/ollamaProvider.js')
    const MockOllamaProvider = vi.mocked(OllamaProvider)

    await runCli(['--verify-evidence'])

    const [, verifierModel] = MockOllamaProvider.mock.calls[1]
    expect(verifierModel).toBe('qwen3:latest')
  })

  it('leaves verifyEvidence off and constructs only the main review provider by default', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    const { OllamaProvider } = await import('../../src/core/llm/ollamaProvider.js')
    const MockOllamaProvider = vi.mocked(OllamaProvider)

    await runCli([])

    const config = MockSwarmRunner.mock.calls[0][0]
    const verifierProvider = MockSwarmRunner.mock.calls[0][2]
    expect(config.verifyEvidence).toBe(false)
    expect(verifierProvider).toBeUndefined()
    // No verifier provider should be constructed at all when the feature is off -- not just
    // omitted from the SwarmRunner call.
    expect(MockOllamaProvider).toHaveBeenCalledTimes(1)
  })

  it('--verify-evidence-severity overrides the config value when passed', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli(['--verify-evidence', '--verify-evidence-severity', 'medium'])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.verifyEvidenceSeverity).toBe('medium')
  })

  it('leaves verifyEvidenceSeverity at the config default (high) when the flag is not passed', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    await runCli(['--verify-evidence'])
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.verifyEvidenceSeverity).toBe('high')
  })

  it('rejects an invalid --verify-evidence-severity value', async () => {
    const { exitCode } = await runCli(['--verify-evidence-severity', 'urgent'])
    expect(exitCode).toBe(1)
  })

  it('rejects an invalid --fail-on value instead of silently disabling exit-code gating', async () => {
    const { exitCode, stderr } = await runCli(['--fail-on', 'critcal'])
    expect(exitCode).toBe(1)
    expect(stderr).toMatch(/Invalid --fail-on value/)
  })

  it('rejects an --agents value containing an unrecognized name', async () => {
    const { exitCode, stderr } = await runCli(['--agents', 'security,bogus-agent'])
    expect(exitCode).toBe(1)
    expect(stderr).toMatch(/Invalid --agents value/)
    expect(stderr).toMatch(/bogus-agent/)
  })

  it('rejects an --agents value that is entirely unrecognized names, instead of silently running a 0-agent swarm', async () => {
    const { exitCode, stderr } = await runCli(['--agents', 'scurity,depenencies'])
    expect(exitCode).toBe(1)
    expect(stderr).toMatch(/Invalid --agents value/)
  })

  it('accepts a valid --agents value', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    const { exitCode } = await runCli(['--agents', 'security,correctness'])
    expect(exitCode).toBe(0)
    const config = MockSwarmRunner.mock.calls[0][0]
    expect(config.agents).toEqual(['security', 'correctness'])
  })

  // WHY --max-lines 1 in these tests: the mocked diff is fixed at 2 lines ('+ added line\n-
  // removed line'), so forcing maxDiffLines below that is what actually makes diffLines >
  // config.maxDiffLines true -- without it, --chunk alone would never trigger the runChunked
  // branch and these tests would pass trivially regardless of whether the wiring is correct.
  it('calls runChunked instead of runner.run directly when --chunk is passed and the diff exceeds maxDiffLines', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(makeResult()),
      }
    })
    mockRunChunked.mockResolvedValue(makeResult())
    const { exitCode } = await runCli(['--diff', 'x.diff', '--chunk', '--max-lines', '1'])
    expect(exitCode).toBe(0)
    expect(mockRunChunked).toHaveBeenCalled()
  })

  it('does not call runChunked when --chunk is not passed', async () => {
    const runSpy = vi.fn().mockResolvedValue(makeResult())
    MockSwarmRunner.mockImplementation(function () {
      return { run: runSpy }
    })
    const { exitCode } = await runCli(['--diff', 'x.diff', '--max-lines', '1'])
    expect(exitCode).toBe(0)
    expect(mockRunChunked).not.toHaveBeenCalled()
    expect(runSpy).toHaveBeenCalled()
  })

  // The real runChunked and the real exit logic together. Exit 3 could not happen here before,
  // because the merge dropped `truncation`; tests of either half alone did not show it.
  describe('exit code of a chunked run', () => {
    const CUT = { truncated: true, originalLines: 6, keptLines: 3 }
    const ok = (over: Partial<ReviewResult> = {}) =>
      makeResult({ agentStatus: { security: 'ok' }, agentsPlanned: 1, ...over })
    const HIGH = {
      id: 'f-0',
      agent: 'security',
      severity: 'high',
      basis: 'VERIFIED',
      file: 'a',
      line: 1,
      title: 'T',
      detail: 'D',
      domain: 'Security',
      evidence: 'E',
      impact: 'I',
      recommendation: 'R',
      suggestion: 'S',
      blocking: true,
      source: 'llm',
      confidence: 90,
    } as ReviewResult['findings'][number]

    async function chunked(perChunk: ReviewResult[], ...flags: string[]) {
      const actual = await vi.importActual<typeof import('../../src/core/chunkRunner.js')>(
        '../../src/core/chunkRunner.js'
      )
      mockRunChunked.mockImplementation(actual.runChunked)
      const run = vi.fn()
      for (const r of perChunk) run.mockResolvedValueOnce(r)
      MockSwarmRunner.mockImplementation(function () {
        return { run }
      })
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const args = ['--diff', 'three-sections.diff', '--chunk', '--max-lines', '3', ...flags]
      const result = await runCli(args)
      warnSpy.mockRestore()
      expect(run).toHaveBeenCalledTimes(perChunk.length)
      return result
    }

    it('is 3 when one chunk was cut and nothing was found', async () => {
      const { exitCode, stdout } = await chunked([ok(), ok({ truncation: CUT }), ok()])
      expect(exitCode).toBe(3)
      expect(stdout).toContain('INCOMPLETE')
      expect(stdout).not.toContain('✅ No issues found')
    })

    it('puts the marker in the JSON a consumer reads', async () => {
      const cut = ok({ truncation: CUT })
      const { exitCode, stdout } = await chunked([cut, cut, cut], '--format', 'json')
      expect(exitCode).toBe(3)
      const envelope = JSON.parse(stdout) as ReviewResult
      expect(envelope.truncation).toEqual({ truncated: true, originalLines: 15, keptLines: 9 })
      expect(envelope.chunking).toEqual({ total: 3, reviewed: 3 })
    })

    it('is 1 when a finding also meets the threshold', async () => {
      const { exitCode, stdout } = await chunked([
        ok({ truncation: CUT }),
        ok({ findings: [HIGH] }),
        ok(),
      ])
      expect(exitCode).toBe(1)
      expect(stdout).toContain('INCOMPLETE')
    })

    it('is 3 when a finding is below the threshold', async () => {
      const { exitCode } = await chunked(
        [ok({ truncation: CUT }), ok({ findings: [HIGH] }), ok()],
        '--fail-on',
        'critical'
      )
      expect(exitCode).toBe(3)
    })

    it('is 2 when an agent also failed', async () => {
      const failed = ok({ agentStatus: { security: 'timeout' }, findings: [HIGH] })
      const { exitCode } = await chunked([ok({ truncation: CUT }), failed, ok()])
      expect(exitCode).toBe(2)
    })

    it('is 1 when --fail-fast stopped in a cut chunk, and the report says both', async () => {
      const stopped = ok({
        truncation: CUT,
        findings: [HIGH],
        earlyExit: { stoppedAt: 'security' },
      })
      const { exitCode, stdout } = await chunked([stopped], '--fail-fast')
      expect(exitCode).toBe(1)
      expect(stdout).toContain('reviewed 3/15 lines')
      expect(stdout).toContain('1 of 3 chunks were reviewed')
    })

    it('is 0 for a cut run with --allow-truncation, which still reads as incomplete', async () => {
      const { exitCode, stdout } = await chunked(
        [ok({ truncation: CUT }), ok(), ok()],
        '--allow-truncation'
      )
      expect(exitCode).toBe(0)
      expect(stdout).toContain('INCOMPLETE')
    })
  })

  it('stays 0 and clean for a chunked run in which nothing was cut', async () => {
    const actual = await vi.importActual<typeof import('../../src/core/chunkRunner.js')>(
      '../../src/core/chunkRunner.js'
    )
    mockRunChunked.mockImplementation(actual.runChunked)
    const run = vi.fn().mockResolvedValue(makeResult({ agentStatus: { security: 'ok' } }))
    MockSwarmRunner.mockImplementation(function () {
      return { run }
    })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { exitCode, stdout } = await runCli([
      '--diff',
      'three-sections.diff',
      '--chunk',
      '--max-lines',
      '6',
    ])
    warnSpy.mockRestore()
    expect(run).toHaveBeenCalledTimes(3)
    expect(exitCode).toBe(0)
    expect(stdout).toContain('✅ No issues found.')
  })
})

describe('--write-tests path containment (Layer B backstop)', () => {
  // WHY this matters even though runner.ts's coverage-gap filter (Layer A) already drops
  // gaps whose file isn't in the diff: Layer A can't catch a malicious testOutputDir from
  // ai-review.config.json (e.g. "../../../.."), since deriveTestPath concatenates
  // testOutputDir with a legitimate gap's filename with zero sanitization. This is the
  // backstop that catches that case regardless of which layer let a bad path through.
  it('resolveWriteTestPath returns the resolved path for a normal relative path', async () => {
    const { resolveWriteTestPath } = await import('../../src/cli/index.js')
    const projectPath = resolve('/home/user/myproject')
    const result = resolveWriteTestPath(projectPath, 'ai-review-tests/foo.test.ts')
    expect(result).toBe(resolve(projectPath, 'ai-review-tests/foo.test.ts'))
  })

  it('resolveWriteTestPath returns null for a path that escapes projectPath via traversal', async () => {
    const { resolveWriteTestPath } = await import('../../src/cli/index.js')
    const projectPath = resolve('/home/user/myproject')
    const result = resolveWriteTestPath(projectPath, '../../../../../../etc/passwd')
    expect(result).toBeNull()
  })

  it('skips writing a test file whose path resolves outside projectPath, and logs it, while still writing legitimate files', async () => {
    MockSwarmRunner.mockImplementation(function () {
      return {
        run: vi.fn().mockResolvedValue(
          makeResult({
            testFiles: [
              {
                path: 'ai-review-tests/foo.test.ts',
                content: 'legit test content',
                framework: 'vitest',
              },
              {
                path: '../../../../../../etc/passwd',
                content: 'malicious content',
                framework: 'vitest',
              },
            ],
          })
        ),
      }
    })
    const fs = await import('fs')
    const writeFileSyncMock = vi.mocked(fs.writeFileSync)

    const { exitCode, stderr } = await runCli(['--write-tests'])

    expect(exitCode).toBe(0)
    expect(writeFileSyncMock).toHaveBeenCalledTimes(1)
    expect(String(writeFileSyncMock.mock.calls[0][0])).toContain('foo.test.ts')
    expect(stderr).toMatch(/outside (the )?project|escapes project|traversal/i)
  })
})

// ACR did not read a diff from --diff out of git itself, so it cannot know what wrote it.
describe('exclusions on a diff from --diff', () => {
  const section = (f: string) =>
    `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@ -1 +1 @@\n-x\n+y\n`
  const APPLIED = /exclusions of the project folder .* are applied/
  const KEPT = /could not be assigned to a file for certain/
  const run = async (config: object, args: string[], extra: Record<string, string> = {}) => {
    for (const key of Object.keys(files)) delete files[key]
    for (const key of Object.keys(project)) delete (project as Record<string, unknown>)[key]
    Object.assign(files, { 'git.diff': section('a.md'), 'other.diff': `text\n${section('a.md')}` })
    Object.assign(files, extra)
    Object.assign(project, config)
    vi.resetModules() // the parser keeps the options of an earlier run
    const { stderr, stdout } = await runCli(args)
    return { stderr, stdout, config: MockSwarmRunner.mock.calls.at(-1)![0] }
  }

  it('does not use the built-in exclusions there, and says nothing about them', async () => {
    const defaults = { agentPolicy: DEFAULT_POLICY }
    const supplied = await run(defaults, ['--diff', 'other.diff'])
    expect(supplied.config.agentPolicy).toBeUndefined()
    expect(supplied.stderr).not.toMatch(APPLIED)
    expect(supplied.stderr).not.toMatch(KEPT)
    // The default itself stays, for the next run and for what ACR reads from git.
    expect(DEFAULT_POLICY).toEqual({ security: { exclude: ['**/*.md'] } })
    for (const args of [[], ['--dir', 'x']]) {
      expect((await run(defaults, args)).config.agentPolicy).toBe(DEFAULT_POLICY)
    }
  })

  it('leaves the selection of agents alone', async () => {
    const { config } = await run({}, ['--diff', 'git.diff', '--agents', 'secrets'])
    expect(config.agents).toEqual(['secrets'])
  })

  it.each([
    ['agentPolicy', { agentPolicy: { security: { exclude: ['**/*.md'] } } }, {}],
    ['an include rule', { agentPolicy: { license: { include: ['package.json'] } } }, {}],
    ['ignorePaths', { ignorePaths: ['dist/**'] }, {}],
    ['.aiignore', {}, { '.aiignore': '# note\ndist/\n' }],
  ])('uses the exclusions of the project folder and says so: %s', async (_what, config, extra) => {
    const supplied = await run(config, ['--diff', 'git.diff'], extra as Record<string, string>)
    expect(supplied.config).toMatchObject(config)
    expect(supplied.stderr).toMatch(APPLIED)
    expect(supplied.stderr).not.toMatch(KEPT)
    expect(supplied.stdout).not.toMatch(APPLIED)
    const acquired = await run(config, [], extra as Record<string, string>)
    expect(acquired.stderr).not.toMatch(APPLIED)
  })

  it('runs with an empty value in the project configuration', async () => {
    for (const config of [{ agentPolicy: { security: null } }, { ignorePaths: null }]) {
      const { stderr } = await run(config, ['--diff', 'git.diff'])
      expect(MockSwarmRunner).toHaveBeenCalled()
      expect(stderr).not.toMatch(APPLIED)
      MockSwarmRunner.mockClear()
    }
  })

  it('does not call the operator’s own --ignore an exclusion of the project folder', async () => {
    const { stderr, config } = await run({}, ['--diff', 'git.diff', '--ignore', 'dist/**'])
    expect(config.ignorePaths).toEqual(['dist/**'])
    expect(stderr).not.toMatch(APPLIED)
    expect(stderr).not.toMatch(KEPT)
  })

  it('says when a part stays because it cannot be assigned to a file, if an exclusion is set', async () => {
    const ignore = ['--diff', 'other.diff', '--ignore', '*.md']
    expect((await run({}, ignore)).stderr).toMatch(KEPT)
    const policy = { agentPolicy: { security: { exclude: ['*.md'] } } }
    expect((await run(policy, ['--diff', 'other.diff'])).stderr).toMatch(KEPT)
    for (const config of [{}, { agentPolicy: { security: {} } }]) {
      expect((await run(config, ['--diff', 'other.diff'])).stderr).not.toMatch(KEPT)
    }
    // It must not promise a review: --max-lines, for example, can still cut that part.
    expect((await run({}, ignore)).stderr).not.toMatch(/reviewed/)
    // Names that git quotes and the commit lines of a packet are not in doubt.
    const quoted = section('a.md').replace(/[ab]\/a\.md/g, (n) => `"${n[0]}/\\303\\251.md"`)
    const packet = `${quoted}\ncommit ${'a1'.repeat(20)}\n${section('a.md')}`
    const known = await run({}, ignore, { 'other.diff': packet })
    expect(known.stderr).not.toMatch(KEPT)
  })
})
