import { spawn, spawnSync } from 'child_process'
import type { SpawnSyncReturns } from 'child_process'
import { existsSync } from 'fs'
import { dirname, join } from 'path'
import { findTool, toolEnv } from './toolPath.js'

const NPM_JS = join('node_modules', 'npm', 'bin', 'npm-cli.js')

// What to start for this command, and the arguments that go before its own. Undefined if it is absent.
//
// WHY npm is different on Windows: there the command is usually npm.cmd, a script. Node starts one only
// through a shell, and npm's script starts whichever npm the project's .npmrc points to. So ACR starts npm
// itself: the first one in a PATH folder, as Node's installer leaves it, or else the one that came with
// the Node that runs ACR. If there is only an npm command, starting fails, and runTool logs why.
function commandFor(cmd: string, projectPath: string): [string, ...string[]] | undefined {
  if (cmd !== 'npm' || process.platform !== 'win32') {
    const program = findTool(cmd, projectPath)
    return program === undefined ? undefined : [program]
  }
  const own = join(dirname(process.execPath), NPM_JS)
  const npm = findTool(NPM_JS, projectPath, ['']) ?? own
  if (npm === own && !existsSync(own) && !findTool('npm', projectPath, ['.exe', '.cmd', '.bat']))
    return undefined
  const node = join(npm.slice(0, -NPM_JS.length), 'node.exe')
  return [existsSync(node) ? node : process.execPath, npm]
}

// Runs inside npm, before npm's own code, and keeps npm from starting any program. npm audit needs none, but
// the reviewed project can make it start some.
//
// WHY not with npm's own settings: which ones there are depends on the npm version.
const NO_PROGRAMS = `
import programs from 'child_process'
import { syncBuiltinESMExports } from 'module'
for (const start of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
  programs[start] = () => { throw new Error('ACR lets npm start no other program') }
}
syncBuiltinESMExports()`

function npmEnv(projectPath: string): NodeJS.ProcessEnv {
  const noPrograms = `--import data:text/javascript,${encodeURIComponent(NO_PROGRAMS)}`
  const own = process.env.NODE_OPTIONS
  return { ...toolEnv(projectPath), NODE_OPTIONS: own ? `${own} ${noPrograms}` : noPrograms }
}

type GitResult = Pick<SpawnSyncReturns<string>, 'error' | 'status' | 'stdout' | 'stderr'>

const gitRefused = (reason: string): GitResult => ({
  error: new Error(reason),
  status: null,
  stdout: '',
  stderr: '',
})

/**
 * Runs git in the project, to completion. All of ACR's git calls go through here (see toolPath.ts).
 *
 * WHY git 2.38: git also accepts a folder of the project that only looks like a repository, and then uses the
 * settings in it, which the project chose. safe.bareRepository turns that off, and older versions ignore it
 * without a word. They are refused for every folder, because git decides where the repository is.
 */
export function runGit(projectPath: string, args: string[]): GitResult {
  const git = findTool('git', projectPath)
  if (!git) return gitRefused('git is not on PATH, or only inside the project')
  const start = (gitArgs: string[]): GitResult =>
    spawnSync(git, gitArgs, {
      encoding: 'utf-8',
      maxBuffer: 50 * 1024 * 1024,
      env: toolEnv(projectPath),
    })
  const version = start(['--version'])
  if (version.error) return version
  const [, major, minor] = (/^git version (\d+)\.(\d+)/.exec(version.stdout) ?? []).map(Number)
  if (version.status !== 0 || !(major > 2 || (major === 2 && minor >= 38)))
    return gitRefused(
      `ACR needs git 2.38 or newer, and found "${version.stdout.trim()}". Update git, or review a saved diff ` +
        'on the command line with --diff <file>.'
    )

  const run = (gitArgs: string[]): GitResult =>
    start(['-c', 'safe.bareRepository=explicit', '-C', projectPath, ...gitArgs])
  const result = run(args)
  if (!result.status) return result
  // git diff itself would only say that it knows no such option.
  const { stderr } = run(['rev-parse', '--git-dir'])
  if (!stderr.includes('safe.bareRepository')) return result
  return gitRefused(
    `${stderr.trim()}. A folder of the project looks like a repository itself. Review from the root.`
  )
}

// Never through a shell: args (e.g. gitleaks' --source <file>) can carry diff-derived file paths from an
// untrusted PR, and a shell would let crafted paths inject metacharacters.
export function runTool(
  cmd: string,
  args: string[],
  stdinData?: string,
  cwd?: string
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    const projectPath = cwd ?? '.'
    const [program, ...before] = commandFor(cmd, projectPath) ?? []
    if (program === undefined) return resolve(null)
    const proc = spawn(program, [...before, ...args], {
      stdio: stdinData !== undefined ? ['pipe', 'pipe', 'pipe'] : ['ignore', 'pipe', 'pipe'],
      cwd,
      env: cmd === 'npm' ? npmEnv(projectPath) : toolEnv(projectPath),
    })
    if (proc.stdout) {
      proc.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString()
      })
    }
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    proc.on('error', (err: Error) => {
      const e = err as NodeJS.ErrnoException
      if (e.code === 'ENOENT') resolve(null)
      else reject(err)
    })
    // Use 'close' (not 'exit') — npm audit exits non-zero when vulnerabilities are found (and
    // gitleaks would too without secrets.ts's --exit-code 0), but we still want to read stdout.
    proc.on('close', (code) => {
      const trimmed = stdout.trim()
      // WHY log here: ENOENT ('error' above, tool not installed) and "ran but produced no usable
      // stdout" both resolve null to the caller, which is indistinguishable from the outside --
      // callers fall back to the LLM either way with no signal why. A nonzero exit with empty
      // stdout means the tool IS installed but failed (bad args, crash, incompatible version) --
      // surfacing stderr here distinguishes that case without changing the return contract.
      if (!trimmed && code !== 0) {
        console.error(
          `[shell] ${cmd} exited ${code} with no output${stderr.trim() ? `: ${stderr.trim()}` : ''}`
        )
      }
      resolve(trimmed || null)
    })
    if (stdinData !== undefined && proc.stdin) {
      proc.stdin.write(stdinData)
      proc.stdin.end()
    }
  })
}
