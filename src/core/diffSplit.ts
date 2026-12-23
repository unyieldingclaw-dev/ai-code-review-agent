// src/core/diffSplit.ts
// Pure diff primitives -- file sections, their paths, and binary payload omission -- with no
// dependencies of its own.
//
// WHY this is its own leaf module rather than living in chunkRunner.ts: callers below
// chunkRunner need it -- claimSupport and evidenceLocation (slicing a diff into per-file
// sections), policyFilter and ignoreFilter (the names in each section) and runner (normalizing
// headers, omitting binary payloads before review) -- as well as chunkRunner itself. chunkRunner is a
// high-level orchestration wrapper whose own header describes it as "built on top of the existing
// review capability", and it value-imports runner (applyIgnoreFilter); having claimSupport -- a
// leaf consumed by orchestrator, which runner consumes -- import from it would produce the cycle
// cli -> runner -> orchestrator -> claimSupport -> chunkRunner -> runner, and nothing in CI guards
// against that (no eslint-plugin-import, no madge check). Keeping these functions in one
// dependency-free place preserves the "one tested implementation" rationale without the
// inversion -- the same anti-drift reasoning filePath.ts's header states.

// What starts a file section. `diff --cc` and `diff --combined` are git's merge-conflict forms;
// `Submodule` and `* Unmerged path` lines are how git reports some changes without a `diff` line;
// readNames takes the name from them, so a form added here needs one there too.
const SECTION_START =
  'diff --(?:git|cc|combined) |\\* Unmerged path |' +
  'Submodule [^\\n]+ (?:[0-9a-f]+\\.\\.\\.?[0-9a-f]+[ :\\n]|contains (?:untracked|modified) content)'
const AT_SECTION = new RegExp(`(?<=\\n)(?=${SECTION_START})`)
const IS_SECTION = new RegExp(`^(?:${SECTION_START})`)

// Splits a diff into its file sections; whatever precedes the first one stays in front, and joining
// the parts gives the diff back.
//
// WHY a lookbehind for "\n" and not `^` with the m flag: that `^` also matches after a lone CR,
// U+2028 and U+2029, which can stand inside a changed line. File content could then start a section
// of its own, and an exclude rule or the finding filters would act on a file that is not there.
export function splitSections(diff: string): string[] {
  return diff.split(AT_SECTION)
}

export const isFileSection = (section: string) => IS_SECTION.test(section)

// The length of a section's header: its first line and the git header lines directly after it (`mode`
// is the form of a conflict, `rename old` and `rename new` are forms git still accepts).
// Whatever comes next is content, or text between the patches of a packet, which
// can follow a rename, a mode change or a binary file without even an empty line.
function headerLength(section: string): number {
  let end = 0
  while (end < section.length) {
    const newline = section.indexOf('\n', end)
    const next = newline < 0 ? section.length : newline + 1
    const line = section.slice(end, next)
    if (end > 0 && !EXTENDED_HEADER.test(line) && !/^(?:mode |rename |--- |\+\+\+ )/.test(line))
      break
    end = next
  }
  return end
}

// Undoes git's C-style quoting (core.quotePath, on by default, uses it for every non-ASCII name).
// Leaves the name quoted if it is not valid UTF-8, or if it holds a character that could break the
// header line it goes into or show as another name, a quotation mark, which a second pass would
// misread, or a backslash, which on Windows would make a tool leave the project. Every escape but a
// number from \\000 to \\377 stands for one of those, or is none of git's, and git then takes the
// name as it is written, with the quotation marks.
function unquoteName(quoted: string): string {
  const text = quoted.slice(1, -1)
  if (/\\(?![0-3][0-7]{2})/.test(text)) return quoted
  const bytes = [...text.matchAll(/\\(.{3})|[^\\]+/g)].map(([token, octal]) =>
    octal ? Buffer.from([parseInt(octal, 8)]) : Buffer.from(token, 'utf8')
  )
  try {
    const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      Buffer.concat(bytes)
    )
    return /[\p{Cc}\p{Cf}\u2028\u2029"\\]/u.test(name) ? quoted : name
  } catch {
    return quoted
  }
}

