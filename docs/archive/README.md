# Archive

Completed history moved out of `memory-bank/` to keep the live files within their caps. These files
are reference-only: **never auto-read them**, and read one only when a live file points you to it.

## Rules

- **Never append to an existing file.** Each archive pass writes a new file for its topic or
  period.
- **Name new files by date:** `context-YYYY-MM-<topic>.md` for `activeContext.md` content and
  `progress-YYYY-MM-<topic>.md` for `progress.md` content, following PMB's naming. PMB defines no
  prefix for the other live files, so this repo uses `systemPatterns-` and `techContext-` in the
  same form.
- **Leave a pointer** in the live file: a relative link to the new archive file.

## Moved from `memory-bank/archive/`

These four were running histories, appended to across many passes until they moved here and were
frozen under dated names. Their `<first>-to-<last>-history` form is a one-time exception for
these running histories, borrowed from PMB's changelog ranges; new files follow the rule above.
Text inside them still cites the old paths.

| Old path                                        | New file                                       |
| ----------------------------------------------- | ---------------------------------------------- |
| `memory-bank/archive/activeContext-history.md`  | `context-2026-06-to-2026-11-history.md`        |
| `memory-bank/archive/progress-history.md`       | `progress-2026-06-to-2026-11-history.md`       |
| `memory-bank/archive/systemPatterns-history.md` | `systemPatterns-2026-07-to-2026-10-history.md` |
| `memory-bank/archive/techContext-history.md`    | `techContext-2026-06-to-2026-10-history.md`    |
