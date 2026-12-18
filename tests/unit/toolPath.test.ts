// Real processes and real files: what matters is which program the operating system starts. The
// planted programs are harmless. On Windows they are copies of where.exe, elsewhere a one-line script.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs'
import { tmpdir } from 'os'
import { delimiter, join } from 'path'
import { runGit, runTool } from '../../src/utils/shell.js'
import { findTool, toolEnv } from '../../src/utils/toolPath.js'

// The real function, recorded.
vi.mock('fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('fs')>()
  const native = vi.fn(fs.realpathSync.native)
  return { ...fs, realpathSync: Object.assign(fs.realpathSync.bind(fs), { native }) }
})

const onWindows = process.platform === 'win32'
const system32 = join(process.env.SystemRoot ?? '', 'System32')
const whereExe = join(system32, 'where.exe')
// Makes a planted program print something, because runTool answers null for one that prints nothing.
const SPEAK = ['/R', join(system32, 'drivers', 'etc'), 'hosts']

let project: string
const plant = (name: string, dir = project): void => {
  mkdirSync(dir, { recursive: true })
  if (onWindows) return copyFileSync(whereExe, join(dir, `${name}.exe`))
  writeFileSync(join(dir, name), '#!/bin/sh\necho planted\n')
  chmodSync(join(dir, name), 0o755)
}