const decode = (name: string) => (/^".*"$/s.test(name) ? unquoteName(name) : name)

const QUOTED = '"(?:[^"\\\\]|\\\\.)*"'
const DIFF_GIT_NAMES = new RegExp(`^(diff --git )(${QUOTED}|a/[^"]*)( )(${QUOTED}|b/[^"]*)$`)
const PATH_LINE =
  /^(--- |\+\+\+ |rename from |rename to |copy from |copy to |diff --cc |diff --combined )(.*)$/s

// One header line with its names as they are: without git's quoting, the tab git puts after a name
// that contains a space, or the CR of a patch saved with CRLF.
function normalizeHeaderLine(line: string): string {
  const text = line.replace(/\r$/, '')
  const both = DIFF_GIT_NAMES.exec(text)
  if (both) return both[1] + decode(both[2]) + both[3] + decode(both[4])
  const path = PATH_LINE.exec(text)
  if (!path) return text
  return path[1] + decode(/^[-+]/.test(text) ? path[2].replace(/\t$/, '') : path[2])
}

/**
 * Writes the header lines of every file section in one form (see normalizeHeaderLine) and removes a
 * byte order mark, which would hide the section after it.
 *
 * WHY up front, rather than in each reader: filters, agent policy, tools, the model and the check
 * that a finding names a changed file must all see the same name. The readers below still decode for
 * themselves: file lines outside a section header are not normalized, and a caller may pass raw text.
 * It must be safe to run twice, because --chunk runs it on the whole diff and then on each chunk.
 */
export function normalizeHeaders(diff: string): string {
  return splitSections(diff.replace(/^\uFEFF|(?<=\n)\uFEFF(?=diff --)/g, ''))
    .map((section) => {
      if (!isFileSection(section)) return section
      const end = headerLength(section)
      return section.slice(0, end).replace(/[^\n]+/g, normalizeHeaderLine) + section.slice(end)
    })
    .join('')
}

// `x` and `a/x`, or their quoted forms: adds, or takes off, the prefix git gives each side.
const addPrefix = (prefix: string, name: string) =>
  name.startsWith('"') ? `"${prefix}${name.slice(1)}` : prefix + name
const dropPrefix = (prefix: string, name: string) => {
  const bare = name.startsWith('"') ? name.slice(1, -1) : name
  return bare.startsWith(prefix) ? bare.slice(prefix.length) : null
}

// X if the text is `a/X b/X`.
function sameName(text: string): string | null {
  const name = text.slice((text.length + 5) / 2)
  return text === `a/${name} b/${name}` ? name : null
}

interface FileLine {
  /** `---`, `+++`, `rename` or `copy`. */
  kind: string
  side: 'a/' | 'b/'
  /** Without its prefix; null if it has none, as /dev/null. */
  path: string | null
}

// A line that names a file, with the name git takes from it: git ends it at a CR and, in `---` and
// `+++` lines, at a tab (other tools write a date after one), and merges repeated slashes.
function readFileLine(line: string): FileLine | null {
  const [, mark, kind, word, rest] =
    /^(?:(---|\+\+\+)|(rename|copy) (from|old|to|new)) (.*)$/s.exec(line) ?? []
  if (rest === undefined) return null
  const side = mark === '---' || word === 'from' || word === 'old' ? 'a/' : 'b/'
  const written = decode(rest.split(mark ? /[\t\r]/ : '\r')[0])
  const path = dropPrefix(side, mark ? written : addPrefix(side, written))
  return { kind: mark ?? kind, side, path: path && path.replace(/\/{2,}/g, '/') }
}

