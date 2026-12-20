import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { spawn, spawnSync } from 'child_process'
import { runGit, runTool } from '../../src/utils/shell.js'
import { findTool, toolEnv } from '../../src/utils/toolPath.js'

vi.mock('child_process', () => ({ spawn: vi.fn(), spawnSync: vi.fn() }))
const mockSpawn = vi.mocked(spawn)

// A fixed answer, so that the tests below also show that the tool is started by the path it was found
// at, on every platform. toolPath.test.ts covers the search.
vi.mock('../../src/utils/toolPath.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/utils/toolPath.js')>()),
  findTool: vi.fn(),
  toolEnv: vi.fn(),
}))

function fakeProcess() {
  const proc = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter
    stderr: EventEmitter
    stdin: { write: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }
  }
  proc.stdout = new EventEmitter()
  proc.stderr = new EventEmitter()
  proc.stdin = { write: vi.fn(), end: vi.fn() }
  return proc
}

afterEach(() => vi.unstubAllEnvs())
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(findTool).mockImplementation((name) => `/trusted/${name}`)
  vi.mocked(toolEnv).mockImplementation((project) => ({ PATH: `without ${project}` }))
})

describe('runTool', () => {
  it('resolves trimmed stdout on successful close', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('gitleaks', ['detect'])
    proc.stdout.emit('data', Buffer.from('hello\n'))
    proc.emit('close')
    await expect(promise).resolves.toBe('hello')
  })

  it('resolves null on ENOENT (tool not installed)', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('missing-tool', [])
    const err = Object.assign(new Error('not found'), { code: 'ENOENT' })
    proc.emit('error', err)
    await expect(promise).resolves.toBeNull()
  })

  it('rejects on non-ENOENT spawn errors', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('broken-tool', [])
    const err = Object.assign(new Error('boom'), { code: 'EACCES' })
    proc.emit('error', err)
    await expect(promise).rejects.toThrow('boom')
  })

  it('writes stdinData to the child process and closes stdin', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('cmd', [], 'input data')
    proc.emit('close')
    await promise
    expect(proc.stdin.write).toHaveBeenCalledWith('input data')
    expect(proc.stdin.end).toHaveBeenCalled()
  })

  it('starts the program it found, without a shell', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('gitleaks', ['detect', '--source', 'some/file.ts'])
    proc.emit('close')
    await promise
    expect(mockSpawn).toHaveBeenCalledWith(
      '/trusted/gitleaks',
      ['detect', '--source', 'some/file.ts'],
      { stdio: ['ignore', 'pipe', 'pipe'], cwd: undefined, env: { PATH: 'without .' } }
    )
  })

  it('passes cwd through to spawn when provided, so tools resolve paths against the reviewed project instead of the process cwd', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('lizard', ['a.ts'], undefined, '/some/other/project')
    proc.emit('close')
    await promise
    expect(mockSpawn).toHaveBeenCalledWith(
      '/trusted/lizard',
      ['a.ts'],
      expect.objectContaining({
        cwd: '/some/other/project',
        env: { PATH: 'without /some/other/project' },
      })
    )
  })

  it('logs stderr when the process exits nonzero with no stdout (installed but broken)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('gitleaks', ['detect'])
    proc.stderr.emit('data', Buffer.from('panic: bad config\n'))
    proc.emit('close', 1)
    await expect(promise).resolves.toBeNull()
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('panic: bad config'))
  })

  it('does not log when the process exits nonzero but still produced stdout', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('npm', ['audit', '--json'])
    proc.stdout.emit('data', Buffer.from('{"vulnerabilities":{}}'))
    proc.emit('close', 1) // npm audit exits nonzero when it finds vulnerabilities -- not a failure
    await expect(promise).resolves.toBe('{"vulnerabilities":{}}')
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('defaults cwd to undefined (process cwd) when not provided', async () => {
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('gitleaks', ['detect'])
    proc.emit('close')
    await promise
    expect(mockSpawn).toHaveBeenCalledWith(
      '/trusted/gitleaks',
      ['detect'],
      expect.objectContaining({ cwd: undefined })
    )
  })

  it('starts nothing when the program is not on PATH', async () => {
    vi.mocked(findTool).mockReturnValue(undefined)
    expect(await runTool('lizard', [])).toBeNull()
    expect(mockSpawn).not.toHaveBeenCalled()
  })
})

