import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { readOwnText, splitSections } from './diffSplit.js'

export interface IgnorePatterns {
  excludes: string[] // patterns — file is removed from diff if it matches
  includes: string[] // negation patterns (! prefix stripped) — overrides excludes
}

/** Load patterns from a .aiignore file and any extra paths passed by the caller. */
export function loadIgnorePatterns(projectPath: string, extraPaths: string[] = []): IgnorePatterns {
  const excludes: string[] = [...extraPaths]
  const includes: string[] = []

  const ignorePath = join(projectPath, '.aiignore')
  if (existsSync(ignorePath)) {
    const lines = readFileSync(ignorePath, 'utf-8').split('\n')
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      if (trimmed.startsWith('!')) {
        includes.push(trimmed.slice(1)) // strip the ! prefix
      } else {
        excludes.push(trimmed)
      }
    }
  }
  return { excludes, includes }
}

/**
 * Filter a git diff string, removing the text of files that match any
 * exclude pattern, unless they also match a negation (include) pattern.
 * Returns the filtered diff. Text that is not proven to belong to such a file stays (see readOwnText).
 */
export function filterDiff(diff: string, patterns: IgnorePatterns | string[]): string {
  // Backward compat: accept raw string[] (treated as excludes only)
  const { excludes, includes } = Array.isArray(patterns)
    ? { excludes: patterns, includes: [] }
    : patterns

  if (excludes.length === 0) return diff

  return splitSections(diff)
    .map((section) => {
      const own = readOwnText(section)
      if (!own) return section
      // Keep if explicitly included (negation wins)
      if (includes.some((p) => own.names.some((name) => matchPattern(name, p)))) return section
      // Remove if excluded. A rename has two names and is removed only if both are excluded: moving a
      // reviewed file to an excluded path takes it out of the code, and that must stay visible.
      const isExcluded = own.names.every((name) => excludes.some((p) => matchPattern(name, p)))
      return isExcluded ? own.rest : section
    })
    .join('')
}

export function matchPattern(filePath: string, pattern: string): boolean {
  const isDir = pattern.endsWith('/')
  const normalised = isDir ? pattern.slice(0, -1) : pattern
  const hasSlash = normalised.includes('/')

  // Convert gitignore glob to regex
  const regexStr = normalised
    .replace(/[.+^${}()|[\]\\]/g, '\\$&') // escape regex special chars
    // `**/` (double-star immediately followed by a slash) means "zero or more directories,
    // including none" per the gitignore spec -- e.g. `**/*.md` must match a root-level README.md,
    // not just docs/README.md. Handled as its own placeholder BEFORE the generic `**` substitution
    // below (which would otherwise leave the following `/` as a literal, non-optional character,
    // making a root-level match impossible even though `.*` itself can match an empty string).
    .replace(/\*\*\//g, '\x01') // placeholder for "**/ " (zero-or-more-dirs-or-none)
    .replace(/\*\*/g, '\x00') // placeholder for ** not followed by / (still "anything")
    .replace(/\*/g, '[^/]*') // * = non-slash run
    .replace(/\?/g, '[^/]') // ? = one non-slash char
    // eslint-disable-next-line no-control-regex
    .replace(/\x01/g, '(?:.*/)?') // **/ = zero or more directories, optionally including none
    // eslint-disable-next-line no-control-regex
    .replace(/\x00/g, '.*') // ** = anything

  const suffix = isDir ? '(/.*)?$' : '$'

  if (hasSlash) {
    // Anchored to repo root (strip leading slash if present)
    return new RegExp(`^/?${regexStr}${suffix}`).test(filePath)
  } else {
    // Match against any path component
    return new RegExp(`(^|/)${regexStr}(/|$)`).test(filePath)
  }
}