// The index after the hunks that stand at lines[i], told from other text only by the line counts in
// their own headers; null if one does not hold what it says. A hunk that the end of the text cuts
// short, as --max-lines can do, counts up to there.
function skipHunks(lines: string[], i: number): number | null {
  for (;;) {
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(lines[i] ?? '')
    if (!hunk) return i
    let [removed, added] = [Number(hunk[1] ?? 1), Number(hunk[2] ?? 1)]
    for (i++; removed > 0 || added > 0; i++) {
      if (i >= lines.length - 1 && !lines[i]) return lines.length
      if (!/^(?:[-+ \\]|\r?$)/.test(lines[i])) return null
      if (!/^[+\\]/.test(lines[i])) removed--
      if (!/^[-\\]/.test(lines[i])) added--
    }
    if (removed < 0 || added < 0) return null
    if (lines[i]?.startsWith('\\ ')) i++
  }
}

/**
 * The files that one part of splitSections may be about: `touched` for the check that a finding names
 * a changed file, `patched` (those on a `+++` line, which exist after the change) for the tools.
 *
 * WHY generous: a name too many keeps a finding or scans one more file, while a missing one drops a
 * genuine finding. Never use this list to leave something out of a review; see readOwnText for that.
 */
export function readNames(section: string): { touched: string[]; patched: string[] } {
  const header = isFileSection(section) ? section.slice(0, headerLength(section)) : ''
  const found = header.split('\n').flatMap((line) => readFileLine(line) ?? [])
  const lines = section.slice(header.length).split('\n')
  let isPair = found.at(-2)?.kind === '---' && found.at(-1)?.kind === '+++'
  for (let i = 0; i < lines.length; i++) {
    if (isPair) i = skipHunks(lines, i) ?? i
    const file = /^(?:---|\+\+\+) /.test(lines[i] ?? '') ? readFileLine(lines[i])! : null
    isPair = file?.kind === '+++' && /^--- /.test(lines[i - 1] ?? '')
    if (file) found.push(file)
  }

  const first = normalizeHeaderLine(header.split('\n')[0])
  const [, both, conflict, submodule, unmerged] =
    /^(?:diff --git (.+)|diff --c\w+ "?(.+?)"?|Submodule (.+?) (?:[0-9a-f]+\.\.|contains ).*|\* Unmerged path (.+))$/s.exec(
      first
    ) ?? []
  const own = both
    ? sameName(both.replace(/^"(.*)" "(.*)"$/s, '$1 $2'))
    : (conflict ?? submodule ?? unmerged)
  // The source of a copy did not change. A conflict's hunks are not counted, so there a `---` line
  // may be content; it could only add a deleted file.
  const source = found.find(({ kind, side }) => kind === 'copy' && side === 'a/')?.path
  const listed = found.filter(({ kind, path }) => path !== source && !(conflict && kind === '---'))
  const paths = (files: FileLine[]) => files.flatMap(({ path }) => path || [])
  return {
    touched: [...new Set([...(own ? [own] : []), ...paths(listed)])],
    patched: [...new Set(paths(found.filter(({ kind }) => kind === '+++')))],
  }
}

// The header git writes: the first line, what it says about mode, similarity and content, the names of
// a rename or copy, and the two file lines, each with nothing but its own form.
const META_LINES =
  '(?:(?:index [0-9a-f]+\\.\\.[0-9a-f]+(?: \\d+)?|(?:old|new|new file|deleted file) mode \\d+|' +
  '(?:dis)?similarity index \\d+%)\\r?(?:\\n|$))*'
const OWN_HEADER = new RegExp(
  `^diff --git ([^\\n]+?)\\r?(?:\\n|$)${META_LINES}` +
    `(?:(rename|copy) from ([^\\n]+?)\\r?\\n\\2 to ([^\\n]+?)\\r?(?:\\n|$)${META_LINES})?` +
    '(?:--- ([^\\n]+?)\\t?\\r?\\n\\+\\+\\+ ([^\\n]+?)\\t?\\r?(?:\\n|$))?'
)
// What omitBinaryPatches leaves in place of a binary patch.
const PLACEHOLDER =
  /^\[ai-review\] binary content not reviewed \(\d+ lines of patch data omitted\)$/
