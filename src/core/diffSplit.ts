// src/core/diffSplit.ts
// Pure diff primitives -- file-boundary splitting and binary payload omission -- with no
// dependencies of its own.
//
// WHY this is its own leaf module rather than living in chunkRunner.ts: callers below
// chunkRunner need it -- claimSupport and evidenceLocation (slicing a diff into per-file
// sections) and runner
// (omitting binary payloads before review) -- as well as chunkRunner itself. chunkRunner is a
// high-level orchestration wrapper whose own header describes it as "built on top of the existing
// review capability", and it value-imports runner (applyIgnoreFilter); having claimSupport -- a
// leaf consumed by orchestrator, which runner consumes -- import from it would produce the cycle
// cli -> runner -> orchestrator -> claimSupport -> chunkRunner -> runner, and nothing in CI guards
// against that (no eslint-plugin-import, no madge check). Keeping these functions in one
// dependency-free place preserves the "one tested implementation" rationale without the
// inversion -- the same anti-drift reasoning filePath.ts's header states.

// Splits a diff into chunks of up to maxLines each without ever splitting a single file's
// `diff --git` section across two chunks. Packs sections greedily in order; a section larger than
// maxLines on its own still becomes its own chunk rather than being dropped or force-split.
export function splitByFileBoundary(diff: string, maxLines: number): string[] {
  const sections = diff.split(/(?=^diff --git )/m).filter((s) => s.length > 0)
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
  const sections = diff.split(/(?=^diff --git )/m)
  const out = sections.map((section) => {
    if (!section.startsWith('diff --git ')) return section // preamble: never inspected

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
