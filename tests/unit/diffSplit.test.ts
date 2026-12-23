import { describe, it, expect } from 'vitest'
import {
  hasContent,
  normalizeHeaders,
  readNames,
  readOwnText,
  splitSections,
} from '../../src/core/diffSplit.js'

const TEXT =
  'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-x\n+y\n'

describe('splitSections', () => {
  it('starts a section only at the start of a "\\n"-terminated line', () => {
    for (const sep of ['\r', '\u2028', '\u2029']) {
      const diff = TEXT + `+//${sep}diff --git a/n.md b/n.md\n+code()\n`
      expect(splitSections(diff)).toEqual([diff])
    }
    expect(splitSections(TEXT + TEXT)).toEqual([TEXT, TEXT])
  })

  it('gives conflict sections their own section', () => {
    const cc =
      'diff --cc src/b.ts\nindex 1,2..0\n--- a/src/b.ts\n+++ b/src/b.ts\n@@@ -1 -1 +1 @@@\n'
    const combined = cc.replace('--cc', '--combined')
    expect(splitSections(TEXT + cc + combined)).toEqual([TEXT, cc, combined])
  })

  it('does not take a sentence about a submodule for a change', () => {
    const text = 'Submodule bump for release\n\n--- a/x.ts\n+++ b/x.ts\n'
    expect(splitSections(TEXT + text)).toHaveLength(1)
    for (const line of [
      'x contains modified content',
      'x 5dde120..a37a161:',
      'x 0..a37a161 (new)',
    ]) {
      expect(splitSections(`${TEXT}Submodule ${line}\n`)).toHaveLength(2)
    }
  })

  it('gives changes that git reports without a `diff` line their own section', () => {
    const submodule = 'Submodule vendor 5dde120...a37a161 (commits not present)\n'
    const unmerged = '* Unmerged path src/x.ts\n'
    expect(splitSections(TEXT + submodule + unmerged + TEXT)).toEqual([
      TEXT,
      submodule,
      unmerged,
      TEXT,
    ])
  })

  it('loses no byte, whatever comes before, between or after the sections', () => {
    const packet = `From: x\n\n${TEXT}\ncommit abc\n${TEXT.replace(/\n/g, '\r\n')}tail`
    expect(splitSections(packet).join('')).toBe(packet)
    expect(splitSections('')).toEqual([''])
  })
})

