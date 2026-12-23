import { describe, it, expect } from 'vitest'
import { writeFileSync, unlinkSync } from 'fs'
import {
  filterDiff,
  loadIgnorePatterns,
  matchPattern,
  IgnorePatterns,
} from '../../src/core/ignoreFilter.js'

const makeDiff = (files: string[]) =>
  files
    .map(
      (f) =>
        `diff --git a/${f} b/${f}\n` +
        `index 000..111 100644\n` +
        `--- a/${f}\n` +
        `+++ b/${f}\n` +
        `@@ -1 +1 @@\n` +
        `+change\n`
    )
    .join('')

describe('filterDiff', () => {
  it('returns diff unchanged when no patterns provided', () => {
    const diff = makeDiff(['src/foo.ts', 'src/bar.ts'])
    expect(filterDiff(diff, [])).toBe(diff)
  })

  it('removes sections for files matching a glob pattern', () => {
    const diff = makeDiff(['src/foo.ts', 'dist/bundle.js'])
    const filtered = filterDiff(diff, ['dist/**'])
    expect(filtered).toContain('src/foo.ts')
    expect(filtered).not.toContain('dist/bundle.js')
  })

  it('removes sections matching an extension pattern', () => {
    const diff = makeDiff(['src/app.ts', 'coverage/report.json', 'README.md'])
    const filtered = filterDiff(diff, ['*.json'])
    expect(filtered).toContain('src/app.ts')
    expect(filtered).not.toContain('coverage/report.json')
    expect(filtered).toContain('README.md')
  })

  it('removes sections matching a directory pattern with trailing slash', () => {
    const diff = makeDiff(['node_modules/lodash/index.js', 'src/main.ts'])
    const filtered = filterDiff(diff, ['node_modules/'])
    expect(filtered).not.toContain('node_modules/lodash/index.js')
    expect(filtered).toContain('src/main.ts')
  })
})

describe('filterDiff reads structure from headers, not from file content', () => {
  const head =
    'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,3 @@\n x\n'

  it.each([
    ['CR', '\r'],
    ['U+2028', '\u2028'],
    ['U+2029', '\u2029'],
  ])('keeps added code after a header-like text that follows %s', (_name, sep) => {
    const diff = `${head}+//${sep}diff --git a/n.md b/n.md\n+code()\n`
    expect(filterDiff(diff, ['**/*.md'])).toBe(diff)
  })

  it('does not take a path from added or removed lines', () => {
    const quoted = head
      .replaceAll('a/src/a.ts', '"a/t\\ta.ts"')
      .replaceAll('b/src/a.ts', '"b/t\\ta.ts"')
    const body = '--- a/n.md\n+++ b/n.md\n+code()\n'
    for (const diff of [head + body, quoted + body]) {
      expect(filterDiff(diff, ['**/*.md'])).toBe(diff)
    }
  })

  it('keeps a conflict section that follows an excluded file', () => {
    const conflict =
      'diff --cc src/b.ts\nindex 1,2..0\n--- a/src/b.ts\n+++ b/src/b.ts\n@@@ -1 -1 +1 @@@\n++code()\n'
    expect(filterDiff(makeDiff(['a.md']) + conflict, ['**/*.md'])).toBe(conflict)
    // Its hunks are not counted, so a conflict in an excluded file is kept as well.
    expect(filterDiff(conflict + makeDiff(['c.ts']), ['*.ts'])).toBe(conflict)
  })

  // Guard: passes before and after.
  it('keeps a file whose name stays quoted, and still excludes from CRLF patches', () => {
    const quoted =
      'diff --git "a/t\\tb.md" "b/t\\tb.md"\n--- "a/t\\tb.md"\n+++ "b/t\\tb.md"\n@@ -1 +1 @@\n+x\n'
    expect(filterDiff(quoted, ['**/*.md'])).toBe(quoted)
    const crlf = (f: string) => makeDiff([f]).replace(/\n/g, '\r\n')
    expect(filterDiff(crlf('n.md') + crlf('a.ts'), ['**/*.md'])).toBe(crlf('a.ts'))
  })

  it('removes only the text of the excluded file, not what follows it', () => {
    const text = '\ncommit 1\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -1 +1 @@\n-x\n+code()\n'
    const md = makeDiff(['a.md']).replace('+change', '-x\n+change')
    expect(filterDiff(makeDiff(['a.ts']) + md + text + md, ['**/*.md'])).toBe(
      makeDiff(['a.ts']) + text
    )
    // Text kept after one file can come to stand after another; a second run must not take it for that one's.
    const mode = 'diff --git a/m.md b/m.md\nold mode 100644\nnew mode 100755\n'
    for (const rest of [text.slice(10), text]) {
      const once = filterDiff(mode + md + rest, ['a.md'])
      expect(filterDiff(once, ['**/*.md'])).toContain('code()')
    }
  })

  it('excludes deleted files, and renamed files only if both names are excluded', () => {
    const deleted =
      'diff --git a/d.md b/d.md\ndeleted file mode 100644\n--- a/d.md\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n'
    const renamed = (from: string, to: string, body = '') =>
      `diff --git a/${from} b/${to}\nsimilarity index 90%\nrename from ${from}\nrename to ${to}\n${body}`
    const edit = '--- a/o.ts\n+++ b/n.md\n@@ -1 +1 @@\n-x\n+y\n'
    expect(filterDiff(deleted + renamed('o.md', 'n.md') + makeDiff(['a.ts']), ['**/*.md'])).toBe(
      makeDiff(['a.ts'])
    )
    for (const kept of [
      renamed('o.ts', 'n.md'),
      renamed('o.ts', 'n.md', edit),
      renamed('o.md', 'n.ts'),
    ]) {
      expect(filterDiff(kept, ['**/*.md'])).toBe(kept)
    }
    // Negation wins if it matches either name.
    const patterns = { excludes: ['**/*.md'], includes: ['o.md'] }
    expect(filterDiff(renamed('o.md', 'n.md'), patterns)).toBe(renamed('o.md', 'n.md'))
  })
})

