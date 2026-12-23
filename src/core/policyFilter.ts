// src/core/policyFilter.ts
// Evaluates per-agent include/exclude glob policies against changed file paths.

import type { AgentName, PolicyResult } from './schema.js'
import type { ReviewConfig } from './config.js'
import { hasContent, readNames, readOwnText, splitSections } from './diffSplit.js'
import { filterDiff, matchPattern } from './ignoreFilter.js'

function matchesAny(files: string[], patterns: string[]): boolean {
  return files.some((f) => patterns.some((p) => matchPattern(f, p)))
}

export function evaluatePolicy(
  agents: AgentName[],
  diff: string,
  config: ReviewConfig
): { allowed: AgentName[]; policy: PolicyResult } {
  const policy: PolicyResult = { agentsSkipped: [], reason: {} }

  if (!config.agentPolicy) return { allowed: agents, policy }
  const touched = extractTouchedPaths(diff)

  const allowed: AgentName[] = []
  for (const agent of agents) {
    const rule = config.agentPolicy[agent]
    if (!rule) {
      allowed.push(agent)
      continue
    }

    // include: agent only runs if at least one changed file matches, or if the list may lack a file
    if (rule.include && rule.include.length > 0) {
      if (
        touched.complete &&
        touched.paths.length > 0 &&
        !matchesAny(touched.paths, rule.include)
      ) {
        policy.agentsSkipped.push(agent)
        policy.reason[agent] =
          `no changed files matched include patterns: ${rule.include.join(', ')}`
        continue
      }
    }

    // exclude: agent is skipped if the rule leaves nothing of the diff to review
    if (rule.exclude && rule.exclude.length > 0) {
      const left = filterDiff(diff, { excludes: rule.exclude, includes: rule.include ?? [] })
      if (left !== diff && !hasContent(left)) {
        policy.agentsSkipped.push(agent)
        policy.reason[agent] =
          `all changed files matched exclude patterns: ${rule.exclude.join(', ')}`
        continue
      }
    }

    allowed.push(agent)
  }

  return { allowed, policy }
}

// With such a path a tool could open a file outside the project: an absolute one, one with `..`, or on
// Windows one with a drive letter or a network share. A backslash separates folders there; elsewhere
// it only marks a name that is still in git's quoted form.
const LEAVES_PROJECT = /^\/|\\|(?:^|\/)\.\.(?:\/|$)/
const leavesProject = (file: string) =>
  LEAVES_PROJECT.test(file) || (process.platform === 'win32' && /^[A-Za-z]:/.test(file))

/** The files with changed text that exist after the change: those a tool can open or a line can cite. */
export function extractChangedFiles(diff: string): string[] {
  const files = splitSections(diff).flatMap((section) => readNames(section).patched)
  return [...new Set(files)].filter((file) => !leavesProject(file))
}

/**
 * Every path the diff touches, with deleted, renamed (old and new name), binary and mode-only files:
 * the names that a finding may give. `complete` is true only if every part of the diff is proven to
 * belong to one of them.
 */
export function extractTouchedPaths(diff: string): { paths: string[]; complete: boolean } {
  const parts = splitSections(diff)
  return {
    paths: [...new Set(parts.flatMap((part) => readNames(part).touched))],
    complete: !parts.some((part) => hasContent(readOwnText(part)?.rest ?? part)),
  }
}