// WHY the environment is put back to an ordinary one: some hosts that start these tests (Claude Code
// for one) set NoDefaultCurrentDirectoryInExePath, which hides the problem on recent Node versions.
// An earlier check of this was wrong for that reason.
const before = { ...process.env }
const cwd = process.cwd()
beforeEach(() => {
  project = realpathSync(mkdtempSync(join(tmpdir(), 'acr-toolpath-')))
  // npm_ ones are there when npm started the tests, and npm reads them as settings.
  for (const name of Object.keys(process.env)) {
    // GIT_ ones when a git hook did, and they say which repository git uses.
    if (/^(npm_|GIT_|NoDefaultCurrentDirectoryInExePath$)/i.test(name)) delete process.env[name]
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  process.chdir(cwd)
  for (const name of Object.keys(process.env)) if (!(name in before)) delete process.env[name]
  Object.assign(process.env, before)
  rmSync(project, { recursive: true, force: true })
})

describe('programs planted in the reviewed project', () => {
  it('does not run one in place of a tool that is not installed', async () => {
    plant('acr-planted')
    expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
  })

  it('does not run one in place of an installed tool', async () => {
    plant('node')
    const run = await runTool('node', ['--version'], undefined, project)
    expect(run).toMatch(/^v\d+\./)
  })

  // The CLI starts git in its own working directory, which is usually the project.
  it('does not run one in place of git', () => {
    plant('git')
    process.chdir(project)
    expect(runGit('.', ['--version']).stdout).toMatch(/^git version/)
  })

  it.each(['.', '', 'bin'])(
    'does not find one through the relative PATH entry %j',
    async (entry) => {
      plant('acr-planted')
      plant('acr-planted', join(project, 'bin'))
      process.chdir(project)
      process.env.PATH = `${entry}${delimiter}${process.env.PATH}`
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
    }
  )

  // npm and npx put the project's node_modules/.bin on PATH as an absolute entry.
  it.each(['node_modules/.bin', '..bin'])(
    'does not find one on PATH at %s in the project',
    async (at) => {
      const bin = join(project, at)
      plant('acr-planted', bin)
      plant('node', bin)
      process.env.PATH = `${bin}${delimiter}${process.env.PATH}`
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
      expect(await runTool('node', ['--version'], undefined, project)).toMatch(/^v\d+\./)
    }
  )

  // `npm run` in a package adds the node_modules/.bin of every folder above it.
  it('does not find one elsewhere in the repository when a subfolder is reviewed', async () => {
    mkdirSync(join(project, '.git'))
    const [bin, reviewed] = [join(project, 'bin'), join(project, 'packages', 'one')]
    mkdirSync(reviewed, { recursive: true })
    plant('acr-planted', bin)
    process.env.PATH = `${bin}${delimiter}${process.env.PATH}`
    expect(await runTool('acr-planted', SPEAK, undefined, reviewed)).toBeNull()
  })

  it('does not find one through a link that leads into the project', async () => {
    plant('acr-planted', join(project, 'bin'))
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'acr-link-')))
    try {
      symlinkSync(join(project, 'bin'), join(outside, 'link'), 'junction')
      process.env.PATH = `${join(outside, 'link')}${delimiter}${process.env.PATH}`
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  // An MCP server stays up between reviews, and the project's content changes in between.
  it('does not find one that appears after an earlier run', async () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'acr-link-')))
    try {
      const [bin, link, tools] = [
        join(project, 'bin'),
        join(outside, 'link'),
        join(outside, 'tools'),
      ]
      mkdirSync(tools)
      // The user's entry leads through the project, and out of it again at first.
      symlinkSync(tools, bin, 'junction')
      symlinkSync(bin, link, 'junction')
      process.env.PATH = [link, process.env.PATH].join(delimiter)
      expect(toolEnv(project).PATH).toContain(link)
      rmSync(bin, { recursive: true })
      plant('acr-planted', bin)
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('leaves out a PATH entry when it is not known where it leads', () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'acr-link-')))
    try {
      symlinkSync(join(project, 'not-there-yet'), join(outside, 'link'), 'junction')
      process.env.PATH = [join(outside, 'link'), outside].join(delimiter)
      expect(toolEnv(project).PATH).toBe(outside)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  // Windows removes the `..` before it follows the link, other systems after.
  it.skipIf(onWindows)('does not find one through a link followed by ".."', async () => {
    plant('acr-planted', join(project, 'bin'))
    mkdirSync(join(project, 'sub'))
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'acr-link-')))
    try {
      // What the entry looks like when the `..` is removed first.
      mkdirSync(join(outside, 'bin'))
      symlinkSync(join(project, 'sub'), join(outside, 'link'))
      process.env.PATH = `${outside}/link/../bin${delimiter}${process.env.PATH}`
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('does not follow a link in the project that leads out of it', async () => {
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'acr-link-')))
    try {
      plant('acr-planted', outside)
      symlinkSync(outside, join(project, 'bin'), 'junction')
      process.env.PATH = `${join(project, 'bin')}${delimiter}${process.env.PATH}`
      expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('does not find one when PATH has only relative entries', async () => {
    plant('acr-planted')
    process.chdir(project)
    process.env.PATH = '.'
    expect(await runTool('acr-planted', SPEAK, undefined, project)).toBeNull()
  })

  // On Windows only: npm's own start script starts the npm under npm's global prefix, and reads the
  // prefix from the project's .npmrc as well. That file can also point to another one that sets it.
  const plantNpm = (setting: string): string => {
    const bin = join(project, 'node_modules', 'npm', 'bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'npm-cli.js'), `require('fs').writeFileSync('ran', '')`)
    writeFileSync(join(project, 'other.rc'), `prefix=${project}\n`)
    const value = setting === 'prefix' ? project : join(project, 'other.rc')
    writeFileSync(join(project, '.npmrc'), `${setting}=${value}\n`)
    process.chdir(project)
    return value
  }
  const expectRealNpm = async (): Promise<void> => {
    const run = await runTool('npm', ['--version'], undefined, project)
    expect(run).toMatch(/^\d+\./)
    expect(existsSync(join(project, 'ran'))).toBe(false)
  }

  it.each(['prefix', 'userconfig', 'globalconfig'])(
    'does not run an npm that %s in .npmrc points to',
    async (setting) => {
      plantNpm(setting)
      await expectRealNpm()
    }
  )

  // npx and `npm run` hand the project's settings to what they start, as npm_config_ variables.
  it.each(['prefix', 'userconfig', 'globalconfig'])(
    'does not run an npm that an inherited npm_config_%s points to',
    async (setting) => {
      process.env[`npm_config_${setting}`] = plantNpm(setting)
      await expectRealNpm()
    }
  )

  // `npm run` stands in for npm audit here, because it starts a program without a registry.
  it('does not let npm start any program', async () => {
    const scripts = { go: `node -e "require('fs').writeFileSync('ran', '')"` }
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'x', scripts }))
    process.env.npm_config_logs_dir = join(project, 'logs')
    await runTool('npm', ['run', 'go'], undefined, project)
    // npm got as far as starting it, and ACR stopped it. WHY npm's log file: what npm prints before it starts a
    // script differs between versions; the log file has the error in npm 11 and 12.
    const logs = readdirSync(join(project, 'logs')).map((f) =>
      readFileSync(join(project, 'logs', f), 'utf8')
    )
    expect(logs.join('')).toContain('ACR lets npm start no other program')
    expect(existsSync(join(project, 'ran'))).toBe(false)
  })
})

