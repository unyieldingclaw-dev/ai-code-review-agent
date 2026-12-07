---
type: change-review
fingerprint: v2 push 163deca57ccbfbb7d35c9a04ee04adff23ee3d69 794ea64b9d6b8c99cc8ed5a83c5545d091b8af31d29728013af2b24576a1ec90 00c0347e0297ab227797c68c42afae7d2843909de813573d7578159eb5788520
verdict: Approve
---
```json
{
  "review_id": "change-review-pr2-systempatterns-ae6b895",
  "invocation": "docs/review-log/invocations/1796527659950-d82b1b4d0c034b258aecf905e6abd684.json",
  "scope": "committed branch and ordered content patches",
  "reviewer": "claude-opposition:opus (opposition subagent), job 9, orchestrated by claude-opus-5-5 (jobs 1-8 inline)",
  "completed_at": "2026-12-06T23:36:56Z",
  "covered": [
    {
      "commit": "ae6b8957c2030d8ce808c1fb270d376be13e09d5",
      "parent": "163deca57ccbfbb7d35c9a04ee04adff23ee3d69",
      "patch": "794ea64b9d6b8c99cc8ed5a83c5545d091b8af31d29728013af2b24576a1ec90"
    }
  ],
  "findings": [
    {
      "id": "OPP-F1",
      "severity": "Low",
      "location": "memory-bank/activeContext.md:110-111; memory-bank/README.md:53,62-64; .github/workflows/memory-bank-size.yml:47",
      "evidence": "[Opposition; llm; impact: A future session could read 'settled' as 'within target' and skip trimming, but the file is still 77 lines over the README target. The decision itself, headroom under the 300 cap, is real and achieved. Nothing breaks.; confidence High] activeContext now says the `systemPatterns.md` size call is 'settled (startup-context plan, 2026-12-05)'. At ae6b895 systemPatterns.md is 257 lines and 16,232 bytes. README.md:53 sets its target at 100-180 lines, and README.md:62-64 says 'Aim for the target column, not the max.' memory-bank-size.yml WARN_LINES for systemPatterns.md is 200, so the advisory job still prints WARN, as it already did at 293. Job 6 reported that job as 'pass'.",
      "recommendation": "Optional, in the planned progress.md record PR: say the call is settled as 'headroom under the 300 cap', with the file still above the 100-180 target. No change is needed before this push.",
      "blocking": false
    },
    {
      "id": "OPP-F2",
      "severity": "Low",
      "location": "memory-bank/progress.md:43-44 vs memory-bank/activeContext.md:110-111",
      "evidence": "[Opposition; llm; impact: There is a stale cross-reference in the lower-authority file. activeContext ranks higher, so the worst case is one redundant question to the user.; confidence High] progress.md: 'Headroom against the README's 100-180 target is the `systemPatterns.md` size call parked in `activeContext.md`.' activeContext.md at HEAD no longer lists it as parked. This was carried from /code-review C1/MR2 and noted in Job 4.",
      "recommendation": "Fix it in the planned record PR, as already scheduled.",
      "blocking": false
    },
    {
      "id": "OPP-F3",
      "severity": "Low",
      "location": "commit ae6b895 message ('startup context 69,943 -> 67,244 bytes')",
      "evidence": "[Opposition; llm; impact: The absolute startup figure is overstated by README.md's size. The 2,699-byte saving is unaffected because README.md did not change.; confidence High] I reproduced the figures with `for f in CLAUDE.md memory-bank/*.md; do git show rev:$f; done | wc -c`. memory-bank/*.md includes README.md, which is not one of the five files CLAUDE.md auto-reads. This is the same convention used since #114, which earlier opposition reviews recorded as Info.",
      "recommendation": "None for this push. If startup bytes become a tracked metric, measure only the auto-read set.",
      "blocking": false
    }
  ],
  "rationale": "STEP 3.5 RE-RUN: I ran `bash scripts/baseline-health.sh --no-fetch` from review_root. It exited 2 and printed 8 SKIPPED lines, then 'pmb-health.yml is not present ... Nothing was verified.' That is exactly what the orchestrator reported, so there is no discrepancy and it is not a pass. All payload items are present in review49: packet.diff, jobs-1-8.md, manifest.json, snapshot-receipt.json and acr.json, plus the supporting files.\n\nINTEGRITY (all checked myself): sha256(packet.diff) = b4dde0da...4aab4125, which matches. sha256(manifest.json) = 67b51566...0daf831, which matches. `git rev-parse HEAD` = ae6b8957c2030d8ce808c1fb270d376be13e09d5. origin/main = 163deca57ccbfbb7d35c9a04ee04adff23ee3d69, and `git merge-base --all origin/main HEAD` returns only 163deca. ae6b895 has one parent, 163deca, and `git rev-list --first-parent 163deca..HEAD` lists only ae6b895.\n\nFINGERPRINT: I hashed the `_canonical_product_patch 163deca ae6b895` pathspec and flags (scripts/_review-gate-lib.sh:122-124) to stdout through sha256sum, using no temp files: 794ea64b...b24576a1ec90. That equals fingerprint field 2 and the /code-review round-2 fingerprint (docs/review-log/2026-12-06-0adcaa1-code-review.md:3, `v2 commit 163deca... 794ea64b...`). Lines 1-158 of packet.diff are byte-identical to that patch (cmp returned no difference), so the packet's net section is the reviewed patch. I built the history row in push_review_fingerprint's format (`printf '%s %s %s\\n' commit parent hash`, _review-gate-lib.sh:209) from ae6b895<full>, 163deca<full> and 794ea64b<full>. Its sha256 is 00c0347e...59eb5788520, which equals field 3. The excluded review-log paths (one completion file and two invocation JSONs) are the only changes outside the product patch.\n\nCOMMIT-MESSAGE CLAIMS VS TREE:\n- 'Word for word' move: the old systemPatterns.md bullets match the new file's body except for the two ../docs/archive -> ../archive link rewrites, which match the provenance paragraph. Both targets exist (docs/archive/systemPatterns-2026-07-to-2026-10-history.md, and memory-bank/README.md for the pointer).\n- The heading moved from ### to #.\n- The 5-line pointer names all four triggers (systemPatterns.md:162-168 at HEAD).\n- 'Archive, never compress' is now the last 'Never Do This' entry.\n- systemPatterns.md went from 293 to 257 lines and activeContext.md stays at 147. Those are 257/300 and 147/150 against ci.yml:73 and the memory-bank-size.yml FAIL caps.\n- Startup context went from 69,943 to 67,244 bytes (`for f in CLAUDE.md memory-bank/*.md; do git show rev:$f; done | wc -c`). See F3 for what that measure includes.\n- activeContext's '3 parked' list removes the size item, which matches the message.\n\nOPPOSITION ON PREMISES:\n(a) Does moving this text lose enforcement? The `gh pr merge` rule leaves the auto-read set, but it is still enforced by .claude/settings.json permissions.deny. The contract-collision and stacked-PR rules depend on the pointer's triggers. Round 1 raised that trigger gap as M1 and the user declined it, so I do not raise it again.\n(b) Does the change fix the stated problem? It claims headroom under the CI cap. It has headroom under the 300 FAIL cap, but it is still above the README target of 100-180 and the advisory WARN of 200 (see F1). That is a scoping caveat on the word 'settled', not a defect.\n(c) Is anything left inconsistent across files? progress.md:43-44 still calls the size call parked, which contradicts activeContext.md:111 (F2, carried from /code-review MR2). The planned record PR fixes it.\n(d) Scale and edge cases: this is prose only. No script, hook, config or CI file changed. CI's pointer-integrity loop does not cover docs/architecture/, and the new file has just one relative link, which I confirmed resolves.\n\nJOBS 1-8 REVISIONS: Jobs 1-8 reported 0 findings, so there is nothing to downgrade. Job 6 reports memory-bank-size.yml as a 'pass'. That is accurate for the exit status, but at 257 lines the advisory step prints a WARN line (memory-bank-size.yml:47 sets the warn at 200, and line 73 has `elif lines > wl` echoing WARN). It already warned at 293 before this change, so the change makes it better, not worse. I record this inside F1 instead of as a separate finding. Job 7's 'reduced coverage' qualifier on ACR is accurate because every changed file is .md.\n\nBLOCKING REVISIONS: none. No prior finding was Blocking true, and none of mine is.\n\nSELF-RETRACTION: My first verbatim diff seemed to show the BEHIND bullet missing from the old range. I had compared old lines 162-202 against new lines 10-50, but the old range includes the heading and blank line, so it was off by two lines. Shifting by two (as the orchestrator did, 164-204) shows the BEHIND bullet at old lines 203-204 and only the two link-path differences. I retract that suspicion and raise no finding from it.\n\nFINAL SCAN: 0 findings with Blocking true. I wrote no marker and no file, and redirected no output to any file. The pre-existing working-tree dirt (a modified .claude/contracts/active-task.json and a staged invocation JSON) is outside 163deca..ae6b895 and does not affect the push fingerprint."
}
```