// Which files a part may be about. Generous: an extra name only keeps a finding or scans one more file.
describe('readNames', () => {
  const read = (...lines: string[]) => readNames(lines.join('\n') + '\n')
  const PLAIN = '--- a/x.ts\n+++ b/y.ts\n@@ -1 +1 @@\n-x\n+y\n'

  it('reads a change, an addition, a deletion, a rename and a mode change', () => {
    expect(readNames(TEXT)).toEqual({ touched: ['src/a.ts'], patched: ['src/a.ts'] })
    expect(
      read('diff --git a/n.ts b/n.ts', 'new file mode 100644', '--- /dev/null', '+++ b/n.ts')
    ).toEqual({ touched: ['n.ts'], patched: ['n.ts'] })
    expect(
      read('diff --git a/d.ts b/d.ts', 'deleted file mode 100644', '--- a/d.ts', '+++ /dev/null')
    ).toEqual({ touched: ['d.ts'], patched: [] })
    expect(read('diff --git a/o.ts b/n.ts', 'rename from o.ts', 'rename to n.ts')).toEqual({
      touched: ['o.ts', 'n.ts'],
      patched: [],
    })
    expect(read('diff --git a/x y b/x y', 'old mode 100644', 'new mode 100755').touched).toEqual([
      'x y',
    ])
  })

  it('drops the tab git adds after a name with a space, and a CR from a CRLF patch', () => {
    const spaced = TEXT.replace(/((?:---|\+\+\+) .*)/g, '$1\t').replaceAll('a.ts', 'a b.ts')
    for (const text of [spaced, spaced.replace(/\n/g, '\r\n')]) {
      expect(readNames(text)).toEqual({ touched: ['src/a b.ts'], patched: ['src/a b.ts'] })
    }
  })

  it('does not take a sentence after the header for a rename', () => {
    expect(read('diff --git a/m.ts b/m.ts', 'old mode 1', '', 'rename to n.md').touched).toEqual([
      'm.ts',
    ])
  })

  // git takes the file from these lines, so the section may be about another file than its first line says.
  it.each([
    ['file lines', ['--- a/x.ts', '+++ b/x.ts']],
    ['rename lines', ['rename from x.ts', 'rename to y.ts']],
    ['rename lines in their old form', ['rename old x.ts', 'rename new y.ts']],
    ['a file name that ends at a tab', ['--- a/x.ts\tb.md', '+++ b/x.ts\tb.md']],
    ['a file name that ends at a CR', ['--- a/x.ts\r.md', '+++ b/x.ts\r.md']],
  ])('names the other file as well with contradicting %s', (_what, lines) => {
    expect(read('diff --git a/n.md b/m.md', ...lines).touched).toContain('x.ts')
  })

  it('names a file that is patched after this one without a `diff` line', () => {
    for (const gap of ['', '\n', 'text\n', '\\ No newline at end of file\n']) {
      for (const text of [TEXT + gap + PLAIN, (TEXT + gap + PLAIN).replace(/\n/g, '\r\n')]) {
        expect(readNames(text)).toEqual({
          touched: ['src/a.ts', 'x.ts', 'y.ts'],
          patched: ['src/a.ts', 'y.ts'],
        })
      }
    }
  })

  it('skips the content of a hunk only after both file lines and only if its counts add up', () => {
    for (const text of [
      `text\n@@ -1,99 +1,99 @@\n\n${PLAIN}`, // no file lines before it
      `text\n@@ -1,2 +1,2 @@\n\n${PLAIN}`, // the same, and it ends exactly at the next hunk
      `+++ /dev/null\n@@ -1,2 +1,2 @@\n\n${PLAIN}`, // only one of the two lines
      `@@ -1,9 +1,9 @@\n c\n${PLAIN}`, // claims more than it holds
    ]) {
      expect(readNames(TEXT + text).touched).toEqual(['src/a.ts', 'x.ts', 'y.ts'])
      expect(readNames(text).touched).toEqual(['x.ts', 'y.ts'])
    }
  })

  it('does not take changed lines of a hunk for file names', () => {
    const content = '--- a/no.ts\n+++ b/no.ts\n'
    const hunks = `@@ -1,3 +1,3 @@ f()\n c\n${content}\n@@ -9 +9 @@\n${content}`
    const noNewline = '@@ -1 +1 @@\n-x\n\\ No newline at end of file\n+++ b/no.ts\n'
    for (const text of [hunks, noNewline]) {
      expect(readNames(TEXT + text).touched).toEqual(['src/a.ts'])
      expect(readNames(PLAIN + text).touched).toEqual(['x.ts', 'y.ts'])
    }
  })

  // A changed line can hold these characters; cut there, it would end the count too early.
  it('ends a line of a hunk only at "\\n"', () => {
    for (const sep of ['\r', '\u2028', '\u2029']) {
      const hunk = `@@ -1 +1,2 @@\n x\n+//${sep}--- a/n.md${sep}+++ b/n.md${sep}@@ -1,9 +1,9 @@\n`
      expect(readNames(TEXT + hunk).touched).toEqual(['src/a.ts'])
    }
  })

  it('reads both forms of a conflict, but no removed line as a deleted file', () => {
    for (const kind of ['cc', 'combined']) {
      const lines = ['--- a/c.ts', '+++ b/c.ts', '@@@ -1,2 -1,2 +1 @@@', '--- a/x.ts', '  y']
      expect(read(`diff --${kind} c.ts`, 'index 1,2..0', ...lines)).toEqual({
        touched: ['c.ts'],
        patched: ['c.ts'],
      })
      expect(read(`diff --${kind} "\\303\\251.ts"`, 'index 1,2..0').touched).toEqual(['é.ts'])
    }
  })

  it('names a submodule and an unmerged file, which have no `diff` line', () => {
    expect(read('Submodule lib/x 5dde120...a37a161 (new)').touched).toEqual(['lib/x'])
    expect(read('Submodule lib/x contains untracked content').touched).toEqual(['lib/x'])
    expect(read('* Unmerged path src/x.ts').touched).toEqual(['src/x.ts'])
  })

  it('does not name the source of a copy, which did not change', () => {
    const lines = ['copy from o.ts', 'copy to c.ts', '--- a/o.ts', '+++ b/c.ts']
    expect(read('diff --git a/o.ts b/c.ts', ...lines).touched).toEqual(['c.ts'])
  })

  it('lists a name that stays quoted in its escaped form, and none without a/ and b/', () => {
    const quoted = ['diff --git "a/t\\tb.md" "b/t\\tb.md"', '--- "a/t\\tb.md"', '+++ "b/t\\tb.md"']
    expect(read(...quoted).touched).toEqual(['t\\tb.md'])
    expect(read('diff --git src/a.ts src/a.ts', '--- src/a.ts', '+++ src/a.ts').touched).toEqual([])
  })
})

