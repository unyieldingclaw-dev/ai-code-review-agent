import { describe, it, expect } from 'vitest'
import {
  evaluatePolicy,
  extractChangedFiles,
  extractTouchedPaths,
} from '../../src/core/policyFilter.js'
import { DEFAULT_CONFIG } from '../../src/core/config.js'

describe('extractChangedFiles', () => {
  it('extracts file paths from unified diff', () => {
    const diff = `diff --git a/src/api.ts b/src/api.ts\n--- a/src/api.ts\n+++ b/src/api.ts\n@@ -1 +1 @@\n-old\n+new\n`
    expect(extractChangedFiles(diff)).toEqual(['src/api.ts'])
  })

  it('returns empty array for empty diff', () => {
    expect(extractChangedFiles('')).toEqual([])
  })

  it('deduplicates multiple hunks in same file', () => {
    const diff = `+++ b/src/a.ts\n+++ b/src/a.ts\n`
    expect(extractChangedFiles(diff)).toEqual(['src/a.ts'])
  })

  it('ignores header-like lines inside a hunk', () => {
    const diff =
      'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n' +
      '--- a/o.md\n+++ b/n.md\n'
    expect(extractChangedFiles(diff)).toEqual(['src/a.ts'])
  })

  it('reads a name with a space without the tab git adds', () => {
    const diff = 'diff --git a/a b.ts b/a b.ts\n--- a/a b.ts\t\n+++ b/a b.ts\t\n@@ -1 +1 @@\n'
    expect(extractChangedFiles(diff)).toEqual(['a b.ts'])
  })

  it('never lists a path that would take a tool out of the project', () => {
    const paths = ['../x.js', 'a/../../x.js', '/etc/x', '//host/share/x.js', '..\\x.js']
    if (process.platform === 'win32') paths.push('C:/x.js')
    for (const path of paths) {
      const diff = `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n`
      expect(extractChangedFiles(diff)).toEqual([])
      expect(extractTouchedPaths(diff).paths).toContain(path)
    }
    expect(extractChangedFiles('--- a/a..b/c.js\n+++ b/a..b/c.js\n')).toEqual(['a..b/c.js'])
    // Outside Windows a colon is an ordinary character.
    const colon = process.platform === 'win32' ? [] : ['a:keys.js']
    expect(extractChangedFiles('--- a/a:keys.js\n+++ b/a:keys.js\n')).toEqual(colon)
  })

  // Guard: a plain unified diff has no `diff` line; it is read as before.
  it('still reads every file of a plain unified diff', () => {
    const plain =
      '--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b\n--- a/y.ts\n+++ b/y.ts\n@@ -1 +1 @@\n'
    expect(extractChangedFiles(plain)).toEqual(['x.ts', 'y.ts'])
  })
})

describe('extractTouchedPaths', () => {
  const section = (first: string, ...rest: string[]) =>
    [`diff --git ${first}`, ...rest, ''].join('\n')

  // `complete`: every part is proven to belong to a named file.
  it('lists deleted, renamed, binary and mode-only files as well', () => {
    const diff =
      section('a/m.ts b/m.ts', '--- a/m.ts', '+++ b/m.ts', '@@ -1 +1 @@') +
      section(
        'a/d.ts b/d.ts',
        'deleted file mode 100644',
        '--- a/d.ts',
        '+++ /dev/null',
        '@@ -1 +0,0 @@'
      ) +
      section('a/o.ts b/n.ts', 'similarity index 100%', 'rename from o.ts', 'rename to n.ts') +
      section('a/i.png b/i.png', 'index 1..2 100644', 'Binary files a/i.png and b/i.png differ') +
      section('a/x.sh b/x.sh', 'old mode 100644', 'new mode 100755')
    expect(extractTouchedPaths(diff)).toEqual({
      paths: ['m.ts', 'd.ts', 'o.ts', 'n.ts', 'i.png', 'x.sh'],
      complete: true,
    })
    expect(extractChangedFiles(diff)).toEqual(['m.ts'])
  })

  it('is not complete when a name could not be read or stays quoted', () => {
    const md = section('a/n.md b/n.md', '--- a/n.md', '+++ b/n.md', '@@ -1 +1 @@')
    expect(extractTouchedPaths(md + section('src/a.ts src/a.ts', '+++ src/a.ts'))).toEqual({
      paths: ['n.md'],
      complete: false,
    })
    expect(extractTouchedPaths(md + section('"a/t\\tb.md" "b/t\\tb.md"', 'old mode 1'))).toEqual({
      paths: ['n.md', 't\\tb.md'],
      complete: false,
    })
    expect(extractTouchedPaths('')).toEqual({ paths: [], complete: true })
  })

  it('reads every name of a plain unified diff, but proves nothing about it', () => {
    const file = (from: string, to: string) => `--- ${from}\n+++ ${to}\n@@ -1 +1 @@\n-x\n+y\n`
    const md = file('a/n.md', 'b/n.md')
    expect(extractTouchedPaths(md + file('/dev/null', 'b/o.md'))).toEqual({
      paths: ['n.md', 'o.md'],
      complete: false,
    })
    // A deletion and a rename: both names are listed.
    for (const [to, paths] of [
      ['/dev/null', ['n.md', 'src/a.ts']],
      ['b/o.md', ['n.md', 'src/a.ts', 'o.md']],
    ] as const) {
      expect(extractTouchedPaths(md + file('a/src/a.ts', to))).toEqual({ paths, complete: false })
    }
  })

  it('reads the names of a plain unified diff as git does', () => {
    const file = (name: string, end: string) =>
      `--- a/${name}${end}\n+++ b/${name}${end}\n@@ -1 +1 @@\n-x\n+y\n`
    for (const [diff, name] of [
      [file('a b.ts', '\t'), 'a b.ts'],
      [file('x.ts', '').replace(/\n/g, '\r\n'), 'x.ts'],
      [file('x.ts', '\t2026-12-22 10:00:00'), 'x.ts'],
      [file('x.ts', '\t.md'), 'x.ts'],
    ]) {
      expect(extractTouchedPaths(diff).paths).toEqual([name])
      expect(extractChangedFiles(diff)).toEqual([name])
    }
  })
})

