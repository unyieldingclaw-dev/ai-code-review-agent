---
type: code-review
fingerprint: v2 commit d5e54615d473907840d392779a8f540e0c1fff36 9f99c52d175d5fa2ad225487650b8d02614508249b583fdb1fc66e5954109f52
verdict: Approve
---
```json
{
  "review_id": "mb-precedence-code-opposition-2-20261221T154705Z",
  "invocation": "docs/review-log/invocations/1797867811197-bf3afacac8654909a7a859d5c54769f6.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:claude-opus-5-5:memory-bank-precedence-code-review-2",
  "completed_at": "2026-12-21T15:47:05Z",
  "covered": [],
  "findings": [
    {
      "id": "COR-1",
      "severity": "Low",
      "location": "CHANGELOG.md:14",
      "evidence": "'(an older affected version from tags before v2.0.0)' can be read two ways. Lockfiles re-checked: v0.4.0=0.3.0, v1.1.0=0.4.0, v1.2.0 and v1.15.0=1.1.0, v2.0.0 and v2.0.1=1.15.0. The true reading holds and the uninstall advice is unaffected. Carried from round 1; accepted and deferred by the owner.",
      "recommendation": "Deferred by the owner: use the advisory's per-tag wording at a later CHANGELOG edit.",
      "blocking": false
    },
    {
      "id": "COR-3",
      "severity": "Low",
      "location": "memory-bank/progress.md:30",
      "evidence": "Unchanged context sentence 'Shared code was untouched' in a touched paragraph, while d5e5461 made comment-only edits to src/core/schema.ts and src/cli/formatters/githubAnnotations.ts. Carried from round 1; blob unchanged.",
      "recommendation": "Drop, or fold into the next progress.md edit.",
      "blocking": false
    },
    {
      "id": "COR-6",
      "severity": "Info",
      "location": "CLAUDE.md:123",
      "evidence": "The trigger 'or a handoff.md exists' is broader than AGENTS.md:74 ('After compaction or when starting a new conversation'). It only causes AGENTS.md to be read, and it precedes 'Under it', so it is not presented as an AGENTS.md step.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "COR-7",
      "severity": "Info",
      "location": "CHANGELOG.md:20",
      "evidence": "Untouched header '[2.0.1] - 2026-12-17' versus a tag dated 2026-12-19 and publication on 2026-12-20 UTC. Not changed by this patch. Carried from round 1.",
      "recommendation": "Drop for this patch; the owner may decide separately.",
      "blocking": false
    },
    {
      "id": "MNT-1",
      "severity": "Medium",
      "location": "standards/WORKFLOW.md:215",
      "evidence": "'On next session: read `handoff.md` first, merge into Memory Bank, delete it, then continue.' This contradicts CLAUDE.md:123 and :125 and is reachable through CLAUDE.md:107. The file is PMB-owned and outside the owner's scope. CLAUDE.md now states the opposite rule directly.",
      "recommendation": "Backlog: keep it in the PMB referral and list it in the PR body as a known residual conflict. Do not edit locally.",
      "blocking": false
    },
    {
      "id": "MNT-2",
      "severity": "Low",
      "location": ".claude/commands/change-review.md:396",
      "evidence": "Present-tense text says ai-review-agent here is an npm link into a working tree, which is no longer true. PMB-delivered file; the owner reports this discrepancy has been referred to PMB.",
      "recommendation": "No local action; track the PMB referral.",
      "blocking": false
    },
    {
      "id": "MNT-3",
      "severity": "Low",
      "location": "memory-bank/README.md:35",
      "evidence": "The 40% threshold is repeated here and in AGENTS.md:15,67 and CLAUDE.md:123. docs/architecture/pmb-integration.md:7 already names this README as a place to update on a threshold change, which limits drift.",
      "recommendation": "Drop, or remove the number at the next README edit.",
      "blocking": false
    },
    {
      "id": "MNT-4",
      "severity": "Low",
      "location": "CLAUDE.md:123",
      "evidence": "The pointer names AGENTS.md's Handoff Protocol (AGENTS.md:65-79), which has no memory-bank update step; that step is at AGENTS.md:15-17 in the same file. CLAUDE.md:22 also requires memory-bank updates after significant tasks.",
      "recommendation": "Drop: contained by AGENTS.md:15-17 and CLAUDE.md:22.",
      "blocking": false
    },
    {
      "id": "MNT-6",
      "severity": "Low",
      "location": "docs/architecture/pmb-integration.md:124,157-160",
      "evidence": "Undated present-tense statements next to the dated paragraph. They are not threshold claims and staleness is not established. Carried from round 1; blob unchanged.",
      "recommendation": "Drop for this patch.",
      "blocking": false
    },
    {
      "id": "MNT-7",
      "severity": "Low",
      "location": "CHANGELOG.md:16-18",
      "evidence": "'its content differs only in ...' does not name the comparison base, which is implicitly 2.0.1. Carried from round 1; accepted and deferred by the owner.",
      "recommendation": "Deferred by the owner: add 'compared with 2.0.1' at a later CHANGELOG edit.",
      "blocking": false
    },
    {
      "id": "MNT-8",
      "severity": "Info",
      "location": "vscode-extension/ (untracked, ignored, local)",
      "evidence": "Round 1 found a never-committed 0.5.0 package file left in the local working tree. It has no effect on the repository or the disclosure. Not re-checked this round.",
      "recommendation": "Drop for the repository; the owner may delete the local leftover.",
      "blocking": false
    },
    {
      "id": "MNT-9",
      "severity": "Low",
      "location": "memory-bank/techContext.md:197-199",
      "evidence": "The retirement bullet restates memory-bank/progress.md:25-32. Pre-existing text, unchanged by this patch.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "MNT-10",
      "severity": "Info",
      "location": "README.md:88,106; scripts/dev-setup.sh:59-63; scripts/dev-setup.ps1:68-73",
      "evidence": "Contributor npm link steps remain, while the memory-bank rule against linking is correctly local to this checkout. Outside the patch.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "TST-1",
      "severity": "Low",
      "location": "CLAUDE.md; memory-bank/techContext.md; memory-bank/activeContext.md; memory-bank/progress.md",
      "evidence": "Recomputed from git blobs: the auto-read startup content grows from 67783 to 68430 bytes, +647 (CLAUDE.md +440, techContext +215, activeContext -100, progress +92). Round 1 measured +374; the corrected CLAUDE.md wording adds 273. The owner accepted the increase.",
      "recommendation": "Drop; the PR body must not claim byte savings.",
      "blocking": false
    },
    {
      "id": "TST-3",
      "severity": "Low",
      "location": "CHANGELOG.md:16-18",
      "evidence": "The package-content claim rests on the d5e5461 commit message. No package comparison was made because the owner excluded it.",
      "recommendation": "Drop, or cite the retirement closeout evidence in the PR body.",
      "blocking": false
    },
    {
      "id": "ARC-1",
      "severity": "Low",
      "location": "memory-bank/techContext.md:133",
      "evidence": "'2.0.1 since 2026-12-20' puts a volatile version in a stable-tier file; the same paragraph already points to progress.md. Carried from round 1; blob unchanged.",
      "recommendation": "Drop, or remove the parenthetical at the next techContext.md edit.",
      "blocking": false
    },
    {
      "id": "ARC-2",
      "severity": "Info",
      "location": "CLAUDE.md:123,125",
      "evidence": "The statement that AGENTS.md's Handoff Protocol governs exists only in CLAUDE.md. It is owner-directed, creates no new hierarchy, and the file's own additions are now labelled separately.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "ARC-3",
      "severity": "Low",
      "location": "CLAUDE.md:123; AGENTS.md:68-72",
      "evidence": "The inline text covers resuming but omits the STOP, RESPOND and STOP steps used when a handoff is triggered. The pointer orders reading AGENTS.md on that trigger, and AGENTS.md has all three steps.",
      "recommendation": "Drop: contained by the explicit pointer.",
      "blocking": false
    },
    {
      "id": "ARC-4",
      "severity": "Low",
      "location": "memory-bank/activeContext.md (149/150); memory-bank/systemPatterns.md:256-257",
      "evidence": "The file is one line below its cap, while systemPatterns.md asks for headroom. The owner accepted 149 lines and directed no unrelated trimming.",
      "recommendation": "Drop.",
      "blocking": false
    },
    {
      "id": "OPP-2",
      "severity": "Low",
      "location": "standards/MEMORY-BANK.md:444",
      "evidence": "'4. Merge the handoff into the memory bank, then **delete `handoff.md`**' contradicts CLAUDE.md:125 ('Never merge `handoff.md` into `memory-bank/`') and scripts/codex-compaction-hook.sh:11 ('Don't edit memory-bank/ to absorb it'). Correction to round 1: AGENTS.md does not contain a no-merge rule in those words; AGENTS.md:69 only says not to edit memory-bank/ to make it look current. PMB-owned file.",
      "recommendation": "Backlog: include it in the PMB referral with standards/WORKFLOW.md:215 and docs/HOOKS-GUIDE.md:100-115, and list all of them in the PR body as residual conflicts.",
      "blocking": false
    },
    {
      "id": "OPP2-1",
      "severity": "Info",
      "location": "CLAUDE.md:123",
      "evidence": "The corrected text says 'Before deleting it, ...', so deletion is presupposed and no longer stated as its own step, and the limit that handoff.md holds only in-flight state is reduced to 'as an ephemeral supplement'. Round-1 wording stated both. AGENTS.md:79 ('delete it') and :70 ('only for ephemeral in-flight state') state both, and the recovery hook also says 'then delete it'.",
      "recommendation": "Drop: contained by the pointer to AGENTS.md; no instruction is contradicted.",
      "blocking": false
    },
    {
      "id": "OPP2-2",
      "severity": "Low",
      "location": ".claude/commands/code-review.md:53,262",
      "evidence": "Line 53 says 'If any frozen input changes, restart' and line 262 says 'Spawn one subagent per required domain'. A case-insensitive search for 'reus' in code-review.md, standards/CODE-REVIEW.md and docs/review-log/README.md finds no provision for reusing domain reports. This round reuses reports bound to the round-1 fingerprint, by explicit owner direction. Risk is contained: six of seven product blobs are identical, and this Opposition pass applied all five domain lenses to the only changed text.",
      "recommendation": "Disclose the reuse in the completion record and PR body as an owner-directed deviation, not as a fresh five-domain review. No re-run is needed for this change.",
      "blocking": false
    }
  ],
  "rationale": "This verdict covers the whole staged documentation patch of seven product files. Since the first review round, only the handoff wording in CLAUDE.md has changed; the other six files are byte-identical. The corrected text meets all four of the owner's requirements. Handoff content is treated as supplementary data and not as verified evidence. Conflicting claims are checked against authoritative records and current verified evidence, then surfaced and reconciled explicitly. The in-flight state is confirmed with the user before the handoff file is deleted, matching AGENTS.md. Rules that AGENTS.md does not contain are now labelled as additions made by CLAUDE.md. Each clause was compared with AGENTS.md and the recovery hook, and no contradiction or uncontained loss of instruction was found. Two first-round findings on this wording are resolved, along with a readability finding. No finding is High or Critical and none is blocking. The one Medium finding is a conflicting handoff instruction in an inherited standards file that this change may not edit. Three limits apply. The five domain reviews were reused from the first round by owner direction, and the Opposition reviewer applied their lenses to the changed text. Conflicting handoff directions remain in inherited files until they are corrected upstream. The automatically read startup content grows by 647 bytes, so no size saving may be claimed. The baseline health script verified nothing, because its workflow is not present in this repository."
}
```