// Not a name git writes unquoted, or one that git changes when it reads it.
const ODD_NAME = /[\p{Cc}\u2028\u2029"\\]|\/\//u

/**
 * Tells the text of a section that is proven to be about the file on its first line (`names`: both
 * for a rename or copy) from the `rest`, which may be anything: a message, another patch, a line of
 * another tool. Null if nothing is proven: the header contradicts itself, or a hunk does not hold
 * what it says.
 *
 * WHY strict, and why the rest is returned rather than judged: this alone decides what an exclude rule
 * may take out of a review. A form that it does not know then costs run time, and hides nothing.
 */
export function readOwnText(section: string): { names: string[]; rest: string } | null {
  const [header, first, , from, to, before, after] = OWN_HEADER.exec(section) ?? []
  if (header === undefined || ODD_NAME.test(first)) return null
  const names = from === undefined ? [sameName(first)] : [from, to]
  const [a, b] = [`a/${names[0]}`, `b/${names.at(-1)}`]
  if (names[0] === null || `${a} ${b}` !== first) return null

  const lines = section.slice(header.length).split('\n')
  let end: number | null = 0
  if (after !== undefined) {
    // git writes /dev/null only with this mode line. Without it, it is a file of that name.
    const isFile = (name: string, own: string, mode: string) =>
      name === own || (name === '/dev/null' && header.includes(`\n${mode} file mode `))
    if (!isFile(before, a, 'new') || !isFile(after, b, 'deleted') || before === after) return null
    end = skipHunks(lines, 0)
  } else if (/^(?:rename|copy|---|\+\+\+|@@) /.test(lines[0])) {
    return null
  } else if (lines[0] === BINARY_MARKER) {
    end = Math.max(0, parseBlock(lines, 1))
    if (end > 0) end = Math.max(end, parseBlock(lines, end))
  } else {
    const line = lines[0].replace(/\r$/, '')
    const isBinary = [a, '/dev/null'].some((x) =>
      [b, '/dev/null'].some((y) => line === `Binary files ${x} and ${y} differ`)
    )
    if (isBinary || PLACEHOLDER.test(line)) end = 1
  }
  if (end === null) return null
  return { names: [...new Set(names as string[])], rest: lines.slice(end).join('\n') }
}

/**
 * Whether a text holds anything to review. Besides empty lines it disregards only the line that a
 * /change-review packet writes before each commit's patch: `commit`, the full hash and nothing else.
 */
export const hasContent = (text: string) =>
  text.split('\n').some((line) => !/^(?:commit [0-9a-f]{40})?\r?$/.test(line))

// Splits a diff into chunks of up to maxLines each without ever splitting a single file section
// across two chunks. Packs sections greedily in order; a section larger than maxLines on its own still
// becomes its own chunk rather than being dropped or force-split.
export function splitByFileBoundary(diff: string, maxLines: number): string[] {
  const sections = splitSections(diff).filter((s) => s.length > 0)
  if (sections.length === 0) return ['']

  const chunks: string[] = []
  let current: string[] = []
  let currentLines = 0

  for (const section of sections) {
    const sectionLines = section.split('\n').length
    if (current.length > 0 && currentLines + sectionLines > maxLines) {
      chunks.push(current.join(''))
      current = []
      currentLines = 0
    }
    current.push(section)
    currentLines += sectionLines
  }
  if (current.length > 0) chunks.push(current.join(''))

  return chunks
}

export interface BinaryOmissionResult {
  diff: string
  // Sections whose structurally recognised block span was replaced by the placeholder line.
  omittedSections: number
  // Lines replaced, from the `GIT binary patch` marker through the last block's empty line.
  omittedLines: number
  // `Binary files ... differ` sections: git sent no payload, so there was nothing to review.
  unavailableSections: number
  // Sections holding binary patch data that failed the structural check: a marker whose forward
  // block does not parse, a CRLF marker in the marker position, or a marker anywhere other than
  // the marker position (whole section kept byte-identical); or, after a recognised span that was
  // replaced, a further marker or a damaged block header (that data kept byte-for-byte). A lower
  // bound -- see HEADER_LIKE for what is not detected.
  malformedSections: number
}

export const BINARY_PLACEHOLDER_PREFIX = '[ai-review] binary content not reviewed'

const BINARY_MARKER = 'GIT binary patch'
// Lines git may emit between `diff --git` and the payload or hunks (git-diff(1), "extended
// header lines"). The marker is only recognised directly after these.
const EXTENDED_HEADER =
  /^(index |old mode |new mode |new file mode |deleted file mode |similarity index |dissimilarity index |rename from |rename to |copy from |copy to )/
const BLOCK_HEADER = /^(literal|delta) (0|[1-9][0-9]*)$/
// git's base85 alphabet (base85.c), 85 characters.
const BASE85_LINE = /^[0-9A-Za-z!#$%&()*+\-;<=>?@^_`{|}~]+$/

// One payload line: a length character (A-Z = 1-26 bytes, a-z = 27-52) followed by exactly
// ceil(n/4)*5 base85 characters. This checks shape only -- nothing is decoded or inflated.
function isBase85DataLine(line: string): boolean {
  const c = line.charCodeAt(0)
  let n: number
  if (c >= 65 && c <= 90) n = c - 64
  else if (c >= 97 && c <= 122) n = c - 96 + 26
  else return false
  const rest = line.slice(1)
  return rest.length === Math.ceil(n / 4) * 5 && BASE85_LINE.test(rest)
}

// Parses one `literal N` / `delta N` block starting at `start`. Returns the index just past its
// terminating empty line, or -1 if the block is not structurally recognised.
function parseBlock(lines: string[], start: number): number {
  if (start >= lines.length || !BLOCK_HEADER.test(lines[start])) return -1
  let i = start + 1
  let dataLines = 0
  while (i < lines.length && lines[i] !== '') {
    if (!isBase85DataLine(lines[i])) return -1
    dataLines++
    i++
  }
  // git always emits at least one data line (even `literal 0` carries a zlib stream), and the
  // block must end with an empty line rather than running off the end of the section.
  if (dataLines === 0 || i >= lines.length) return -1
  return i + 1
}

const isMarkerLike = (line: string) => line.replace(/\r$/, '') === BINARY_MARKER

// The only evidence of a damaged block that omitBinaryPatches looks for after a recognised span:
// the line directly after it is a block header, intact or damaged in case, number or a single
// space -- `literal 11`, `literal`, `Literal 30`, `literal30`, ` literal 30`, `LITERAL 30`,
// `literal 30x`, `delta -1`, and a lone `literal` or `delta`. Anchored to the whole line, so text
// that merely starts with the word (`delta of the change`, `literally`) does not match.
//
// Detection limits, by design: only that one line is examined, and only for a header. Data with no
// header, a header indented by more than one space or tab or with more than one space before its
// size, an empty line before the damaged block, and damage further down are kept byte-for-byte
// but not counted: they cannot be told apart reliably from text a /change-review packet appends
// after a section (an empty line, then `commit <sha>`). A short line such as `Dump-1` can even
// have exactly the shape of a base85 data line. A further `GIT binary patch` marker anywhere after
// the span is always counted.
const HEADER_LIKE = /^[ \t]?(literal|delta)(?:[ \t]?[-+]?[0-9]\S*)?\r?$/i

// Replaces each structurally recognised `GIT binary patch` block span -- the marker through the
// last recognised block's terminating empty line -- with one placeholder line, keeping every
// header line before it and every byte after it. Everything else is returned byte-identical:
// a preamble before the first `diff --git`, text sections (a `+GIT binary patch` hunk line is
// content, not a marker), `Binary files ... differ` sections (counted, nothing to remove), and any
// section whose marker does not parse (counted as malformed for the caller to warn about).
//
// WHY recognition is structural only: the payload is never decoded, inflated or checked against
// its declared size. That is enough to know the lines are git binary data, which no reviewer agent
// can read, and not enough to vouch for the binary itself -- so nothing here claims it is valid.
// WHY uncertain sections are kept whole: dropping lines we cannot positively identify would hide
// content from review silently, which is the failure this function exists to stop.
export function omitBinaryPatches(diff: string): BinaryOmissionResult {
  const result: BinaryOmissionResult = {
    diff,
    omittedSections: 0,
    omittedLines: 0,
    unavailableSections: 0,
    malformedSections: 0,
  }
  const sections = splitSections(diff)
  const out = sections.map((section) => {
    // A preamble, conflict, submodule or unmerged path: never inspected.
    if (!section.startsWith('diff --git ')) return section

    const trailingNewline = section.endsWith('\n')
    const lines = (trailingNewline ? section.slice(0, -1) : section).split('\n')
    let pos = 1
    while (pos < lines.length && EXTENDED_HEADER.test(lines[pos])) pos++

    if (pos < lines.length && /^Binary files .* differ$/.test(lines[pos])) {
      result.unavailableSections++
      // The same unprefixed-marker rule as the end of this function: git never follows this line
      // with patch data.
      if (lines.slice(pos + 1).some(isMarkerLike)) result.malformedSections++
      return section
    }
    if (pos < lines.length && lines[pos] === BINARY_MARKER) {
      const forwardEnd = parseBlock(lines, pos + 1)
      if (forwardEnd === -1) {
        result.malformedSections++
        return section
      }
      // The reverse block is optional; one that does not parse is not ours to remove. It is kept
      // byte-for-byte, but if the line after the recognised span is a block header (a damaged
      // reverse, or a third block git never emits), binary data is reaching review and the caller
      // must say so.
      const reverseEnd = parseBlock(lines, forwardEnd)
      const end = reverseEnd === -1 ? forwardEnd : reverseEnd
      // WHY everything after `end` is kept byte-for-byte: only the recognised span is known to be
      // binary data. /change-review packets append `\ncommit <sha>\n` and the next commit's patch
      // straight after a section, so those lines sit inside the last section before the next
      // `diff --git`. Requiring nothing to follow the blocks (this function's first version) left
      // such a section whole, base85 and all; dropping the trailing lines instead would hide them.
      const trailing = lines.slice(end)
      // A block header, or a further marker, after the recognised span is not git output: keep it
      // and flag the section once.
      const damaged = end < lines.length && HEADER_LIKE.test(lines[end])
      if (damaged || trailing.some(isMarkerLike)) result.malformedSections++
      const omitted = end - pos
      result.omittedSections++
      result.omittedLines += omitted
      const kept = lines.slice(0, pos)
      kept.push(`${BINARY_PLACEHOLDER_PREFIX} (${omitted} lines of patch data omitted)`)
      return kept.concat(trailing).join('\n') + (trailingNewline ? '\n' : '')
    }
    // An unprefixed marker anywhere else (or a CRLF one in the marker position) is not something
    // git emits; flag it rather than treat the section as ordinary text.
    if (lines.slice(pos).some(isMarkerLike)) result.malformedSections++
    return section
  })
  result.diff = out.join('')
  return result
}

// The stderr lines describing what omitBinaryPatches found. Counts only, never paths: file names
// can carry sensitive data, and the placeholder in the diff already keeps each file's identity.
export function describeBinaryOmission(r: BinaryOmissionResult): string[] {
  const lines: string[] = []
  if (r.omittedSections > 0) {
    lines.push(
      `[ai-review] Binary content not reviewed: payloads omitted from ${r.omittedSections} ` +
        `section(s) (${r.omittedLines} lines of patch data); file headers kept.`
    )
  }
  if (r.unavailableSections > 0) {
    lines.push(
      `[ai-review] Binary content unavailable for review: ${r.unavailableSections} section(s) ` +
        `carry no payload ("Binary files ... differ").`
    )
  }
  if (r.malformedSections > 0) {
    lines.push(
      `[ai-review] WARNING: ${r.malformedSections} section(s) contain "GIT binary patch" data ` +
        `that did not match git's binary patch structure; that data was left unchanged and sent ` +
        `to review as-is.`
    )
  }
  return lines
}