// What an exclude rule may remove. Strict: text that is not proven to belong to the file stays.
describe('readOwnText', () => {
  const read = (...lines: string[]) => readOwnText(lines.join('\n') + '\n')
  const HUNK = '@@ -1 +1 @@\n-x\n+y\n'

  it('covers the whole section of an ordinary change', () => {
    const cut = TEXT + '@@ -5,9 +5,9 @@\n c\n' // a hunk that --max-lines cut
    const noNewline = TEXT + '\\ No newline at end of file\n'
    const spaced = TEXT.replaceAll('a.ts', 'a b.ts')
    const tabbed = spaced.replace(/((?:---|\+\+\+) .*)/g, '$1\t')
    for (const text of [TEXT, TEXT + HUNK, cut, noNewline, spaced, tabbed]) {
      for (const form of [text, text.replace(/\n/g, '\r\n'), text.trimEnd()]) {
        expect(readOwnText(form)).toMatchObject({ rest: '' })
      }
    }
    expect(readOwnText(TEXT)?.names).toEqual(['src/a.ts'])
  })

  it.each([
    ['an addition', ['new file mode 100644', 'index 0..1', '--- /dev/null', '+++ b/n.ts']],
    ['a deletion', ['deleted file mode 100644', 'index 1..0', '--- a/n.ts', '+++ /dev/null']],
    ['a mode change', ['old mode 100644', 'new mode 100755']],
    ['a binary file', ['index 1..2 100644', 'Binary files a/n.ts and b/n.ts differ']],
    ['a new binary file', ['index 0..2', 'Binary files /dev/null and b/n.ts differ']],
    [
      'an omitted binary patch',
      ['index 1..2', '[ai-review] binary content not reviewed (9 lines of patch data omitted)'],
    ],
  ])('covers %s', (_what, lines) => {
    expect(read('diff --git a/n.ts b/n.ts', ...lines)).toEqual({ names: ['n.ts'], rest: '' })
  })

  it('covers a binary patch, forward and reverse', () => {
    const block = 'literal 1\nIcmZPo000310RR91\n\n'
    const section = `diff --git a/i.png b/i.png\nindex 1..2 100644\nGIT binary patch\n${block}${block}`
    expect(readOwnText(section)).toEqual({ names: ['i.png'], rest: '' })
    expect(readOwnText(section + 'text\n')?.rest).toBe('text\n')
  })

  it('gives both names of a rename or copy', () => {
    for (const kind of ['rename', 'copy']) {
      const lines = [
        'similarity index 90%',
        `${kind} from o.ts`,
        `${kind} to n b/m.ts`,
        'index 1..2',
      ]
      const edit = ['--- a/o.ts', '+++ b/n b/m.ts', '@@ -1 +1 @@', '-x', '+y']
      for (const all of [lines, [...lines, ...edit]]) {
        expect(read('diff --git a/o.ts b/n b/m.ts', ...all)).toEqual({
          names: ['o.ts', 'n b/m.ts'],
          rest: '',
        })
      }
    }
  })

  it.each([
    ['another patch', '--- a/x.ts\n+++ b/x.ts\n' + HUNK],
    ['a message', '-- \n2.40.0\n\nFrom 1 Mon Sep 17 00:00:00 2001\nSubject: x\n'],
    ['a hunk header in a message', 'text\n@@ -1,9 +1,9 @@\n\ncode()\n'],
    ['a line of `diff -r`', 'Only in a/src: auth.ts\n'],
    ['the binary line of another file', 'Binary files a/x and b/x differ\n'],
    ['an indented patch', '  --- a/x.ts\n  +++ b/x.ts\n'],
    ['a submodule', 'Submodule bump\n'],
    ['an empty line and a commit line', `\ncommit ${'a'.repeat(40)}\n`],
  ])('leaves %s after the change', (_what, text) => {
    expect(readOwnText(TEXT + text)).toEqual({ names: ['src/a.ts'], rest: text })
    const mode = 'diff --git a/m.sh b/m.sh\nold mode 100644\nnew mode 100755\n'
    // Directly after a header, file lines would belong to it, and here they contradict it.
    if (!text.startsWith('---')) expect(readOwnText(mode + text)?.rest).toBe(text)
    else expect(readOwnText(mode + text)).toBeNull()
  })

  it('ends the header at a line that git does not write there', () => {
    for (const line of ['index code()', 'mode x', 'old mode x', 'similarity index code()%']) {
      expect(read('diff --git a/n.md b/n.md', line)?.rest).toBe(line + '\n')
    }
  })

  it.each([
    ['other file lines', ['--- a/x.ts', '+++ b/x.ts']],
    ['another old name', ['--- a/x.ts', '+++ b/n.md']],
    ['another new name', ['--- a/n.md', '+++ b/x.ts']],
    ['only one file line', ['--- a/n.md']],
    ['/dev/null on both sides', ['--- /dev/null', '+++ /dev/null']],
    [
      '/dev/null on both sides and both mode lines',
      ['new file mode 1', 'deleted file mode 1', '--- /dev/null', '+++ /dev/null'],
    ],
    // Without the mode line git takes /dev/null for a file of that name.
    ['/dev/null but no deletion', ['--- a/n.md', '+++ /dev/null']],
    ['/dev/null but no addition', ['--- /dev/null', '+++ b/n.md']],
    ['/dev/null with a mode change', ['old mode 1', 'new mode 2', '--- a/n.md', '+++ /dev/null']],
    ['/dev/null and the wrong mode line', ['new file mode 1', '--- a/n.md', '+++ /dev/null']],
    ['a date', ['--- a/n.md\t2026-12-22', '+++ b/n.md\t2026-12-22']],
    ['two tabs', ['--- a/n.md\t\t', '+++ b/n.md\t\t']],
    ['a CR in a name', ['--- a/n.md\r.ts', '+++ b/n.md\r.ts']],
    ['other rename lines', ['rename from x.ts', 'rename to y.ts']],
    ['old rename lines', ['rename old x.ts', 'rename new y.ts']],
    ['other copy lines', ['copy from x.ts', 'copy to y.ts']],
    ['a second rename', ['rename from n.md', 'rename to n.md', 'rename from x', 'rename to y']],
    ['half a rename', ['rename from n.md']],
    ['a rename to a name with a tab', ['rename from n.md', 'rename to n.md\t.ts']],
    ['a hunk without file lines', ['@@ -1 +1 @@', '-x', '+y']],
    [
      'a hunk that holds another line',
      ['--- a/n.md', '+++ b/n.md', '@@ -1,3 +1,3 @@', '-x', '+y', '@@ -9 +9 @@'],
    ],
    [
      'a hunk that ends beyond one of its counts',
      ['--- a/n.md', '+++ b/n.md', '@@ -1 +1,2 @@', ' x', ' code()'],
    ],
  ])('proves nothing with %s', (_what, lines) => {
    expect(read('diff --git a/n.md b/n.md', ...lines)).toBeNull()
  })

  it('proves nothing without a plain git name', () => {
    for (const name of ['x\r.md', 'x\t.md', 'x\u2028.md', 'd//x.md', 'd\\x.md', 'x".md']) {
      expect(read(`diff --git a/${name} b/${name}`, 'old mode 1', 'new mode 2')).toBeNull()
    }
    for (const first of [
      'diff --git "a/t\\tb.md" "b/t\\tb.md"',
      'diff --git n.md n.md',
      'diff --git a/n.md b/m.md',
      'diff --cc n.md',
      'Submodule n.md 1..2',
      '--- a/n.md',
      'text',
    ]) {
      expect(read(first, 'index 1..2')).toBeNull()
    }
  })
})

