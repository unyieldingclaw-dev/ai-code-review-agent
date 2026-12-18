// src/utils/toolPath.ts
// Which program file runs when ACR starts git, gitleaks, npm or lizard: one from the user's PATH, and
// never one from the project under review.
//
// WHY ACR looks for the file itself: on Windows, Node looks for a bare name in the working directory
// before PATH, and that is usually the project. Windows has an environment variable against this, but
// Node 20 ignores it, and newer versions only see it if it was set for ACR's own process. npm's `which`
// looks in the working directory first as well.

import { existsSync, lstatSync, realpathSync } from 'fs'
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'path'

// Where a path leads if it is, or goes through, a link. Throws if that cannot be found out.
function follow(path: string): string {
  try {
    return realpathSync.native(path)
  } catch (err) {
    // Windows cannot answer this for some virtual drives, such as a RAM disk. The slower way can. Not
    // elsewhere: it drops `link/..` as text, and other systems than Windows follow the link first.
    if (process.platform !== 'win32') throw err
    return realpathSync(path)
  }
}

// The path itself and where it leads, or empty if that is unknown. A network folder is not followed: one
// that cannot be reached takes about 20 seconds to answer, and this runs for every program started.
function bothPaths(path: string): string[] {
  const full = resolve(path)
  if (/^\\\\[^?.]/.test(full)) return [full]
  try {
    return [full, follow(path)]
  } catch {
    return []
  }
}

function isInside(dir: string, project: string): boolean {
  const path = relative(project, dir)
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)
}

// The repository a folder is in, or the folder itself if it is in none. The project can be a subfolder, and
// then the rest of its repository is under review no less.
function repositoryOf(dir: string): string {
  for (let root = dir; ; root = dirname(root)) {
    if (existsSync(join(root, '.git'))) return root
    if (root === dirname(root)) return dir
  }
}

// The folders of a search path that are outside the project.
//
// WHY an entry inside the project is left out even though the user has it: npm and npx add the project's
// node_modules/.bin to PATH by themselves. A relative or empty entry means "in the working directory".
//
// Not remembered between calls, because the project can change what is at an entry: an MCP server runs
// for days.
function outside(searchPath: string | undefined, projectPath: string): string[] {
  const projects = [resolve(projectPath), ...bothPaths(projectPath)].map(repositoryOf)
  return (searchPath ?? '')
    .split(delimiter)
    .map((dir) => (process.platform === 'win32' ? dir.replaceAll('"', '') : dir))
    .filter((dir) => {
      if (!isAbsolute(dir)) return false
      const paths = bothPaths(dir)
      return (
        paths.length > 0 &&
        !paths.some((path) => projects.some((project) => isInside(path, project)))
      )
    })
}

function isProgram(path: string): boolean {
  try {
    return !lstatSync(path).isDirectory()
  } catch {
    return false
  }
}

/**
 * What to give to `spawn` for this name: on Windows the program's file, or undefined if it is not on
 * PATH. Elsewhere the name as it is, because there the system searches only the PATH it is given, so
 * always pass `toolEnv()` as well.
 *
 * The default extensions are the ones that start without a shell.
 */
export function findTool(
  name: string,
  projectPath: string,
  extensions = ['.com', '.exe']
): string | undefined {
  if (process.platform !== 'win32' || isAbsolute(name)) return name
  return outside(process.env.PATH, projectPath)
    .flatMap((dir) => extensions.map((extension) => join(dir, name + extension)))
    .find(isProgram)
}

// Where the system, Python (lizard) and Node (npm) look for code that a program loads.
const LIBRARY_PATHS = /^(LD_LIBRARY_PATH|DYLD_\w*PATH|PYTHONPATH|NODE_PATH)$/i

/** The user's environment, without the entries of its search paths that lead into the project. */
export function toolEnv(projectPath: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [name, value] of Object.entries(process.env)) {
    // Windows ignores case in these names, but an object can hold two spellings of PATH, and Node then
    // passes on whichever sorts first.
    if (process.platform === 'win32' && /^path$/i.test(name)) continue
    const dirs = LIBRARY_PATHS.test(name) ? outside(value, projectPath) : undefined
    // Left out when empty, because that can mean the working directory as well.
    if (dirs?.length !== 0) env[name] = dirs?.join(delimiter) ?? value
  }
  env.PATH = outside(process.env.PATH, projectPath).join(delimiter)
  if (process.platform === 'win32') {
    // For whatever the tools start themselves.
    env.NoDefaultCurrentDirectoryInExePath = '1'
  } else {
    // An empty PATH would mean the working directory. This is Node's own default.
    env.PATH ||= '/usr/bin:/bin'
  }
  return env
}