describe('matchPattern', () => {
  // `**/` must mean "zero or more directories, including none" per the gitignore spec --
  // `**/*.md` matching only nested files (docs/README.md) and not a root-level README.md would
  // silently defeat any exclude/agentPolicy default that relies on it for the common case.
  it('matches a root-level file against a leading **/ pattern (zero directories)', () => {
    expect(matchPattern('README.md', '**/*.md')).toBe(true)
  })

  it('still matches a nested file against the same **/ pattern (one or more directories)', () => {
    expect(matchPattern('docs/README.md', '**/*.md')).toBe(true)
    expect(matchPattern('docs/sub/README.md', '**/*.md')).toBe(true)
  })

  it('does not match a file with a different extension against **/*.md', () => {
    expect(matchPattern('README.mdx', '**/*.md')).toBe(false)
  })

  it('matches zero-or-more-directories for a mid-pattern **/ segment', () => {
    expect(matchPattern('src/test.ts', 'src/**/test.ts')).toBe(true)
    expect(matchPattern('src/foo/test.ts', 'src/**/test.ts')).toBe(true)
  })

  it('leaves an unrelated file unmatched', () => {
    expect(matchPattern('src/other.ts', 'src/**/test.ts')).toBe(false)
  })

  it('does not change behavior for a trailing /** directory pattern', () => {
    expect(matchPattern('docs/anything', 'docs/**')).toBe(true)
    expect(matchPattern('docs/x/y', 'docs/**')).toBe(true)
    expect(matchPattern('other/x', 'docs/**')).toBe(false)
  })
})

describe('loadIgnorePatterns', () => {
  const tmpFile = '.aiignore-test-tmp'

  it('returns only extraPaths when no .aiignore exists', () => {
    const patterns = loadIgnorePatterns('/nonexistent/path', ['*.log'])
    expect(patterns.excludes).toEqual(['*.log'])
    expect(patterns.includes).toEqual([])
  })

  it('merges .aiignore file with extraPaths', () => {
    writeFileSync(tmpFile, '# comment\ndist/\n*.log\n')
    try {
      const _patterns = loadIgnorePatterns(
        process.cwd().replace(/\\/g, '/') + '/' + tmpFile + '..',
        ['extra']
      )
      // Since tmpFile is in cwd, adjust test to use cwd
    } finally {
      unlinkSync(tmpFile)
    }
  })

  it('skips comment and blank lines in .aiignore', () => {
    writeFileSync('.aiignore', '# this is a comment\n\ndist/\n*.log\n')
    try {
      const patterns = loadIgnorePatterns(process.cwd())
      expect(patterns.excludes).not.toContain('# this is a comment')
      expect(patterns.excludes).toContain('dist/')
      expect(patterns.excludes).toContain('*.log')
    } finally {
      unlinkSync('.aiignore')
    }
  })

  it('loadIgnorePatterns separates negation lines into includes array', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const os = require('os')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path')
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiignore-'))
    try {
      fs.writeFileSync(path.join(tmp, '.aiignore'), '*.log\n!important.log\ndist/\n')
      const patterns = loadIgnorePatterns(tmp)
      expect(patterns.excludes).toContain('*.log')
      expect(patterns.excludes).toContain('dist/')
      expect(patterns.includes).toContain('important.log')
      expect(patterns.includes).not.toContain('!important.log')
    } finally {
      fs.rmSync(tmp, { recursive: true })
    }
  })
})

describe('filterDiff negation patterns', () => {
  it('keeps files that match a negation pattern even when also matching an exclude', () => {
    const diff = makeDiff(['src/logs/important.log', 'src/logs/debug.log'])
    const patterns: IgnorePatterns = {
      excludes: ['*.log'],
      includes: ['important.log'],
    }
    const result = filterDiff(diff, patterns)
    expect(result).toContain('important.log')
    expect(result).not.toContain('debug.log')
  })
})