describe('evaluatePolicy', () => {
  const agents = ['security', 'license', 'design'] as const
  const diffOf = (files: string[]) =>
    files
      .map((f) => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@ -1 +1 @@\n-x\n+y\n`)
      .join('')

  it('allows all agents when no agentPolicy configured', () => {
    const { allowed, policy } = evaluatePolicy([...agents], diffOf(['src/api.ts']), DEFAULT_CONFIG)
    expect(allowed).toEqual([...agents])
    expect(policy.agentsSkipped).toHaveLength(0)
  })

  it('skips agent when no changed files match include patterns', () => {
    const config = {
      ...DEFAULT_CONFIG,
      agentPolicy: { license: { include: ['package.json', 'package-lock.json'] } },
    }
    const { allowed, policy } = evaluatePolicy([...agents], diffOf(['src/api.ts']), config)
    expect(allowed).not.toContain('license')
    expect(policy.agentsSkipped).toContain('license')
    expect(policy.reason.license).toMatch(/include/)
  })

  it('keeps agent when at least one changed file matches include', () => {
    const config = {
      ...DEFAULT_CONFIG,
      agentPolicy: { license: { include: ['package.json'] } },
    }
    const { allowed } = evaluatePolicy([...agents], diffOf(['package.json', 'src/api.ts']), config)
    expect(allowed).toContain('license')
  })

  it('skips agent when ALL changed files match exclude patterns', () => {
    const config = {
      ...DEFAULT_CONFIG,
      agentPolicy: { security: { exclude: ['docs/**'] } },
    }
    const { allowed, policy } = evaluatePolicy(
      [...agents],
      diffOf(['docs/README.md', 'docs/guide.md']),
      config
    )
    expect(allowed).not.toContain('security')
    expect(policy.agentsSkipped).toContain('security')
  })

  it('keeps agent when only SOME changed files match exclude', () => {
    const config = {
      ...DEFAULT_CONFIG,
      agentPolicy: { security: { exclude: ['docs/**'] } },
    }
    const { allowed } = evaluatePolicy(
      [...agents],
      diffOf(['docs/README.md', 'src/api.ts']),
      config
    )
    expect(allowed).toContain('security')
  })

  it('allows all agents when the diff is empty (nothing to filter on)', () => {
    const config = {
      ...DEFAULT_CONFIG,
      agentPolicy: { license: { include: ['package.json'] }, security: { exclude: ['**/*.md'] } },
    }
    expect(evaluatePolicy([...agents], '', config).allowed).toEqual([...agents])
  })

  it('never skips an agent because of text that belongs to no file', () => {
    const rules = [{ exclude: ['docs/**'] }, { include: ['package.json'] }]
    for (const rule of rules) {
      const config = { ...DEFAULT_CONFIG, agentPolicy: { security: rule } }
      const docs = diffOf(['docs/README.md'])
      expect(evaluatePolicy(['security'], docs, config).allowed).toEqual([])
      expect(evaluatePolicy(['security'], docs + 'Only in a: x.ts\n', config).allowed).toEqual([
        'security',
      ])
    }
  })
})
