---
type: change-review
fingerprint: v2 push 8bd2df179d85de441de33cc57b144a650e49e2c9 66b33582a766a171f119715c1e419d364ef377ed8afaa97f3df1731976c68103 f3364a8201c00e5cbfb6dc1ef4dde2ffae3b9c2e1555ed642969ac6e6e2770fb
verdict: Approve
---
```json
{
  "review_id": "v201-change-opposition-933705fa-20261220T033044Z",
  "invocation": "docs/review-log/invocations/1797736853065-933705fa96974f5a8c8964d9c5018ca4.json",
  "scope": "committed branch and ordered content patches",
  "reviewer": "claude-opposition:claude-opus-5-5:v201-change-review-933705fa",
  "completed_at": "2026-12-20T03:30:44Z",
  "covered": [
    {
      "commit": "77ad89c2dfd7b3bb45a95b73979e21b9145970fc",
      "parent": "8bd2df179d85de441de33cc57b144a650e49e2c9",
      "patch": "98be10e28a3c95d9aab639a8ea96a4aed866964388168d54105b901d06b085ef"
    },
    {
      "commit": "7d409b63a5ebb17a6e388ce60e4b6131ef7db1db",
      "parent": "77ad89c2dfd7b3bb45a95b73979e21b9145970fc",
      "patch": "0b4e231ab37ab26377b5b405f9a2b3fc495ce584736fd3be0448f67fc0cbadb5"
    },
    {
      "commit": "3ac67f87ac7083b8dc38a9d7235011c7a54b41e3",
      "parent": "7d409b63a5ebb17a6e388ce60e4b6131ef7db1db",
      "patch": "48bf5ff545397bb002047c47c295183b0f01e441f24d9d907e8403f83969b303"
    }
  ],
  "findings": [
    {
      "id": "OPP-1",
      "severity": "Info",
      "location": ".github/workflows/review.yml; probe-workflows.txt:5; probe-runners.txt:1",
      "evidence": "Carried from the first and second branch reviews (same item). Opening a PR would start the self-hosted AI review and post model output publicly. Contained today: AI Code Review and Calibration are disabled_manually and 0 runners are registered (rechecked for this review).",
      "recommendation": "Check both again just before the push.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Info",
      "location": "memory-bank/progress.md:27-29; docs/review-log/2026-12-17-a3f4a49-code-review.md",
      "evidence": "Carried from the first and second branch reviews. Public text says an unreleased next major version exists and handles subfolders differently. Planning information, not security detail. Content unchanged.",
      "recommendation": "Owner decision; acceptable.",
      "blocking": false
    },
    {
      "id": "OPP-3",
      "severity": "Info",
      "location": "tests/unit/toolPath.test.ts:43-45",
      "evidence": "Carried from the first branch review. A test comment explains that some hosts set an environment variable that hides the corrected problem. No private content. Unchanged.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "D-1",
      "severity": "Info",
      "location": "CHANGELOG.md [2.0.1] consumer notes, last bullet",
      "evidence": "Carried. The note that the VS Code extension bundles affected 1.15.0 is already readable from the public extension manifest.",
      "recommendation": "Owner decision in the release sequence.",
      "blocking": false
    },
    {
      "id": "D-2",
      "severity": "Info",
      "location": "tests/unit/toolPath.test.ts; tests/unit/shell.test.ts; src/utils/shell.ts comments",
      "evidence": "Carried. The regression tests and comments show the corrected problem classes with harmless programs; they are the most specific public material.",
      "recommendation": "Push and publish in one sitting.",
      "blocking": false
    },
    {
      "id": "D-3",
      "severity": "Info",
      "location": "docs/review-log/2026-12-17-{a3f4a49,14e7585,ac4e85d,a624dec}-code-review.md",
      "evidence": "Carried and re-read for this review. Neutral wording, pointers to private reports, no reproduction steps, paths or personal data.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "D-4",
      "severity": "Info",
      "location": "CHANGELOG.md:8",
      "evidence": "Carried. The [2.0.1] heading is dated 2026-12-17, before the release. Changing it changes approved content.",
      "recommendation": "Owner decision.",
      "blocking": false
    },
    {
      "id": "D-5",
      "severity": "Low",
      "location": "docs/review-log/2026-12-18-4311fa0-code-review.md:24-29",
      "evidence": "Carried from the second branch review. The record states the npm 12 audit limitation plainly, before the advisory. Pre-existing in 2.0.0 and visible to the user.",
      "recommendation": "Accepted; do not edit the record. Release communication states it at the same level.",
      "blocking": false
    },
    {
      "id": "D-6",
      "severity": "Info",
      "location": "docs/review-log/2026-12-18-4311fa0-code-review.md:26,130,138,144",
      "evidence": "Carried. Private evidence files are named by relative name only; no machine path, no content.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "D-7",
      "severity": "Info",
      "location": "docs/review-log/2026-12-20-7ab4bde-code-review.md:19,139,147,155",
      "evidence": "Re-targeted. The original subject, record 7c03e24, is superseded and not in this history. Its replacement 7ab4bde says in neutral terms that npm refuses a project's own global-location setting, and names internal plan and probe file names and local git metadata lines. It contains no absolute paths, reproduction steps or secrets (records scan: 0 leaks).",
      "recommendation": "None; records are not rewritten.",
      "blocking": false
    },
    {
      "id": "D-8",
      "severity": "Info",
      "location": "CHANGELOG.md:38-44; commit 3ac67f8 message",
      "evidence": "Carried. Public text says the 2.0.0 command, if not replaced, still builds and starts ACR from the open project. That is what users need in order to act, and it is no more specific than the existing Security bullets.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "OPP2-1",
      "severity": "Medium",
      "location": "scripts/postinstall.mjs:30-53; CHANGELOG.md:38-46; README.md:213-238",
      "evidence": "RESOLVED. This is the second branch review's OPP2-1, not the documentation review's OPP2-1 in 7ab4bde. Speculation that npm 12 blocks the package's own install script, leaving the 2.0.0 /ai-review command in place. It was confirmed and then documented by 3ac67f8.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "OPP2-2",
      "severity": "Low",
      "location": "RELEASE-SEQUENCE.md steps 5 and 7 (internal plan)",
      "evidence": "RESOLVED. This is the second branch review's OPP2-2. The plan now checks npm@latest on tag day and names where S-2 is communicated. The remaining stale identities are tracked under OPP3-4.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "OPP3-1",
      "severity": "Info",
      "location": "README.md:194",
      "evidence": "Carried. The Windows example path in the MCP configuration uses a generic placeholder user name that this branch adds. Not personal data.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "OPP3-2",
      "severity": "Info",
      "location": "commit headers of 77ad89c, 7d409b6, 3ac67f8",
      "evidence": "Carried, INFERRED. Pushing publishes author and committer identity. The re-creation kept the author identity, and the identity is the one already used in previously pushed commits. Not verified by this reviewer.",
      "recommendation": "Drop, or decide separately on a no-reply address for future commits.",
      "blocking": false
    },
    {
      "id": "OPP3-3",
      "severity": "Low",
      "location": "ADVISORY-DRAFT.md:29-30,52,96 (internal draft); CHANGELOG.md:26-27,38-44",
      "evidence": "RESOLVED. The advisory draft now lists the /ai-review exposure, includes the project-copy sentence, and has a deprecation variant that points to replacing /ai-review.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "OPP3-4",
      "severity": "Info",
      "location": "RELEASE-SEQUENCE.md:1-4,9-11,25-26 (internal plan)",
      "evidence": "PARTLY RESOLVED. A banner marks 9f92269, 6322521 and the third branch review as superseded, but the body still describes the branch as ending at 9f92269.",
      "recommendation": "Refresh the facts to 7d409b6, 3ac67f8 and R' after this review.",
      "blocking": false
    },
    {
      "id": "OPP3-5",
      "severity": "Low",
      "location": "README.md:230,237",
      "evidence": "Carried, SPECULATIVE. With several Node installs, the copy blocks could copy from a different npm that still holds 2.0.0. Not tested. Operational acceptance checks the installed file's hash.",
      "recommendation": "Drop, or advise running the copy in the terminal used for the upgrade.",
      "blocking": false
    },
    {
      "id": "OPP3-6",
      "severity": "Info",
      "location": "scripts/_review-evidence-check.py:168,268-270,275-279",
      "evidence": "Premise VERIFIED: review records are excluded from canonical_patch, so a record-only commit adds no row and leaves the push fingerprint unchanged. Still open: this review cannot cover its own completion record or the final commit's message, which become public at push.",
      "recommendation": "Keep the final commit to the two record files with a neutral message, and run the trusted records scan on both before pushing.",
      "blocking": false
    },
    {
      "id": "OPP3-7",
      "severity": "Info",
      "location": "src/cli/index.ts:515",
      "evidence": "Carried. The update reminder names only the install command, so with npm 12 later upgrades leave the previous /ai-review in place. Since 2.0.1 the command is only stale, not unsafe. Covered by A-1 of the documentation review.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "J2-1-3",
      "severity": "Info",
      "location": "commit messages of 77ad89c, 7d409b6, 3ac67f8; CHANGELOG.md [2.0.1]; tests/unit/toolPath.test.ts:234-245",
      "evidence": "Carried with updated ids. Each message matches its diff. The messages of 7d409b6 and 3ac67f8 are byte-identical to the originals they re-create (commit-messages.txt).",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "J2-4",
      "severity": "Low",
      "location": "CHANGELOG.md:26-27",
      "evidence": "Carried as the documentation review's OPP-2, accepted by the owner. Location corrected: the superseded record cited lines 70-71. The older Security bullet understates when the 2.0.0 command builds the project; the new bullet at lines 38-44 is accurate.",
      "recommendation": "Accepted; no change.",
      "blocking": false
    },
    {
      "id": "J4-1",
      "severity": "Info",
      "location": "RELEASE-SEQUENCE.md step 8 (internal plan)",
      "evidence": "Carried. Both rollback targets are affected versions, so a rollback restores availability only, not safety.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "S-FIX-1",
      "severity": "Info",
      "location": "tests/unit/secretsAgent.test.ts:136",
      "evidence": "Re-verified on this head. The trusted snapshot completed with cleanup complete and one hit, a test fixture identical in 8bd2df1. Records scan over 14 files and default-rules scan over 3 commits: 0 leaks.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "T4-1",
      "severity": "Low",
      "location": "tests/unit/shell.test.ts:243-247; tests/unit/cli.test.ts:12-16; tests/unit/mcp/tool.test.ts:14-18",
      "evidence": "Carried from round 4. No test fully pins the program and environment of the git version call.",
      "recommendation": "Optional assertion later.",
      "blocking": false
    },
    {
      "id": "A-1",
      "severity": "Medium",
      "location": ".github/workflows/release.yml:26",
      "evidence": "Carried, INFERRED. CI uses npm 11, while Release installs npm@latest, currently 12.2.3 (probe-npm-latest.txt:1). The Release checks were recorded passing with 12.2.3.",
      "recommendation": "Backlog: pin npm or align CI. Check npm@latest on tag day.",
      "blocking": false
    },
    {
      "id": "S-2",
      "severity": "Medium",
      "location": "src/core/agents/dependencies.ts:43-49",
      "evidence": "Carried, pre-existing in 2.0.0. With npm 12, npm audit declines lockfiles that contain git dependencies. ACR reports this visibly as a fallback.",
      "recommendation": "Owner decision recorded: state it in the release communication.",
      "blocking": false
    },
    {
      "id": "NPM12-LOW",
      "severity": "Low",
      "location": "tests/unit/toolPath.test.ts:234-245; src/utils/shell.ts:36",
      "evidence": "Carried. S-1, C-1, T-3, M-1, O-1 and O-2 of the npm 12 test review, as recorded in docs/review-log/2026-12-18-4311fa0-code-review.md: test precision, message duplication and evidence format, no product effect. O-2 still applies: this review's manifest records npm12_tarball_sha256 with a leading backslash.",
      "recommendation": "As recorded in the 4311fa0 record.",
      "blocking": false
    },
    {
      "id": "DOCS-16",
      "severity": "Low",
      "location": "docs/review-log/2026-12-20-7ab4bde-code-review.md",
      "evidence": "Carried. The documentation review's findings now live in the 7ab4bde record (it replaced 7c03e24): the 16 originals, S-1 to OPP-4, plus OPP2-1 to OPP2-3, all non-blocking. Their status: OPP2-1 is partly resolved (see OPP3-4). OPP2-2 is resolved: the re-created message names no superseded identity. OPP2-3 is discharged by this record.",
      "recommendation": "As recorded.",
      "blocking": false
    },
    {
      "id": "OPP4-1",
      "severity": "Info",
      "location": "commits 7d409b6, 3ac67f8; docs/review-log/2026-12-20-7ab4bde-code-review.md:12",
      "evidence": "VERIFIED from the brief and the records. Re-creation kept the original author dates (3ac67f8: 2026-12-19 00:27 UTC). The committer dates are 2026-12-20 03:09 and 03:19 UTC, which show as the evening of 2026-12-19 in the committer's own time zone. 3ac67f8 contains a review record completed at 2026-12-20 03:15 UTC, after its author date.",
      "recommendation": "State the reconstruction date as 2026-12-20 UTC and explain the difference, as this record does.",
      "blocking": false
    },
    {
      "id": "OPP4-2",
      "severity": "Info",
      "location": "scripts/_review-evidence-check.py:90,113-116,139,144,270,337,346",
      "evidence": "VERIFIED by reading the code. contain() accepts the final record-only commit only if: covered equals exactly the three rebuilt rows in order; finding ids are unique; no finding blocks; scope and fingerprint equal the invocation's; the invocation starts no later than the completion; the file date is the completion's UTC date; and the commit adds nothing but the two record files. The tracked task-contract file has an unstaged change; staging it would add a product row. Every violation refuses the push.",
      "recommendation": "Commit only the invocation and the completion. Run the local contain check before the push.",
      "blocking": false
    },
    {
      "id": "OPP4-3",
      "severity": "Low",
      "location": "ADVISORY-DRAFT.md:64; RELEASE-SEQUENCE.md:117-118,126 (internal)",
      "evidence": "VERIFIED. The advisory draft says the copy blocks match the README and CHANGELOG 'in commit 9f92269'. That commit is superseded and will never be public. Published as drafted, the advisory would point readers to a commit that does not exist in the repository. Content is identical, so only the reference is wrong.",
      "recommendation": "Before publishing, cite 3ac67f8 or the merge commit, or drop the commit id.",
      "blocking": false
    },
    {
      "id": "OPP4-4",
      "severity": "Info",
      "location": "docs/review-log/2026-12-20-7ab4bde-code-review.md; docs/review-log/2026-12-18-4311fa0-code-review.md; scripts/_review-evidence-check.py:113",
      "evidence": "VERIFIED. The same ids mean different things in different public records. OPP2-1 and OPP2-2 here come from the second branch review, while in 7ab4bde they belong to the documentation review. S-1, C-1, T-3 and M-1 appear in both 4311fa0 and 7ab4bde; OPP-1 and OPP-2 likewise. The gate enforces unique ids only within one record.",
      "recommendation": "Read each id together with its record. This record names the source review in the evidence.",
      "blocking": false
    },
    {
      "id": "OPP4-5",
      "severity": "Info",
      "location": "PROCEDURE.md:5-11; manifest.json coverage_assignment",
      "evidence": "VERIFIED. Scope was reduced: Jobs 1-8 were reused from the third branch review because every patch is identical. The author ran every probe, scan and comparison, and this reviewer had no shell and ran nothing. Patch identity rests on the author's comparison and on hashes consistent with it (history rows equal the third review's covered rows; packet labels at the same lines; 47 file diffs each).",
      "recommendation": "Read this approval as review of recorded evidence, not independent execution.",
      "blocking": false
    }
  ],
  "rationale": "The branch is 2.0.0 (8bd2df1) plus three commits, and each carries exactly the content an earlier review approved. 77ad89c is the original commit, unchanged. On 2026-12-20 (UTC), 7d409b6 and 3ac67f8 re-created the original commits a3ae413 and 9f92269. They kept the original messages, byte for byte, and the original author dates (2026-12-18 in the author's time zone; for 3ac67f8, 2026-12-19 00:27 UTC). Only their committer dates are new: 2026-12-20, 03:09 and 03:19 UTC, which local-time displays may show as the evening of 2026-12-19. For that reason 3ac67f8 contains a documentation review record completed after its author date. The approved product and documentation content is unchanged. The per-commit patches (98be10e2\u2026, 0b4e231a\u2026, 48bf5ff5\u2026) and the final diff from 2.0.0 (66b33582\u2026) are identical to the ones the earlier reviews approved. Between the original and the rebuilt documentation commit, only review records differ.\n\nThe history was rebuilt because the pre-push evidence gate correctly refused the original. The gate accepts an approving whole-branch record only in a commit that adds nothing but review records, placed directly after the head it reviewed. Two such records had been committed inside the next product commit. The owner kept the gate unchanged and authorized a bounded rebuild. Four superseded records, all with verdict Approve, are therefore not in this history:\n- a9c4815, first branch review, with invocation 0f64b250;\n- 0d3703b, second branch review, with invocation 13357cd5;\n- 7c03e24, documentation review on the old parent, with invocation da9c456c, replaced by 7ab4bde;\n- 9995008, third branch review, with invocation 6dcf9b2c. It was never in a pushed history.\n\nThey are preserved privately and unmodified, together with the original history (tip 6322521). The first two could not be placed validly without changing commit parents, and the last two bound commit ids that changed. No negative verdict was removed: the Request Changes records a3f4a49, 14e7585 and ac4e85d remain in 77ad89c.\n\nThis record carries forward the findings of the superseded branch reviews that are still valid, with their original ids. Valid on this state: OPP-1, OPP-2, OPP-3, D-1 to D-6, D-8, OPP3-1, OPP3-2, OPP3-5, OPP3-7, J2-1-3, J2-4 (location corrected), J4-1, S-FIX-1, T4-1, A-1, S-2, NPM12-LOW and DOCS-16. Resolved: OPP2-1 and OPP2-2 of the second branch review, and OPP3-3. Partly resolved: OPP3-4. Premise verified, pre-push scan still open: OPP3-6. Obsolete as written and re-targeted to its replacement record: D-7. The documentation findings stay in the 7ab4bde record. New items are informational, plus one Low:\n- OPP4-1: date wording;\n- OPP4-2: the conditions the final record-only commit must meet;\n- OPP4-3 (Low): the advisory draft cites a superseded commit;\n- OPP4-4: finding ids repeat across records with different meanings;\n- OPP4-5: reduced independence.\nNone blocks.\n\nThe public history contains no credentials, private paths, personal data or reproduction steps. The secret snapshot's single hit is a known test fixture, and the records and default-rule history scans found nothing. The most specific public material is still the regression tests, so push and npm publication should happen in one sitting. The reviewer read recorded evidence and code only and ran nothing, so this approval is not an independent execution of the tests or a recomputation of the hashes."
}
```