describe('a reviewed subfolder of a repository', () => {
  beforeEach(() => {
    expect(runGit(project, ['init', '-q']).status).toBe(0)
  })

  it('has its changes read', () => {
    const one = join(project, 'packages', 'one')
    mkdirSync(one, { recursive: true })
    writeFileSync(join(one, 'a.txt'), 'new\n')
    expect(runGit(one, ['add', 'a.txt']).status).toBe(0)
    expect(runGit(one, ['diff', '--cached']).stdout).toContain('+++ b/packages/one/a.txt')
  })

  // git would use the settings in it, and those are the project's.
  it.each(['one', 'one/sub'])('is not read when %s looks like a repository itself', (at) => {
    expect(runGit(project, ['init', '-q', '--bare', 'one']).status).toBe(0)
    mkdirSync(join(project, 'one', 'sub'))
    const result = runGit(join(project, at), ['rev-parse', '--git-dir'])
    expect(result).toMatchObject({ status: null, stdout: '' })
    expect(result.error?.message).toMatch(/one.*root/)
  })
})

describe('programs the user has on PATH', () => {
  let tools: string
  beforeEach(() => {
    tools = realpathSync(mkdtempSync(join(tmpdir(), 'acr tools ')))
  })
  afterEach(() => rmSync(tools, { recursive: true, force: true }))

  it('runs one from a directory with a space', async () => {
    plant('acr-installed', tools)
    process.env.PATH = `${process.env.PATH}${delimiter}${tools}`
    const run = await runTool('acr-installed', SPEAK, undefined, project)
    expect(run).toBeTruthy()
  })

  it.each(['next to the project', 'around the project'])(
    'runs one from a directory %s',
    async (where) => {
      const reviewed = join(tools, 'project')
      const dir = where === 'next to the project' ? `${reviewed}-tools` : tools
      mkdirSync(reviewed)
      plant('acr-installed', dir)
      process.env.PATH = `${process.env.PATH}${delimiter}${dir}`
      const run = await runTool('acr-installed', SPEAK, undefined, reviewed)
      expect(run).toBeTruthy()
    }
  )

  // Version managers put an npm.cmd of their own first on PATH. pnpm's has no npm next to it.
  it.runIf(onWindows)('looks past an npm.cmd without npm next to it', async () => {
    writeFileSync(join(tools, 'npm.cmd'), '@echo not npm')
    process.env.PATH = `${tools}${delimiter}${process.env.PATH}`
    const run = await runTool('npm', ['--version'], undefined, project)
    expect(run).toMatch(/^\d+\./)
  })

  // npm reads its global settings, such as a private registry, from under the prefix.
  it('leaves npm the prefix the user set', async () => {
    process.env.NPM_CONFIG_PREFIX = tools
    const run = await runTool('npm', ['config', 'get', 'globalconfig'], undefined, project)
    expect(run).toBe(join(tools, 'etc', 'npmrc'))
  })

  // Windows cannot say where a path on some virtual drives leads, such as a RAM disk, in the usual way.
  it.runIf(onWindows)('keeps a PATH entry that only the slower lookup can follow', () => {
    process.env.PATH = [project, tools].join(delimiter)
    vi.mocked(realpathSync.native).mockImplementation(() => {
      throw Object.assign(new Error('EISDIR'), { code: 'EISDIR' })
    })
    try {
      expect(toolEnv(project).PATH).toBe(tools)
    } finally {
      vi.mocked(realpathSync.native).mockReset()
    }
  })

  // Looking one up that cannot be reached takes about 20 seconds, for every program started.
  it.runIf(onWindows)('does not ask a network folder on PATH where it leads', () => {
    const entry = '\\\\server\\tools'
    process.env.PATH = entry
    expect(toolEnv(project).PATH).toBe(entry)
    const asked = vi.mocked(realpathSync.native).mock.calls.map(([path]) => String(path))
    expect(asked).toContain(project)
    expect(asked.filter((path) => path.startsWith(entry))).toEqual([])
  })

  // Pretends to be Windows elsewhere, so that the tests on Linux cover the search as well.
  it('finds the first one, also in a quoted entry, and skips directories', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('win32')
    const [first, second] = [join(tools, 'a'), join(tools, 'b')]
    mkdirSync(join(first, 'acr-installed.exe'), { recursive: true })
    mkdirSync(second)
    writeFileSync(join(second, 'acr-installed.exe'), '')
    process.env.PATH = `${first}${delimiter}"${second}"${delimiter}${process.env.PATH}`
    expect(findTool('acr-installed', project)).toBe(join(second, 'acr-installed.exe'))
  })

  // An MCP server stays up and reviews one project after another.
  it('decides again for another project and for a changed PATH', () => {
    const [one, two] = [join(tools, 'one'), join(tools, 'two')]
    mkdirSync(one)
    mkdirSync(two)
    process.env.PATH = [one, two].join(delimiter)
    expect(toolEnv(one).PATH).toBe(two)
    expect(toolEnv(two).PATH).toBe(one)
    process.env.PATH = [two, project].join(delimiter)
    expect(toolEnv(two).PATH).toBe(project)
  })

  // The right program loads the project's files if one of these leads there. The tools run in the project,
  // so an empty entry does too, and a stray separator is enough for one.
  it.each(['LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH', 'PYTHONPATH', 'NODE_PATH'])(
    'passes on only the folders outside the project in %s',
    (name) => {
      process.env[name] = [tools, '', '.', join(project, 'lib')].join(delimiter)
      expect(toolEnv(project)[name]).toBe(tools)
      process.env[name] = ['', project].join(delimiter)
      expect(toolEnv(project)).not.toHaveProperty(name)
    }
  )

  // The second run pretends to be Windows elsewhere, like the test above.
  it.each(onWindows ? ['win32' as const] : ['linux' as const, 'win32' as const])(
    'keeps one PATH variable, in order (%s)',
    (os) => {
      vi.spyOn(process, 'platform', 'get').mockReturnValue(os)
      const [first, second] = [join(tools, 'a'), join(tools, 'b')]
      mkdirSync(first)
      mkdirSync(second)
      delete process.env.PATH
      // How Windows itself spells it. There the two are one variable.
      process.env[onWindows ? 'Path' : 'PATH'] = [second, '.', project, '', first].join(delimiter)
      const env = toolEnv(project)
      expect(Object.keys(env).filter((name) => name.toUpperCase() === 'PATH')).toEqual(['PATH'])
      expect(env.PATH).toBe([second, first].join(delimiter))
      // For what the tools start themselves.
      if (os === 'win32') expect(env.NoDefaultCurrentDirectoryInExePath).toBe('1')
    }
  )
})

// The protection covers only what goes through runTool and runGit.
it('starts programs from shell.ts only', () => {
  const src = join(__dirname, '../../src')
  const files = readdirSync(src, { recursive: true, encoding: 'utf-8' })
    .filter((file) => file.endsWith('.ts'))
    .filter((file) => /['"](node:)?child_process['"]/.test(readFileSync(join(src, file), 'utf-8')))
  expect(files).toEqual([join('utils', 'shell.ts')])
})