// On Windows npm is usually npm.cmd, which Node does not start without a shell. Pretends to be Windows
// elsewhere, so that the tests on Linux cover this as well.
describe('npm on Windows', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'acr-npm-'))
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(dir, { recursive: true })
  })
  const place = (...path: string[]) => {
    const file = join(dir, ...path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, '')
    return file
  }
  // `found`: what is on PATH, by the name ACR looks for.
  const startedFor = async (found: Record<string, string>) => {
    vi.mocked(findTool).mockImplementation((name) => found[name])
    const proc = fakeProcess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSpawn.mockReturnValue(proc as any)
    const promise = runTool('npm', ['audit'], undefined, '/project')
    proc.emit('close', 1)
    expect(await promise).toBeNull()
    return mockSpawn.mock.calls[0]?.slice(0, 2)
  }
  const NPM_JS = join('node_modules', 'npm', 'bin', 'npm-cli.js')

  it('starts the first npm in a PATH folder with the Node next to it', async () => {
    const [cli, node] = [place('bin', NPM_JS), place('bin', 'node.exe')]
    const started = await startedFor({ [NPM_JS]: cli, npm: join(dir, 'shims', 'npm.cmd') })
    expect(started).toEqual([node, [cli, 'audit']])
    expect(findTool).toHaveBeenCalledWith(NPM_JS, '/project', [''])
  })

  it("starts it with ACR's own Node when there is none next to it", async () => {
    const cli = place('bin', NPM_JS)
    expect(await startedFor({ [NPM_JS]: cli })).toEqual([process.execPath, [cli, 'audit']])
  })

  it("starts the npm that came with ACR's own Node when PATH has none", async () => {
    const cli = place('node', NPM_JS)
    const node = join(dir, 'node', 'node.exe')
    vi.spyOn(process, 'execPath', 'get').mockReturnValue(node)
    expect(await startedFor({})).toEqual([node, [cli, 'audit']])
  })

  it('tries to start npm when there is only an npm command, so that the failure is logged', async () => {
    vi.spyOn(process, 'execPath', 'get').mockReturnValue(join(dir, 'node', 'node.exe'))
    expect(await startedFor({ npm: join(dir, 'shims', 'npm.cmd') })).toBeDefined()
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('npm exited 1'))
    expect(findTool).toHaveBeenCalledWith('npm', '/project', ['.exe', '.cmd', '.bat'])
  })

  it('starts nothing when npm is absent', async () => {
    vi.spyOn(process, 'execPath', 'get').mockReturnValue(join(dir, 'node', 'node.exe'))
    expect(await startedFor({})).toBeUndefined()
  })
})

it("keeps the user's own Node options when it adds one for npm", async () => {
  vi.stubEnv('NODE_OPTIONS', '--max-old-space-size=4096')
  const proc = fakeProcess()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockSpawn.mockReturnValue(proc as any)
  const promise = runTool('npm', ['audit'], undefined, '/project')
  proc.emit('close', 0)
  await promise
  expect(mockSpawn.mock.calls[0]![2].env).toEqual({
    PATH: 'without /project',
    NODE_OPTIONS: expect.stringMatching(/^--max-old-space-size=4096 --import data:\S+$/),
  })
})

describe('runGit', () => {
  it('reports an error and starts nothing when git is not on PATH', () => {
    vi.mocked(findTool).mockReturnValue(undefined)
    expect(runGit('.', ['diff'])).toMatchObject({ error: expect.any(Error), status: null })
    expect(spawnSync).not.toHaveBeenCalled()
  })

  const gitIs = (version: unknown): void => {
    vi.mocked(spawnSync).mockImplementation(
      (_, args) => (args?.[0] === '--version' ? version : { status: 0, stdout: 'a diff' }) as never
    )
  }

  // git before 2.38 does not know safe.bareRepository, and does not say so.
  it.each([
    'git version 2.37.9',
    'git version 1.40.0',
    'git version unknown',
    'something else 2.55',
    '',
  ])('reads nothing with %j, and says what it needs', (stdout) => {
    gitIs({ status: 0, stdout })
    const result = runGit('.', ['diff'])
    expect(result).toMatchObject({ status: null, stdout: '' })
    expect(result.error?.message).toContain(stdout)
    expect(result.error?.message).toContain('2.38')
    expect(spawnSync).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['fails', { status: 1, stdout: 'git version 2.55.0' }],
    ['does not start', { error: new Error('spawnSync git ENOENT'), status: null, stdout: null }],
  ])('reads nothing when asking for the version %s', (_, answer) => {
    gitIs(answer)
    expect(runGit('.', ['diff'])).toMatchObject({ error: expect.any(Error), status: null })
    expect(spawnSync).toHaveBeenCalledTimes(1)
  })

  it.each(['git version 2.38.0', 'git version 2.55.0.windows.3', 'git version 3.0.0'])(
    'reads the changes with %j',
    (stdout) => {
      gitIs({ status: 0, stdout })
      expect(runGit('.', ['diff'])).toMatchObject({ status: 0, stdout: 'a diff' })
    }
  )

  it('passes on any other failure of git as it is', () => {
    const failed = { status: 128, stdout: '', stderr: "fatal: cannot change to 'nowhere'" }
    vi.mocked(spawnSync).mockImplementation(
      (_, args) =>
        (args?.[0] === '--version' ? { status: 0, stdout: 'git version 2.38.0' } : failed) as never
    )
    expect(runGit('nowhere', ['diff'])).toEqual(failed)
  })
})
