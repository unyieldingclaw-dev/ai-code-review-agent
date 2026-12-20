---
type: code-review
fingerprint: v2 commit 66b996bc01c032c05f4792c6e4cf0fc2eded9d81 a746526c0e25b74146f4363dea30656b30b75c5bb1b618b98985faf205ca75b0
verdict: Approve
---
```json
{
  "review_id": "retire-ext-code-opposition-2-20261220T055332Z",
  "invocation": "docs/review-log/invocations/1797744674099-d4745c7a5fb24a6db6c7811d93376ebb.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:claude-opus-5-5:retire-vscode-extension-code-review-2",
  "completed_at": "2026-12-20T05:53:32Z",
  "covered": [],
  "findings": [
    {
      "id": "OPP-1",
      "severity": "Medium",
      "location": "memory-bank/techContext.md:133-140 (unchanged; frontmatter last-reviewed and Last Updated bumped at packet.patch:321-331); memory-bank/progress.md:37,53 (added); packet.patch:272-274 (removed)",
      "evidence": "VERIFIED. techContext.md:133: '`ai-review-agent` on PATH is an `npm link` symlink to this working tree, not the registry build', with :139 'measurement taken through the linked binary'. The packet adds progress.md:37 'Accepted 2026-12-20 as the operational install: npm global with --ignore-scripts' and :53 'the operational ACR has been the npm package since 2026-12-15, never `npm link`'. At HEAD no memory-bank file said this: `git grep -n -i -E 'npm global|operational install' HEAD -- memory-bank` returned nothing. The packet also removes the only progress.md sentence that agreed with techContext ('The linked `ai-review-agent` reads its version...'). It bumps techContext's last-reviewed and Last Updated to 2026-12-20 while leaving :133. Live state: the global npm module directory for ai-review-agent is a regular directory, not a junction, and its package.json version is 2.0.1, so techContext:133 is false. CLAUDE.md's authority order ranks techContext above progress, so the stable tier states the wrong operational install and now has a lower-tier contradiction with a fresh review date. Pre-existing staleness since 2026-12-15; the contradiction and the false currency date are introduced here. No runtime or gate effect.",
      "recommendation": "Owner's disposition (Medium, so Fix or Backlog, not a default Drop). Either correct techContext.md:133-140 to describe the npm-global operational install (one short paragraph; outside the authorized techContext hunk, so it needs explicit authorization and changes the packet), or Backlog it as the first item of the post-merge correction. Do not apply COR-N2's restore, which would deepen the contradiction.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Low",
      "location": "CHANGELOG.md:13 (packet.patch:43); ../ADVISORY-CORRECTION.md proposed text",
      "evidence": "VERIFIED. 'The repository's history and the source archives of earlier releases, including v2.0.1, still contain both.' Per-tag `git cat-file -e <tag>:<path>`: v1.2.0 to v2.0.1 (16 tags) contain both the .vsix and the source; v0.4.0 to v1.1.0 (9 tags) contain the source only; v0.3.0 contains neither. The source in the v1.15.0 tag and earlier declares \"ai-review-agent\": \"^1.0.0\"; only the v2.0.1 tag pins 1.15.0. So '1.15.0' describes the final source, and older-source builds resolve within ^1, which is still below 2.0.1 and still affected. The wording over-warns, which is the safe direction; no user is under-warned.",
      "recommendation": "In the post-merge advisory and release-notes correction, optionally say 'source archives of earlier releases (v1.2.0 to v2.0.1 include the prebuilt file; v0.4.0 onward include the source)'. Keep the historical-archive warning. No change to this packet needed.",
      "blocking": false
    },
    {
      "id": "OPP-3",
      "severity": "Info",
      "location": "CHANGELOG.md:9-14 (packet.patch:38-44); memory-bank/progress.md:27-28; package.json (packet.patch:357)",
      "evidence": "VERIFIED. Claims checked: (a) 'no GitHub release carried it': `gh api .../releases --paginate` lists 26 releases, each with assets=0. (b) 'committed here in June 2026': `git log -- vscode-extension/ai-review-agent-0.6.0.vsix` shows a2bdea0 2026-06-25. (c) 'no local install': the VS Code and Cursor user extension directories have 0 entries matching ai-review or the publisher. (d) package equivalence: HEAD package.json and README.md hashes equal the published-side hashes in package-equivalence-round2.txt, and the index hashes equal the candidate side, so the packaged package.json difference is exactly the one staged line.",
      "recommendation": "None. Record as reused evidence. (a) moves from INFERRED to VERIFIED.",
      "blocking": false
    },
    {
      "id": "OPP-4",
      "severity": "Info",
      "location": "eslint.config.js:9 (packet.patch:162); .prettierignore (packet.patch:24); vitest.config.ts:14 (packet.patch:412)",
      "evidence": "INFERRED for ESLint, VERIFIED for the others. With 'vscode-extension/**' removed, flat-config ignores such as 'dist/**' are relative to the config file, so a bare `eslint .` in the local tree would now lint the ignored leftover vscode-extension/dist/extension.js. Contained: lint:eslint is `eslint src/ tests/` (package.json); `git grep --cached -n -E 'eslint|prettier' -- .claude/settings.json scripts` found no hook running eslint, and .git/hooks has no active hook. Leftovers are absent from clones and CI. Prettier: .prettierignore keeps 'node_modules/' and 'dist/', which match at any depth. Vitest: `vitest run tests/unit` filter; dist holds only extension.js and extension.js.map; node_modules is excluded by '**/node_modules/**'.",
      "recommendation": "Drop: contained, no reachable defect in any scripted path.",
      "blocking": false
    },
    {
      "id": "COR-N1",
      "severity": "Low",
      "location": "CHANGELOG.md:14 (packet.patch:44); memory-bank/progress.md:30 (packet.patch:245)",
      "evidence": "Agreed. 'The npm package does not change' is contradicted by the package comparison (README.md, package.json, two comment-only JS files, three maps differ). 'Shared code was untouched' is likewise broader than the comment edits in src/.",
      "recommendation": "Reword in the post-merge correction ('runtime code does not change'). It propagates into public text, see Q4.",
      "blocking": false
    },
    {
      "id": "COR-N2",
      "severity": "Low",
      "location": "memory-bank/progress.md 2.0.0 entry (packet.patch:266-277)",
      "evidence": "Revised from Medium. The deleted sentence describes a linked checkout; the operational install is a non-linked global npm directory at v2.0.1, and progress.md:53 says 'never `npm link`'. See OPP-1.",
      "recommendation": "Do not restore verbatim. Resolve through OPP-1's disposition.",
      "blocking": false
    },
    {
      "id": "COR-N3",
      "severity": "Low",
      "location": "memory-bank/activeContext.md:143 (packet.patch:210-211)",
      "evidence": "Revised: false positive. The passage records the latest immutable release tag by design; `git rev-parse v2.0.1^{commit}` = 66b996bc...; 6e2ed34 survives at systemPatterns.md:204.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "COR-N4",
      "severity": "Low",
      "location": "src/cli/formatter.ts:152; scripts/reviewIncompleteness.cjs:42; tests/unit/reviewIncompleteness.test.ts:101",
      "evidence": "Agreed on the facts: 'call ... and got nothing' and 'the vscode copy checks `> 0`' mix present tense into a historical narrative; the brief's 'past-tense' label is inaccurate. The owner kept these comments on purpose. No behaviour effect.",
      "recommendation": "Drop with the clause 'comment-only historical narrative, kept by owner decision'; correct the premise in the review record.",
      "blocking": false
    },
    {
      "id": "COR-N5",
      "severity": "Info",
      "location": "memory-bank/activeContext.md (150 lines)",
      "evidence": "Duplicate of MNT-1; re-derived 150, and ci.yml uses `[ \"$n\" -gt \"$max\" ]` with max 150.",
      "recommendation": "See MNT-1.",
      "blocking": false
    },
    {
      "id": "COR-R1-F2",
      "severity": "Low",
      "location": "CHANGELOG.md:16 ('## [2.0.1] \u2014 2026-12-17')",
      "evidence": "Open, deferred by the owner to the post-merge release-notes correction; not in this packet.",
      "recommendation": "Apply in the post-merge correction.",
      "blocking": false
    },
    {
      "id": "COR-R1-F7",
      "severity": "Info",
      "location": ".claude/contracts/active-task.json",
      "evidence": "`git status --short` shows ' M' (unstaged), not in the packet.",
      "recommendation": "Keep it out of the commit.",
      "blocking": false
    },
    {
      "id": "MNT-1",
      "severity": "Low",
      "location": "memory-bank/activeContext.md",
      "evidence": "Re-derived: 150 lines in the index, 148 at HEAD. CI passes at 150 (-gt); memory-bank/README.md guidance says to leave headroom.",
      "recommendation": "Owner decides: accept 150, or move one dated detail to progress.md.",
      "blocking": false
    },
    {
      "id": "MNT-2",
      "severity": "Low",
      "location": "CHANGELOG.md:14 (packet.patch:44)",
      "evidence": "Duplicate of COR-N1.",
      "recommendation": "As COR-N1.",
      "blocking": false
    },
    {
      "id": "MNT-3",
      "severity": "Info",
      "location": "README.md:172-173",
      "evidence": "Revised: false positive. 'comes with an older ACR ... uninstall it if you built or installed it' refers to existing installed and archived copies, which still bundle the older ACR; the present tense is accurate.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "MNT-4",
      "severity": "Info",
      "location": "memory-bank/progress.md:224-229",
      "evidence": "Agreed: the 2026-08-31 entry gained '(retired 2026-12-20)' while keeping 'SIX'. Dated, not misleading.",
      "recommendation": "Drop or accept; add no more annotations to dated entries.",
      "blocking": false
    },
    {
      "id": "MNT-5",
      "severity": "Info",
      "location": "src/core/schema.ts:433-439; scripts/reviewIncompleteness.cjs:42-46",
      "evidence": "Agreed: the 'three copies agree' wording is historical residue, kept on purpose.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "MNT-R1-4",
      "severity": "Low",
      "location": "memory-bank/progress.md:31 (packet.patch:246)",
      "evidence": "'The advisory and the v2.0.1 release notes are corrected after the merge.' is future tense and becomes stale once the correction is done.",
      "recommendation": "Update in the post-merge correction's memory-bank record (fold into the next substantive memory-bank change).",
      "blocking": false
    },
    {
      "id": "MNT-R1-5",
      "severity": "Info",
      "location": "docs/review-log/invocations/1797743773134-*.json, 1797744674099-*.json (staged A)",
      "evidence": "Both are six-field invocation JSON with no sensitive content (read with git show :path). Staging both is consistent with the owner's 'preserve interrupted invocation evidence'.",
      "recommendation": "Commit-boundary decision recorded by the orchestrator.",
      "blocking": false
    },
    {
      "id": "MNT-R1-10",
      "severity": "Info",
      "location": "memory-bank/*.md dates (2026-12-20)",
      "evidence": "The invocation started_at is 2026-12-20T05:31Z (UTC); the local date was 2026-12-19.",
      "recommendation": "Owner confirms the UTC dating convention; Drop otherwise.",
      "blocking": false
    },
    {
      "id": "TST-F-R2-1",
      "severity": "Low",
      "location": "tests/unit/reviewIncompleteness.test.ts:101; src/cli/formatter.ts:152",
      "evidence": "Duplicate of COR-N4; factual premise correct.",
      "recommendation": "As COR-N4.",
      "blocking": false
    },
    {
      "id": "TST-F-R2-2",
      "severity": "Info",
      "location": "review2/verify-supplement/package-equivalence-round2.txt",
      "evidence": "Revised: resolved. The file lists published and candidate hashes for githubAnnotations.js and .js.map; the comment-stripped diff is IDENTICAL; the map key difference is ['mappings']; the .d.ts.map difference is [].",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "TST-F-R2-3",
      "severity": "Info",
      "location": "review2/verify-supplement/memory-bank-size.txt; .github/workflows/ci.yml:65,75",
      "evidence": "Revised: resolved by recorded evidence; re-derived 150/275/198/257 lines against the ci.yml limits.",
      "recommendation": "At-cap decision under MNT-1.",
      "blocking": false
    },
    {
      "id": "TST-R1-T5",
      "severity": "Low",
      "location": "tests/unit/chunkRunner.test.ts:1687; .github/workflows/ci.yml:13",
      "evidence": "Pre-existing: skipIf(history === 'absent') with a shallow default checkout; not introduced or affected by this packet.",
      "recommendation": "Backlog only if the owner names it; out of scope here.",
      "blocking": false
    },
    {
      "id": "ARC-N1",
      "severity": "Low",
      "location": "memory-bank/progress.md:224-229",
      "evidence": "Same lines as MNT-4.",
      "recommendation": "As MNT-4.",
      "blocking": false
    },
    {
      "id": "ARC-N2",
      "severity": "Info",
      "location": "manifest.json coverage_assignment; staged invocation records",
      "evidence": "The packet excludes the invocation records by construction (prepare.sh uses _canonical_product_patch; the staged diff minus docs/review-log/invocations equals the packet). I read both records: metadata only.",
      "recommendation": "Note in the review record that they were checked as metadata.",
      "blocking": false
    },
    {
      "id": "ARC-N3",
      "severity": "Info",
      "location": ".github/workflows/review.yml:152; src/mcp/formatter.ts:171; tests/unit/formatters/markdown.test.ts:216",
      "evidence": "Pre-existing 'four-formatter rule' label; accurate about the four formatters.",
      "recommendation": "Drop; outside the authorized edits.",
      "blocking": false
    }
  ],
  "rationale": "No finding in any domain or from Opposition reaches the blocking bar (High or above, with VERIFIED or INFERRED basis). The change removes a never-distributed, security-affected editor extension and its build and test wiring. It does not alter runtime behaviour. Inspection confirms that the extension had no code dependency in either direction with the shared tool. A per-file comparison of the packaged tool against the published release shows only documentation, one removed development script, comment-only compiled differences and source-map positions; the two files the Opposition could check from source control are re-derived above. The public claims about the extension were checked against source history, release assets and registry state: two distributed forms bundling different affected versions, never published, no release asset, retained in history and old archives.\n\nOne Medium defect the domain reviews missed is left to the owner's disposition: the stable-tier memory-bank file still describes a linked development install, contradicting the operational-acceptance record this change adds. It affects only project memory, not the product or any gate. Several wording imprecisions should be fixed in the planned post-merge public correction. Step 3.5 verified nothing: its checks are absent from this repository."
}
```
