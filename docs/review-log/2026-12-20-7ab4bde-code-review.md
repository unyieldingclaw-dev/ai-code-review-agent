---
type: code-review
fingerprint: v2 commit 7d409b63a5ebb17a6e388ce60e4b6131ef7db1db 48bf5ff545397bb002047c47c295183b0f01e441f24d9d907e8403f83969b303
verdict: Approve
---
```json
{
  "review_id": "v201-code-opposition-docs2-20261220T031528Z",
  "invocation": "docs/review-log/invocations/1797736214651-eb6c0270ca8d4654b7d2c443da12c7e7.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:claude-opus-5-5:v201-code-review-docs-2",
  "completed_at": "2026-12-20T03:15:28Z",
  "covered": [],
  "findings": [
    {
      "id": "S-1",
      "severity": "Info",
      "location": "README.md:230, README.md:237",
      "evidence": "VERIFIED on Linux, npm 12.2.3 and 11.17.0 (probe-npmrc-posix.txt:1,4,5,8): npm refuses a global-location setting from the open project's configuration, and the root the blocks copy from stays the user's own. VERIFIED on Windows, npm 11.12.1 (probe-npmrc-windows-2.txt:2-6; ERRATA.md:4-8): with no prefix in the environment and a project .npmrc pointing at a decoy, `npm root -g` inside the project returned the user's prefix and the copied file hashed 7a349886.... The Windows log shows no refusal message, so refused and not read cannot be told apart; containment holds either way. npm 12 on Windows was not probed.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "S-2",
      "severity": "Low",
      "location": "CHANGELOG.md:43-44",
      "evidence": "INFERRED: 'If you copied the file into a project, replace that copy too' gives no path for the project copy.",
      "recommendation": "Drop, or add one clause naming the project's .claude/commands/ai-review.md.",
      "blocking": false
    },
    {
      "id": "C-1",
      "severity": "Info",
      "location": "README.md:218, CHANGELOG.md:39-40",
      "evidence": "INFERRED: 'npm 12 and newer' rests on npm 12.2.3 only (UPGRADE-FINDINGS.md:3,19-20).",
      "recommendation": "None required.",
      "blocking": false
    },
    {
      "id": "C-2",
      "severity": "Info",
      "location": "README.md:218-224",
      "evidence": "VERIFIED from logs: the one-time remedy npm 12 printed left the 2.0.0 command in place (UPGRADE-FINDINGS.md:16; path-3-npm12-allow.txt still reports scripts blocked). The documents make no claim about it.",
      "recommendation": "None; note for release-note wording only.",
      "blocking": false
    },
    {
      "id": "M-1",
      "severity": "Low",
      "location": "README.md:218, CHANGELOG.md:39-40",
      "evidence": "INFERRED: the npm version is named in two places and may go stale.",
      "recommendation": "Optional version-neutral wording.",
      "blocking": false
    },
    {
      "id": "M-2",
      "severity": "Low",
      "location": "README.md:222",
      "evidence": "INFERRED: a user who saw no warning cannot tell from the text whether the copy is needed. Running the copy is always safe, but the text does not say so.",
      "recommendation": "Optional clause saying that running the copy is always safe.",
      "blocking": false
    },
    {
      "id": "M-3",
      "severity": "Info",
      "location": "README.md:344",
      "evidence": "VERIFIED: 'After installing, use /ai-review' (README.md:344) has no pointer to the caveat at README.md:213-238.",
      "recommendation": "Optional link.",
      "blocking": false
    },
    {
      "id": "M-4",
      "severity": "Info",
      "location": "CHANGELOG.md:44 against README.md:213-238",
      "evidence": "VERIFIED: project copies are mentioned in the CHANGELOG only.",
      "recommendation": "None needed.",
      "blocking": false
    },
    {
      "id": "T-1",
      "severity": "Low",
      "location": "docs-posix.sh:25; README.md:220",
      "evidence": "VERIFIED: case C set the option in the environment, not as a line in an npm settings file; npm treats both as the same option.",
      "recommendation": "Record the equivalence.",
      "blocking": false
    },
    {
      "id": "T-2",
      "severity": "Info",
      "location": "review-docs/BRIEF.md:35",
      "evidence": "VERIFIED: macOS and npm 12 on Windows were not run; the Windows runs used npm 11.12.1 (probe-npmrc-windows-2.txt as well).",
      "recommendation": "Record as an accepted gap.",
      "blocking": false
    },
    {
      "id": "T-3",
      "severity": "Info",
      "location": "CHANGELOG.md:41-44",
      "evidence": "VERIFIED for the build claim: the 2.0.0 command (operational copy, .claude/commands/ai-review.md:60-64) builds in the open project. The project-copy sentence is untested.",
      "recommendation": "None needed.",
      "blocking": false
    },
    {
      "id": "A-1",
      "severity": "Info",
      "location": "package.json:40; scripts/postinstall.mjs:30-41",
      "evidence": "VERIFIED: the command is delivered only by an install script, which npm 12 blocks by default (docs-A-2.txt:3-4); package.json:40 is unchanged on the rebuilt parent.",
      "recommendation": "Backlog for a later owner decision; no change in this patch.",
      "blocking": false
    },
    {
      "id": "OPP-1",
      "severity": "Info",
      "location": "review-docs/STEP4-FINDINGS.md:5",
      "evidence": "VERIFIED: the file says 13 findings, but the table and the five reports hold 12. ERRATA.md:3 records the correction; the frozen record is unchanged by design.",
      "recommendation": "None further.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Low",
      "location": "CHANGELOG.md:26-27 (existing text, outside the patch) against CHANGELOG.md:41-42",
      "evidence": "VERIFIED: in the 2.0.0 command the build step depends only on whether the open project has a built ACR, not on whether ACR is installed (operational copy ai-review.md:6,60-64). The existing Security bullet (CHANGELOG.md:26-27, still present) says this happened 'when ACR seemed to be missing', which understates it. The new bullet is accurate and sits in the same section.",
      "recommendation": "Owner decision: align lines 26-27 (previously approved text; needs review) or record the wording as accepted.",
      "blocking": false
    },
    {
      "id": "OPP-3",
      "severity": "Info",
      "location": "RELEASE-SEQUENCE.md:128-134 (internal plan)",
      "evidence": "VERIFIED, RESOLVED: step 8 now requires operational acceptance to check that the installed ~/.claude/commands/ai-review.md hashes to the package's copy (7a349886...), to use the README copy block if it does not, and to check 2.0.0's hash on rollback.",
      "recommendation": "None; resolved.",
      "blocking": false
    },
    {
      "id": "OPP-4",
      "severity": "Info",
      "location": "review-docs/manifest.json and review-docs-2/manifest.json (npm12_tarball_sha256)",
      "evidence": "VERIFIED: both manifests record \"\\\\fa0711dd...\": the leading backslash is the checksum tool's escape for a path that contains backslashes, so the value is not a plain 64-hex digest. It was carried into this review's manifest.",
      "recommendation": "Strip it in future manifests, or note that comparisons must ignore it.",
      "blocking": false
    },
    {
      "id": "OPP2-1",
      "severity": "Info",
      "location": "RELEASE-SEQUENCE.md:97-98, 113, 121 (internal plan)",
      "evidence": "VERIFIED: step 1 still says to commit 'the third branch review's invocation 6dcf9b2c... and its completion', a record superseded by the reconstruction (RECONSTRUCTION-PLAN.md, record dispositions). Placing it would fail the unchanged gate (scripts/_review-evidence-check.py:339-340, fingerprint mismatch) and is outside the owner's authorization. Lines 113 and 121 name 9f92269 rather than the rebuilt docs commit; its content is identical, so the comparisons still hold.",
      "recommendation": "Before step 1, update the plan to the rebuilt identities (B-prime, R-prime), or mark those steps superseded by RECONSTRUCTION-PLAN.md.",
      "blocking": false
    },
    {
      "id": "OPP2-2",
      "severity": "Info",
      "location": "RECONSTRUCTION-PLAN.md step 6 (`git commit -C 9f92269`); .git/logs/HEAD:194; docs/review-log/invocations/1797736214651-eb6c0270ca8d4654b7d2c443da12c7e7.json:4",
      "evidence": "INFERRED: `-C` keeps 9f92269's message and author date (2026-12-19T00:27Z, reflog timestamp 1797640031), but B-prime will contain this review's completion, whose invocation started 2026-12-20T03:10:14Z. This is not a false statement: the record's own times and the committer date are true, and the gate does not compare dates. A reader may still see a record dated after its commit's author date. A-prime's reused message (.git/COMMIT_EDITMSG:1-10) names no review record. 9f92269's message body is in a packed object, so I could not read it.",
      "recommendation": "Before step 6, confirm that `git log -1 --format=%B 9f92269` names no superseded identity. Have the whole-branch record state that the commits were re-created on 2026-12-20 with their original messages and authorship.",
      "blocking": false
    },
    {
      "id": "OPP2-3",
      "severity": "Info",
      "location": "RECONSTRUCTION-PLAN.md record dispositions; review-branch*/opposition-result.json:2",
      "evidence": "VERIFIED: the four superseded records are all Approve (review-branch, review-branch-2, review-branch-3 and review-docs results, line 2). The Request Changes records 14e7585, a3f4a49 and ac4e85d stay in 77ad89c (frontmatter line 4), so no negative verdict leaves the history. However, any accepted, nonblocking findings that only the superseded branch records disclosed will not appear in the pushed history unless the fresh records carry them.",
      "recommendation": "The fresh whole-branch record should carry forward the still-valid findings of the superseded branch records, with their ids, and say that the originals are held privately and why. This docs record carries the 16 docs findings.",
      "blocking": false
    }
  ],
  "rationale": "The documentation correction under review is byte-identical to the one approved earlier. The only change below it is the parent commit, which was rebuilt without a superseded branch-review record and its invocation. Product content is unaffected: those files are review-log entries, which are not part of any product patch, not shipped in the npm package, and not referenced by the documentation. The README and CHANGELOG text therefore says the same thing, and is true or false for the same reasons, as before. All sixteen earlier findings stand or are resolved, and none is blocking. A follow-up Windows probe strengthens the earlier downgrade of the npm-configuration concern: npm used the user's own global location there too. The rebuild hides no negative verdict, because every removed record was an approval and the earlier Request Changes records remain. Three record-keeping items remain for later steps: update the internal release plan to the rebuilt identities, check the reused commit message before the next commit, and have the final whole-branch record carry forward the findings from the superseded branch records."
}
```
