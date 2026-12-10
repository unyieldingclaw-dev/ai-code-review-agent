---
type: change-review
fingerprint: v2 push 897c2c20bf2fe615de396411c53a5ab88e557383 e81d6fcb3526ce1f615d39c96ccc1f8e5850bf8699f34cf85f6b07a8e303dc89 5391ff0ae5e457cc6cc57a3690ffc65446de838229cda809972aca4831bd4fa0
verdict: Approve
---
```json
{
  "review_id": "change-review-binary-patch-omission-f7d9e14",
  "invocation": "docs/review-log/invocations/1796856167742-6ebdb93f1c724f0ba87a33e5f7751cbe.json",
  "scope": "committed branch and ordered content patches",
  "reviewer": "claude-opposition:claude-opus-5-5 (opposition subagent), /change-review Job 9",
  "completed_at": "2026-12-09T23:00:13Z",
  "covered": [
    {
      "commit": "f7d9e1403030514e7a0b76849d20f8f6827b6fa4",
      "parent": "897c2c20bf2fe615de396411c53a5ab88e557383",
      "patch": "e81d6fcb3526ce1f615d39c96ccc1f8e5850bf8699f34cf85f6b07a8e303dc89"
    }
  ],
  "findings": [
    {
      "id": "J7-1",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:72-97 (isBase85DataLine/parseBlock); src/cli/index.ts:41, :498",
      "evidence": "A hand-written --diff file with a valid `GIT binary patch` / `literal 1` / base85-shaped line has that line omitted (placeholder plus stderr count only). Same as round-5 SE1, which the user deferred. Opposition containment evidence: git output cannot produce it; the CLI's own diffs never use --binary (src/cli/index.ts:501-505) and neither does CI (.github/workflows/review.yml:92, which also runs the npm release); the base85 alphabet (diffSplit.ts:68) has no space . , : quotes / [ ], so ordinary code lines cannot be hidden.",
      "recommendation": "[OPTIONAL] Document that --diff input is trusted git output, or that a structurally valid block is omitted whatever it contains.",
      "blocking": false
    },
    {
      "id": "J7-2",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:128-188 (omitBinaryPatches)",
      "evidence": "git emits a binary patch for any blob containing a NUL, so such a 'text' file is omitted. The placeholder keeps its header. Not a new escape: the base85 was unreadable to the model before this change.",
      "recommendation": "[OPTIONAL] None required.",
      "blocking": false
    },
    {
      "id": "J4-1",
      "severity": "Low",
      "location": ".claude/commands/change-review.md:386-391 (exit 0 row); src/core/diffSplit.ts:192-214",
      "evidence": "VERIFIED (Job 4 probe D): a non-chunk run over the limit only because of binary data reports truncated false and removes the base85; the omission is on stderr only, and the exit-0 row checks only JSON fields. A5 approved this and the CHANGELOG documents it. Same as round-5 AD5, which the user deferred.",
      "recommendation": "[OPTIONAL] Add the stderr 'Binary content not reviewed' line to the exit-0 row of change-review.md.",
      "blocking": false
    },
    {
      "id": "J4-2",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:97-98, :128, :133",
      "evidence": "VERIFIED (Job 4 probe C): if a chunk's run() throws, runChunked rejects after the 'prepared' line and the WARNING have printed, but the summary of omitted and unavailable counts never prints. The loop had no try/catch before this change either; error propagation and exit codes are unchanged. R1's summary is 'after the run', and an aborted run has no normal end, so this is not unmet.",
      "recommendation": "[OPTIONAL] Wrap the loop in try/finally so the summary prints for the chunks that ran.",
      "blocking": false
    },
    {
      "id": "J4-3",
      "severity": "Info",
      "location": "src/core/chunkRunner.ts:97; src/core/runner.ts:300",
      "evidence": "INFERRED: .aiignore is read once for the whole-diff pass and again for each chunk. An edit during the run could make the counts and the reviewed input disagree.",
      "recommendation": "[OPTIONAL] None; negligible for a local CLI.",
      "blocking": false
    },
    {
      "id": "J1-1",
      "severity": "Info",
      "location": "docs/review-log/*.md (4 files) and docs/review-log/invocations/*.json (5 files) in f7d9e14",
      "evidence": "The evidence files share the product commit; a grep found no secrets or personal paths. Opposition revision: Low to Info, Blocking No to No. docs/review-log/README.md:92 prescribes exactly this ('Stage its completion and commit content plus evidence under the code marker'), so the original recommendation to split the commit contradicts the documented sequence.",
      "recommendation": "[OPTIONAL] None; the documented review sequence requires the combined commit.",
      "blocking": false
    },
    {
      "id": "J2-1",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:112-113, :133-163; tests/unit/chunkRunner.test.ts:1398-1403; commit message of f7d9e14",
      "evidence": "The commit message ('each count appears once') and the test comment say every binary count appears once, but the malformed count appears in both the WARNING and the summary, as R1 + A9.1 require. The code is correct; only the wording is wrong. Same as round-5 MA3/CO1, which the user deferred. The commit message is immutable without a new commit.",
      "recommendation": "[OPTIONAL] Qualify the test comment to say the omitted and unavailable counts appear once.",
      "blocking": false
    },
    {
      "id": "J2-2",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:145; CHANGELOG.md:68-70",
      "evidence": "VERIFIED (Opposition probe on real `git diff 61dd741^ 5c50601 -- assets` output converted to CRLF): unavailable 0, malformed 0, nothing on stderr; the same input with LF gives unavailable 11. Nothing is hidden, because these sections carry no payload; only the stderr count is missing. Same as round-5 MA1/AD3/CO2, which the user deferred; not unmet A11.",
      "recommendation": "[OPTIONAL] Qualify the CHANGELOG 'kept and counted' clause to LF input, or accept `\\r?` in the Binary-files regex.",
      "blocking": false
    },
    {
      "id": "J2-3",
      "severity": "Info",
      "location": "src/core/runner.ts:616-617, :311",
      "evidence": "The comment on the opts parameter does not say the flag suppresses all three binary diagnostics, or that the default leaves them unchanged.",
      "recommendation": "[OPTIONAL] Extend the comment.",
      "blocking": false
    },
    {
      "id": "J2-4",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:107-114; CHANGELOG.md:62-68",
      "evidence": "The detection limits are stated consistently. Nothing claims exhaustive detection or binary integrity.",
      "recommendation": "[OPTIONAL] No change needed.",
      "blocking": false
    },
    {
      "id": "F5-1",
      "severity": "Low",
      "location": "tests/unit/chunkRunner.test.ts:1251-1252",
      "evidence": "VERIFIED (Opposition read): `expect(prompts.some((p) => p.includes('ignored.png'))).toBe(false)` has no `prompts.length > 0` guard, unlike sibling tests. The count assertions at :1249-1250 still kill mutant M7.",
      "recommendation": "[OPTIONAL] Add expect(prompts.length).toBeGreaterThan(0) before the negative assertion.",
      "blocking": false
    },
    {
      "id": "F5-2",
      "severity": "Low",
      "location": "tests/unit/runner.test.ts:157-172",
      "evidence": "VERIFIED (Job 5 mutation M14 survives 183/183; Opposition read :166-171): the assertions use toContainEqual, so a non-chunk WARNING printed twice would pass. A11's complete-stderr requirement covers the chunked path, which is pinned, so this is not unmet. F6-2 is a duplicate of this finding.",
      "recommendation": "[OPTIONAL] Assert that the WARNING line occurs exactly once.",
      "blocking": false
    },
    {
      "id": "F6-1",
      "severity": "Low",
      "location": "CHANGELOG.md:73; src/core/chunkRunner.ts:105-107",
      "evidence": "VERIFIED (Job 6: grep for 'prepared 1' in tests found nothing; mutation M15 survives): no runChunked test covers a single chunk. The code prints the line unconditionally at :105, so R1 is met; only the test is missing.",
      "recommendation": "[OPTIONAL] Add a single-chunk runChunked test asserting 'prepared 1 chunk(s)'.",
      "blocking": false
    },
    {
      "id": "F6-2",
      "severity": "Low",
      "location": "tests/unit/runner.test.ts:157-172",
      "evidence": "Duplicate of F5-2: the non-chunk 'warned about once' claim is not pinned to exactly one occurrence.",
      "recommendation": "[OPTIONAL] Same fix as F5-2.",
      "blocking": false
    },
    {
      "id": "F6-3",
      "severity": "Low",
      "location": "src/core/runner.ts:303-311; src/core/sanitizer.ts:110",
      "evidence": "INFERRED: the 'before sanitising' order cannot be observed, because the sanitizer scans '+' lines only and neither base85 lines nor the placeholder start with '+'. No test covers it.",
      "recommendation": "[OPTIONAL] Qualify the claim or add an ordering test.",
      "blocking": false
    },
    {
      "id": "F6-4",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:107-113; CHANGELOG.md",
      "evidence": "VERIFIED (Job 6 grep): the documented limits 'header indented further' and 'damage further down' are not pinned by negative tests. Round-5 mutant M14 was killed by the gapped-case test, which partly pins 'further down'.",
      "recommendation": "[OPTIONAL] Pin both limits as negative tests.",
      "blocking": false
    },
    {
      "id": "F6-5",
      "severity": "Low",
      "location": "CHANGELOG.md (exit 3 to 0 sentence); src/cli/index.ts:441",
      "evidence": "INFERRED: no CLI-level exit-code test covers the binary case. The runner-level 'truncation undefined' result is tested (tests/unit/runner.test.ts:145-155).",
      "recommendation": "[OPTIONAL] Add a CLI exit-code test, or state that exit 0 is inferred from truncation undefined.",
      "blocking": false
    },
    {
      "id": "OPP-1",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:93-96 (parseBlock), :158-173",
      "evidence": "VERIFIED (Opposition probe on real `git diff --no-index --binary` delta output with the trailing newline stripped): forward block omitted, final reverse block kept with malformed 1 and a WARNING. For a deleted image the reverse block is the whole file. This follows R3 ('each block ends with an empty line') and A8 CO1, and it is not silent. /change-review packets are built with redirects (.claude/commands/change-review.md:113-118), so they keep the newline.",
      "recommendation": "[OPTIONAL] Note in the CHANGELOG limits that a diff whose final newline was stripped (for example by an editor's trim-final-newlines setting) keeps its last block, with the warning.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Info",
      "location": "docs/review-log/2026-12-09-13ad8e2-code-review.md (untracked in the worktree)",
      "evidence": "`git status --porcelain` shows `?? docs/review-log/2026-12-09-13ad8e2-code-review.md` (sha256 086013359a10...5a14, byte-identical to the review-artifacts copy). That record binds patch cd3f3dcc. Staging docs/review-log/ broadly in the evidence-only commit would add it and fail `contain`.",
      "recommendation": "[OPTIONAL] In step 4, stage the change-review completion and invocation by exact path only.",
      "blocking": false
    }
  ],
  "rationale": "STEP 3.5: re-ran `bash scripts/baseline-health.sh --no-fetch` from the root: exit 2, all 8 checks SKIPPED (.github/workflows/pmb-health.yml absent; nothing verified). Matches item 9 and chr/baseline.txt; not a pass. All 11 payload items received. INTEGRITY: HEAD f7d9e1403030514e7a0b76849d20f8f6827b6fa4, HEAD^ and the single merge-base 897c2c20bf2fe615de396411c53a5ab88e557383, one first-parent commit. The hook refused sourcing _review-gate-lib.sh and refused `-c diff.relative=false`, so the library steps were run directly: diff.relative is unset (git config --get-all exit 1), so --no-relative is equivalent; all other flags and pathspecs are from _review-gate-lib.sh:123. review-evidence-check.sh f7d9e14 --allow-mixed exits 0. The base and commit canonical patches are 1376 lines each, sha256 e81d6fcb...dc89; the stream row sha256 is 5391ff0a...d4fa0. Recomputed fingerprint `v2 push 897c2c20bf2fe615de396411c53a5ab88e557383 e81d6fcb3526ce1f615d39c96ccc1f8e5850bf8699f34cf85f6b07a8e303dc89 5391ff0ae5e457cc6cc57a3690ffc65446de838229cda809972aca4831bd4fa0` equals the original. The packet rebuilt from git (base patch + separator + commit patch) is byte-identical to packet.diff (cmp exit 0), sha256 5c44630639617f868c903de9efd78345a3223c9ef790840242f09ceed4e77b23. Manifest sha256 8524c894...7723 matches. The receipt (sha256 2c459032...c840) records completed, exit 0, no findings, cleanup complete, the same fingerprint and base/head; its ledger blob ids equal git ls-tree HEAD and its helper sha256s equal the worktree scripts. The round-5 record's fingerprint equals the history row. The 13ad8e2 copy hash 086013359a10...5a14 matches. `contain origin/main HEAD` exits 1 only for the missing final change-review completion. No marker was written; none exists under .claude/; git status is unchanged from the session start. DEVIL'S ADVOCATE (probes against the real src/core/diffSplit.ts, transpiled with esbuild into scratch, on real git output): 11 PNG sections from 61dd741^..5c50601, a git show, a reversed deletion diff and a format-patch mbox were all omitted with no base85-shaped line left and idempotent results; a packet-shaped input kept its `commit <sha>` separator and omitted 14 sections; a real delta block was omitted; 836,721 lines took 217 ms (linear). In real git output the marker follows the `index` line, so the extended-header premise holds. The CLI (src/cli/index.ts:501-505) and CI (review.yml:92) never use --binary, so binary patches arrive only through --diff packets, the targeted case. Cross-domain checks: the placeholder is unprefixed, so the sanitizer ignores it; headers are kept, so the changed-file list and filterNonexistentFiles still see binary files; model input is built from the prepared diff; an all-ignored --chunk input becomes one empty chunk with the same meaning. Edge case found (OPP-1): input with its trailing newline stripped leaves the last block in the prompt, with a warning; this follows R3 and A8, and /change-review packets are built with redirects. CRLF behaviour matches the CHANGELOG, apart from the Binary-files count gap (J2-2, already deferred). Retracted: (1) that the per-chunk second pass could replace data the whole-diff pass kept; it cannot, because sections are byte-identical after the split and the placeholder sits where the marker was; (2) that R1's aggregate truncation count fails 'per chunk'; the count comes from per-chunk metadata and A3 approved the wording. BLOCKING REVISIONS: J1-1 Low to Info, Blocking No to No, because docs/review-log/README.md:92 prescribes the combined commit. J7-1 unchanged at Low/No with containment evidence (git and CI never produce it; the base85 alphabet cannot carry ordinary code lines). Duplicates: F5-2 = F6-2; J7-1 = SE1, J4-1 = AD5, J2-1 = MA3/CO1, J2-2 = MA1/AD3/CO2 from round 5, all deferred by the user and none made worse. FINAL SCAN: no finding in Jobs 1-8 or Opposition has blocking true. VERDICT: Approve. No approved requirement (R1-R6, A1-A11) is unmet, and under the user's rule OPTIONAL cleanup alone does not trigger another implementation round. UNMET: none. OPTIONAL: J7-1, J7-2, J4-1, J4-2, J4-3, J1-1, J2-1, J2-2, J2-3, J2-4, F5-1, F5-2, F6-1, F6-2, F6-3, F6-4, F6-5, OPP-1, OPP-2."
}
```
