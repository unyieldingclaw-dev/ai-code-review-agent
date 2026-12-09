---
type: code-review
fingerprint: v2 commit 897c2c20bf2fe615de396411c53a5ab88e557383 5250b348cc8beef4f25d1ad25e19fad03fe2cf43ee79e1253d2f254da790d388
verdict: Needs Discussion
---
```json
{
  "review_id": "code-review-binary-patch-omission-5250b348",
  "invocation": "docs/review-log/invocations/1796744142709-9795b20b36024d15a50581fd149ff85c.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:opus (opposition subagent), /code-review Step 5, orchestrated by claude-opus-5-5",
  "completed_at": "2026-12-08T15:48:24Z",
  "covered": [],
  "findings": [
    {
      "id": "C1",
      "severity": "High",
      "location": "src/core/diffSplit.ts:129-131 (reverse-block attempt and `if (end === lines.length)`); producer at .claude/commands/change-review.md:117 (bash) and :162 (PowerShell); tests/unit/chunkRunner.test.ts:957",
      "evidence": "[Correctness, REVISED by Opposition from Medium/false to High/true; VERIFIED; confidence High] Domain probe: a trailer or a single blank line after the last binary block makes the section malformed and byte-identical. Opposition rebuilt the lost branding packet BYTE-EXACTLY: p122.diff (sha256 35cb222d...963d) + a blank line + 'commit 88a65cbde603224d41eadb4fc0fd158b03486e81' + p122.diff hashes to 4df69ae5c3111d0d69b50dfce37ae8452dc0187cc93aebb6b43d5a5e524c5ec2 (66,418 lines), the recorded packet hash. That separator is what change-review.md:117/:162 appends after the net patch and after every non-final commit patch. Replayed through the staged build with a REAL SwarmRunner (stub provider, agents [security], maxDiffLines 2000): 'prepared 3 chunk(s)', chunk 2/3 is 20,449 lines, the runner prints the malformed WARNING then 'Diff truncated: 18449 of 20449 lines', and the largest prompt sent was 140,271 characters containing base85 data (1 prompt). The unchanged section is assets/branding/logo-original.png; its last lines are the block terminator, the separator blank, and the 'commit <sha>' line. ACR itself never produces binary patches: src/cli/index.ts:500-505 runs plain git diff (no --binary); a grep for --binary over src/, scripts/ and .claude/commands/ hits only the review-packet builders (code-review.md:136, change-review.md:145, _review-gate-lib.ps1:87, _review-evidence-check.py:168, _secret-snapshot.py:355). So the review packets are the only source of GIT binary patch input, and every /change-review packet with a binary section directly before a commit separator reproduces the motivating failure. Spec-compliant with approved R3 ('nothing after the last block'), so the defect is in the requirement, not in the code's fidelity to it. Not a regression: the section is byte-identical to HEAD behaviour and a WARNING is printed.",
      "recommendation": "Human call: amend R3. Recommended: once the forward (and optional reverse) block parses, replace only marker-through-last-block-terminator with the placeholder and keep every following line byte-identical (and keep the forward result if a reverse parse fails), so nothing after the last block is ever removed and concealment stays impossible by construction. Add a test built the way change-review.md:113-118 builds packets (net patch + blank + 'commit <sha>' + commit patch, binary section last), and turn chunkRunner.test.ts:957 into a kept-trailing-lines case. Alternative: explicitly accept and record that /change-review packets keep the failure for a binary section that precedes a commit separator.",
      "blocking": true
    },
    {
      "id": "OPP-1",
      "severity": "Medium",
      "location": "src/core/runner.ts:330-333 (not in packet); tests/unit/chunkRunner.test.ts:995-1004 and :1075-1107",
      "evidence": "[Opposition / cross-domain; VERIFIED; confidence High] Under --chunk, a chunk the runner truncates prints 'Use --chunk to review the whole diff in 11 passes' (observed verbatim in the real-runner replay, chunk 2/3). That is a coverage claim on --chunk stderr, which R1 forbids, and the advice is wrong in context: the run is already chunked and splitByFileBoundary never splits a section (diffSplit.ts:16-18). The new no-coverage-claim test asserts on a stub runner only, so it cannot see runner text; the real-runner test at :1075 includes this exact message in its warn lines and does not check it. The domains' 'full coverage' grep (M1-M3) missed it because the phrase is 'review the whole diff'.",
      "recommendation": "Under --chunk, suppress or reword the runner's hint (for example: this file alone exceeds --max-lines and --chunk cannot split a file) and extend the no-coverage assertion to the real-runner test. Out of packet: needs scope confirmation.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:144-145",
      "evidence": "[Opposition; VERIFIED (real-runner replay); confidence High] On the byte-exact motivating packet the summary reads 'text truncated in 1 chunk(s) (18449 prepared lines excluded)' although the truncated content is the preserved malformed base85 of logo-original.png. The malformed count (1) appears later in the same line and the runner WARNING precedes it, so the facts are present but the label misattributes them.",
      "recommendation": "Label it 'truncated in N chunk(s)' or 'prepared lines truncated' without 'text'. Moot for this packet if C1 is fixed.",
      "blocking": false
    },
    {
      "id": "OPP-3",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:111",
      "evidence": "[Opposition / Maintainability; VERIFIED] The comment still says 'The one-time \"split into N chunks\" line above announces the total once'; the line at :100-102 now reads 'prepared N chunk(s); configured line limit L (--chunk)'.",
      "recommendation": "Update the reference to the 'prepared N chunk(s)' line.",
      "blocking": false
    },
    {
      "id": "OPP-4",
      "severity": "Medium",
      "location": "CHANGELOG.md:6 ([Unreleased]); manifest changed_paths",
      "evidence": "[Opposition / cross-domain; VERIFIED] `git log --oneline -8 -- CHANGELOG.md` shows the recent src/core fixes #102, #98, #85, #84, #83 each touched CHANGELOG.md; the staged set (manifest changed_paths, 6 files) does not. This change alters consumer-visible behaviour: prompt content, the --chunk stderr lines, the exit-code outcome for binary-heavy diffs (C2), and the meaning of truncation.originalLines/keptLines in JSON (now the prepared diff, R5).",
      "recommendation": "Add an [Unreleased] entry covering binary omission, the stderr wording, prepared-count truncation semantics and the C2 outcome change.",
      "blocking": false
    },
    {
      "id": "OPP-5",
      "severity": "Info",
      "location": "domain findings S1, C1, C4, A1, A2, M6, M7",
      "evidence": "[Opposition; VERIFIED] These cited packet.diff line numbers, not post-change file lines (`wc -l src/core/diffSplit.ts` = 175, yet C1 cited :176-193 and A1 :42-200). For diffSplit.ts, file line = packet line - 52; chunkRunner.ts M6 :27-30 is file :96-99, M7 :20-23 is :89-92, S1 chunkRunner :123 is :126. Locations in this record are corrected.",
      "recommendation": "None beyond the corrected locations in this record.",
      "blocking": false
    },
    {
      "id": "S1",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:107-175, src/core/runner.ts:285-287, src/core/chunkRunner.ts:126",
      "evidence": "[Security; INFERRED] Binary omission is signalled only on stderr; R5 keeps JSON fields unchanged, so a JSON-only consumer gets no machine-readable signal that binary content was not reviewed. Not worse than before.",
      "recommendation": "Document that binary non-review is stderr-only.",
      "blocking": false
    },
    {
      "id": "C2",
      "severity": "Low",
      "location": "src/cli/index.ts:441-445, src/core/runner.ts:316-341",
      "evidence": "[Correctness; VERIFIED (mechanism read, CLI not run)] A non-chunk diff that exceeded --max-lines only because of base85 lines used to truncate and exit 3; now the payload is omitted first and the run can exit 0. Exit code values unchanged; outcome for the same input changes. Opposition: correct behaviour (the text now fits and is fully sent; 'Binary files differ' diffs already exited 0), not a defect.",
      "recommendation": "State it in the change summary and CHANGELOG (OPP-4).",
      "blocking": false
    },
    {
      "id": "C3",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:93 vs src/core/runner.ts:274-287",
      "evidence": "[Correctness; VERIFIED (ordering read)] Under --chunk, omission runs on the raw diff before the ignore filter; a binary section in an ignored path is counted in the summary and in prepared chunks though the runner drops it.",
      "recommendation": "Accept or note that --chunk summary counts are pre-ignore.",
      "blocking": false
    },
    {
      "id": "C4",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:115",
      "evidence": "[Correctness; VERIFIED (probe)] split(/(?=^diff --git )/m): the JS ^ anchor also matches after a bare CR; pre-existing in splitByFileBoundary (:20); not reachable from normal git output.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "M1",
      "severity": "Medium",
      "location": "src/cli/index.ts:59 (not in packet)",
      "evidence": "[Maintainability; VERIFIED] The --chunk help says 'split it into multiple full-coverage passes', contradicting the premise R1 corrects.",
      "recommendation": "Reword without a coverage claim.",
      "blocking": false
    },
    {
      "id": "M2",
      "severity": "Medium",
      "location": "src/core/config.ts:26 (not in packet)",
      "evidence": "[Maintainability; VERIFIED] Comment: 'passes achieves full coverage instead of silently dropping lines'.",
      "recommendation": "Drop 'full coverage'.",
      "blocking": false
    },
    {
      "id": "M3",
      "severity": "Medium",
      "location": "src/cli/formatter.ts:319 (not in packet)",
      "evidence": "[Maintainability; VERIFIED] Truncation banner: 'Re-run with --chunk for full coverage.' Same family as OPP-1 (runner.ts:332) and formatter.ts:137 ('Use --chunk to review the whole diff').",
      "recommendation": "Use non-coverage wording; handle together with OPP-1.",
      "blocking": false
    },
    {
      "id": "M4",
      "severity": "Low",
      "location": "src/cli/index.ts:333-338 (not in packet)",
      "evidence": "[Maintainability; VERIFIED] The comment says the raw-count gate is 'the same condition SwarmRunner.run() will independently apply'; run() now measures the prepared diff. The gate remains conservative (prepared <= raw).",
      "recommendation": "Correct the comment.",
      "blocking": false
    },
    {
      "id": "M5",
      "severity": "Low",
      "location": "tests/unit/chunkRunner.test.ts:231, :705",
      "evidence": "[Maintainability; VERIFIED (grep)] Titles '...full coverage was achieved' and 'records full coverage on a run that reviewed every chunk'.",
      "recommendation": "Rename to execution-count wording.",
      "blocking": false
    },
    {
      "id": "M6",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:96-99",
      "evidence": "[Maintainability; VERIFIED] The comment narrates the removed 'full diff coverage' line's history rather than a present-tense WHY.",
      "recommendation": "Keep only the present-tense reason.",
      "blocking": false
    },
    {
      "id": "M7",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:91",
      "evidence": "[Maintainability; VERIFIED (absence by `grep -rn \"7x\" src docs/superpowers memory-bank`)] 'sent at ~7x the tokens of text' is unsourced.",
      "recommendation": "Drop or cite.",
      "blocking": false
    },
    {
      "id": "M8",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:1-14",
      "evidence": "[Maintainability; VERIFIED] The header says 'Pure diff-splitting primitive' with two callers; the file now also holds binary omission used by runner.ts. Duplicate of A1.",
      "recommendation": "Update the header (or move the code per A1).",
      "blocking": false
    },
    {
      "id": "M9",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:54 vs :157",
      "evidence": "[Maintainability; VERIFIED (grep)] '[ai-review] binary content not reviewed' (placeholder) vs '[ai-review] Binary content not reviewed:' (stderr).",
      "recommendation": "Share the string or document the difference.",
      "blocking": false
    },
    {
      "id": "M10",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:54, src/core/chunkRunner.ts:135",
      "evidence": "[Maintainability; VERIFIED] Opposition re-ran a grep for omitBinaryPatches, describeChunkedRun and BINARY_PLACEHOLDER_PREFIX over src and tests: describeChunkedRun appears only in chunkRunner.ts; BINARY_PLACEHOLDER_PREFIX only in diffSplit.ts.",
      "recommendation": "Un-export.",
      "blocking": false
    },
    {
      "id": "T1",
      "severity": "Medium",
      "location": "src/core/diffSplit.ts:131; gap at tests/unit/chunkRunner.test.ts:957",
      "evidence": "[Testing; VERIFIED (mutation run)] The mutation end === lines.length -> end !== -1 leaves the suite 147/147 green; a valid forward+reverse block followed by junk would then have the junk silently dropped (kept = lines.slice(0, pos) + placeholder). The only trailing-junk test uses a forward-only block, where the reverse-parse attempt returns -1 anyway.",
      "recommendation": "Add the forward+reverse+trailing case; if C1 is fixed, assert trailing lines are kept byte-identical.",
      "blocking": false
    },
    {
      "id": "T2",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:61",
      "evidence": "[Testing; VERIFIED (mutation run)] (0|[1-9][0-9]*) -> ([0-9]+) stays green; there is no 'literal 013' case.",
      "recommendation": "Add the case.",
      "blocking": false
    },
    {
      "id": "T3",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:148-149; tests/unit/chunkRunner.test.ts",
      "evidence": "[Testing; upgraded INFERRED -> VERIFIED by Opposition: `grep -rn \"left unchanged: [1-9]|unchanged: 1\" tests` returned no matches] No assertion with a non-zero malformed count in the --chunk summary line.",
      "recommendation": "Add a case (the C1 regression test can carry it).",
      "blocking": false
    },
    {
      "id": "A1",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:2, :42-175",
      "evidence": "[Architecture Drift; VERIFIED; severity REVISED by Opposition Medium -> Low] The header claims a pure splitting primitive; the change adds a second concern. Still import-free. Counter-evidence for the downgrade: documentation drift only, with no dependency or behaviour effect; duplicate of M8.",
      "recommendation": "Update the header, or move omission to a sibling leaf module.",
      "blocking": false
    },
    {
      "id": "A2",
      "severity": "Low",
      "location": "src/core/diffSplit.ts:132-138; src/core/runner.ts:717-721 (precedent); src/core/schema.ts:355-366",
      "evidence": "[Architecture Drift; VERIFIED; severity REVISED by Opposition Medium -> Low] runner.ts:717-721 records a precedent of moving console.warn-only signals into report metadata; binary counts are stderr-only. Counter-evidence: brief R5 explicitly approves unchanged JSON fields, so this is a recorded, user-approved deviation rather than drift. Same substance as S1.",
      "recommendation": "Record it as a deliberate deviation linked to the parked JSON decision.",
      "blocking": false
    },
    {
      "id": "A3",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:93 vs src/core/runner.ts:277, :285",
      "evidence": "[Architecture Drift; INFERRED] Duplicate of C3.",
      "recommendation": "Disposition with C3.",
      "blocking": false
    },
    {
      "id": "A4",
      "severity": "Low",
      "location": "src/core/chunkRunner.ts:1-5",
      "evidence": "[Architecture Drift; VERIFIED] The header says chunkRunner calls SwarmRunner.run() unchanged and is not a change to that capability; preprocessDiff now changes for all callers.",
      "recommendation": "Update the sentence.",
      "blocking": false
    },
    {
      "id": "P-INFO",
      "severity": "Info",
      "location": "src/core/diffSplit.ts:94, :107-149; src/core/chunkRunner.ts:93",
      "evidence": "[Performance; VERIFIED (measured, node v24.15.0)] 2.1 MB real diff 8.0 ms; 10 MB binary 31.5 ms; 10 MB text 42.9 ms; O(N). isMarkerLike allocates per line on text sections; the double pass under --chunk costs milliseconds.",
      "recommendation": "None.",
      "blocking": false
    }
  ],
  "rationale": "STEP 3.5: bash scripts/baseline-health.sh --no-fetch from review_root exited 2 with all 8 checks SKIPPED (.github/workflows/pmb-health.yml absent; nothing verified), identical to the orchestrator's result and not a pass. INTEGRITY: commit_review_fingerprint from the frozen root returned the original v2 commit 897c2c20...e557383 5250b348...d388; sha256sum of packet.diff is 5250b348...d388 and of manifest.json is e5deced6...976c, both matching. All expected payload items were received. Tests were not re-run (they write into the worktree); the recorded focused.txt (147/147) and check.txt (49 files, 1026 tests, tsc, build, prettier, eslint) support the orchestrator, and dist is newer than src. (a) No domain finding was Critical or High, so none is overstated; C1 was understated. Opposition rebuilt the lost branding packet byte-exactly (p122.diff, a blank line, the line 'commit 88a65cbd...', p122.diff; sha256 4df69ae5...5ec2, 66,418 lines), using the separator from .claude/commands/change-review.md:117 and :162. A real-SwarmRunner replay with a stub provider still sends a 20,449-line chunk whose logo-original.png base85 is truncated to 2,000 lines: largest prompt 140,271 characters, with base85 present. ACR's own git calls (src/cli/index.ts:500-505) never use --binary, so review packets are the only source of binary patches. C1 is therefore raised to High and Blocking. The code is faithful to approved R3; the defect is R3's 'nothing after the last block' clause. (b) Not reviewed: no real Ollama run, so no token count; PMB's own packet builder (out of scope, likely the same separator); the CLI end-to-end exit path for C2; runner text printed during --chunk runs (now OPP-1); CHANGELOG (OPP-4). (c) C2 is correct behaviour, not a defect; A2 is approved under R5 (Medium -> Low); A1 is documentation drift and duplicates M8 (Medium -> Low); A3 duplicates C3; C4 is pre-existing and unreachable from git output; T3 is confirmed by grep; several domain citations used packet line numbers (OPP-5, corrected here). (d) Cross-domain: C1 combined with the packet producer; OPP-1, the runner's 'Use --chunk to review the whole diff' hint on --chunk stderr, violating R1 and unseen by the stub-only test; OPP-2, the summary labelling preserved malformed base85 as 'text truncated'; T1's surviving mutant is the concealment trap to avoid when fixing C1. RETRACTED own suspicions: C2 hiding binary non-review behind exit 0 (no: base85 was never reviewable and 'Binary files differ' diffs already exited 0); double counting of malformed sections in the summary (no: it uses pre-split counts only); relaxing R3 enabling concealment (no, provided trailing lines are kept byte-identical). REVISIONS: C1 Medium/false -> High/true; A1 and A2 Medium -> Low (Blocking false unchanged); T3 basis INFERRED -> VERIFIED. FINAL SCAN: C1 is the only finding still Blocking true. VERDICT Needs Discussion: the remedy requires the user to amend approved R3 (recommended: keep every line after the last parsed block byte-identical and add a test that builds the packet the way change-review.md builds it), or to explicitly accept the gap. No marker was written and the completion script was not run."
}
```