describe('hasContent', () => {
  it('disregards only empty lines and the exact commit line of a packet', () => {
    const sha = 'a1'.repeat(20)
    for (const text of ['', '\n', '\r\n', `\ncommit ${sha}\n`, `commit ${sha}\r\n\n`]) {
      expect(hasContent(text)).toBe(false)
    }
    for (const text of [
      'x',
      ' ',
      `commit ${sha} x`,
      ` commit ${sha}`,
      `commit ${sha.slice(1)}`,
      `commit ${sha.toUpperCase()}`,
      `commit ${sha}\rx`,
      `commit ${sha}\u2028x`,
    ]) {
      expect(hasContent(text)).toBe(true)
    }
  })
})

describe('normalizeHeaders', () => {
  const quoted = (name: string) =>
    `diff --git "a/${name}" "b/${name}"\n--- "a/${name}"\n+++ "b/${name}"\n@@ -1 +1 @@\n-x\n+y\n`

  it('decodes the names git quotes, in header lines only', () => {
    const body = '+++ "b/\\303\\251.md"\n+"\\303\\251"\n'
    expect(normalizeHeaders(quoted('\\303\\251.ts') + body)).toBe(
      'diff --git a/é.ts b/é.ts\n--- a/é.ts\n+++ b/é.ts\n@@ -1 +1 @@\n-x\n+y\n' + body
    )
    expect(
      normalizeHeaders(
        'diff --git a/o.ts "b/\\303\\251 n.ts"\nrename from o.ts\nrename to "\\303\\251 n.ts"\n' +
          '--- a/o.ts\n+++ "b/\\303\\251 n.ts"\t\n@@ -1 +1 @@\n'
      )
    ).toBe(
      'diff --git a/o.ts b/é n.ts\nrename from o.ts\nrename to é n.ts\n' +
        '--- a/o.ts\n+++ b/é n.ts\n@@ -1 +1 @@\n'
    )
    expect(normalizeHeaders(`\uFEFF${TEXT.replace(/\n/g, '\r\n')}`)).toBe(
      TEXT.replace(/\n/g, '\r\n').replace(/\r\n(?=index|---|\+\+\+|@@)/g, '\n')
    )
  })

  it('decodes a quoted new name that contains " b/" beside a plain old one', () => {
    const lines = ['diff --git a/o.ts "b/p b/\\303\\251.ts"', 'rename from o.ts', 'rename to ']
    const text = normalizeHeaders(lines.join('\n') + '"p b/\\303\\251.ts"\n')
    expect(text).toBe('diff --git a/o.ts b/p b/é.ts\nrename from o.ts\nrename to p b/é.ts\n')
    expect(readOwnText(text)).toEqual({ names: ['o.ts', 'p b/é.ts'], rest: '' })
  })

  it('removes a byte order mark also where files were joined', () => {
    expect(normalizeHeaders(`\uFEFF${TEXT}\uFEFF${TEXT}`)).toBe(TEXT + TEXT)
  })

  // A decoded line break would add a line to the header, which is what this change prevents.
  it.each([
    ['a control character', 'a\\nb.ts'],
    ['a tab', 'a\\tb.ts'],
    ['U+2028', 'a\\342\\200\\250b.ts'],
    ['invalid UTF-8', 'a\\377b.ts'],
    ['a quotation mark', 'a\\"b.ts'],
    ['a backslash', '..\\\\..\\\\b.ts'],
    ['an invisible character', 'a\\342\\200\\256b.ts'],
    // git does not decode these; it takes the name as it is written, with the quotation marks.
    ['a number above \\377', 'run\\456md'],
    ['an escape git does not know', 'run\\.md'],
    ['a short number', 'run\\56.md'],
  ])('leaves a name with %s quoted', (_what, name) => {
    expect(normalizeHeaders(quoted(name))).toBe(quoted(name))
  })

  it('changes nothing when run twice, and nothing without quoted names', () => {
    const once = normalizeHeaders(quoted('\\303\\251.ts'))
    expect(normalizeHeaders(once)).toBe(once)
    const plain = `text "a"\n${TEXT}`
    expect(normalizeHeaders(plain)).toBe(plain)
  })
})
