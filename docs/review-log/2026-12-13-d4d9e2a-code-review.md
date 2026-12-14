---
type: code-review
fingerprint: v2 commit 124a8edaba8e39ff0971e1b0e5c79fb69adf07f4 0d41714821dc924bfa5e24f1c3b86eef57b4cc9ffdef42a0bcab907b81b2a499
verdict: Approve
---
```json
{
  "review_id": "code-review-t1a-llm-source-provenance-0d417148",
  "invocation": "docs/review-log/invocations/1797135779827-97c10402b90343d68fcdca0fd2df78b9.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:claude-opus-5-5 (opposition subagent), run t1a-code-review-1 Step 5",
  "completed_at": "2026-12-13T04:37:42Z",
  "covered": [],
  "findings": [
    {
      "id": "O1",
      "severity": "High",
      "location": "src/core/agents/orchestrator.ts:51-68, :387-433; src/core/npmAuditParser.ts:110-111",
      "evidence": "[Opposition; Basis VERIFIED; PRE-EXISTING, not introduced or changed by this patch] Genuine npm-audit findings can be removed by an LLM finding, whatever its label. parseNpmAuditOutput puts every finding at package.json:1, and deduplicate() keeps only the highest-priority agent at a file:line. 'dependencies' ranks below license, correctness, performance, security and others, and deduplicate() never consults source or severity. Probe, run through synthesize() on the current source: the repository's npm-audit fixture (1 critical, 2 medium) alone publishes all three; adding one medium 'license' LLM finding at package.json:1 publishes only that medium finding, with corroboratingAgents ['dependencies']. The critical is gone and nothing is logged. Running the same probe on the 124a8ed source gave the same result, and orchestrator.ts is byte-identical there. At the default threshold this can turn a failing exit into a passing one. It needs an LLM finding at exactly package.json:1; how often models produce one was not measured. NOT blocking: the patch neither causes nor worsens it, holding the patch would not contain it, and aggregation is owner-reserved. It is High on its own merits because a gate can pass what it should fail.",
      "recommendation": "Report to the owner now as its own defect within the reserved aggregation work; progress.md's open list names aggregation but not this case. A fix would stop an LLM finding displacing a DETERMINISTIC_SOURCES finding in deduplicate(), with a regression test using parser output plus a higher-priority LLM finding at package.json:1.",
      "blocking": false
    },
    {
      "id": "O2",
      "severity": "High",
      "location": "src/core/agents/secrets.ts:50, :83, :104-107, :117",
      "evidence": "[Opposition, rating the defect behind C3; Basis VERIFIED by reading, not reproduced by running; PRE-EXISTING, file untouched by this patch] When gitleaks succeeds on some files and returns null for others, the early return at :104 is skipped and run() returns only the filtered super.run() result. allFindings is never merged, so genuine gitleaks High findings are lost. progress.md describes this correctly and labels it unreproduced. NOT blocking: secrets.ts is unchanged, the patch does not affect this path's outcome, the loss is recorded in the patch itself, and the owner reserved it for separate approval.",
      "recommendation": "Keep as the separately approved fix already recorded in progress.md; start with a deterministic reproduction.",
      "blocking": false
    },
    {
      "id": "O3",
      "severity": "Low",
      "location": "memory-bank/progress.md:24-34; CHANGELOG.md:51-58",
      "evidence": "[Opposition; Basis VERIFIED] The fix is in source only. The checkout's built dist/core/parsing.js:192 still reads `source: f.source ?? 'llm'`, so the linked executable keeps the defect until a build. That is intended (no build was authorized), but the progress entry says the function 'now always sets' llm and does not say the installed tool is unchanged.",
      "recommendation": "State in the PR body or hand-off that the installed executable still has the defect until a separately authorized build. No change to the patch is needed.",
      "blocking": false
    },
    {
      "id": "O4",
      "severity": "Info",
      "location": "src/core/agents/orchestrator.ts:298, :319-323; src/core/parsing.ts:169",
      "evidence": "[Opposition; Basis VERIFIED] Closing the label route does not remove the model's other influence on the same downgrade. A solo finding the model rates critical stays critical when confidence is 60 or more, and a missing confidence defaults to 70. The check is also skipped when only one agent has findings. This is documented existing behaviour, and the CHANGELOG claims only that the label exemption is closed.",
      "recommendation": "No change here. Consider model-supplied severity and confidence when scoping T1b.",
      "blocking": false
    },
    {
      "id": "C1",
      "severity": "Info",
      "location": "CHANGELOG.md:57-58; src/cli/index.ts:429-445",
      "evidence": "[Correctness; narrowed by Opposition; VERIFIED] 'can change an exit code from 1 to 0' is true but not exhaustive. A truncated run can go from 1 to 3, because the blocker check precedes the truncation check. The claimed change to 2 does not apply to an ordinary run: agent failure is tested before blockers, so that run already exited 2. It is possible only with fail-fast, where a run that used to stop at the false blocker now continues and a later agent can fail.",
      "recommendation": "Optional wording only; the sentence says 'can' and is accurate.",
      "blocking": false
    },
    {
      "id": "C2",
      "severity": "Info",
      "location": "memory-bank/progress.md:30-31",
      "evidence": "[Correctness; confirmed; VERIFIED] A search for 'T1b' across the repository's .md, .ts and .json files (excluding node_modules and dist) found it only in progress.md and the unstaged task contract. The entry does spell out the T1b scope in parentheses.",
      "recommendation": "None required; the scope is stated where the name is used.",
      "blocking": false
    },
    {
      "id": "C3",
      "severity": "Info",
      "location": "src/core/agents/secrets.ts:85-103",
      "evidence": "[Correctness; confirmed; VERIFIED] The partial-scan comment explains the fallback but does not say the gitleaks findings already collected are discarded. This row covers the comment only; the behaviour is O2.",
      "recommendation": "Correct the comment as part of the O2 fix.",
      "blocking": false
    },
    {
      "id": "C4",
      "severity": "Info",
      "location": "tests/unit/baseAgent.test.ts:548-566",
      "evidence": "[Correctness; confirmed; VERIFIED] Fixtures are read by a path relative to the working directory. tests/unit/secretsAgent.test.ts:183 does the same, and vitest runs from the repository root.",
      "recommendation": "None; matches the existing convention.",
      "blocking": false
    },
    {
      "id": "M1",
      "severity": "Low",
      "location": "src/core/agents/orchestrator.ts:26-38",
      "evidence": "[Maintainability; confirmed; VERIFIED] The comment attributes the protection to the list contents and corrected prompts and does not name parsing.ts as the layer that now enforces provenance. The new parsing.ts comment points to orchestrator.ts, so the link is one-way.",
      "recommendation": "Optional: add a pointer to validateAndNormalizeFindings when orchestrator.ts is next edited.",
      "blocking": false
    },
    {
      "id": "M2",
      "severity": "Info",
      "location": "tests/unit/baseAgent.test.ts:502-505, :302-320",
      "evidence": "[Maintainability, originally Low; WITHDRAWN by Opposition as a false positive] The undefined row does overlap the older 'fills source as llm when LLM omits source' test, but the owner asked for omitted and legitimate llm labels as compatibility cases, and the row costs one table entry.",
      "recommendation": "None.",
      "blocking": false
    },
    {
      "id": "M3",
      "severity": "Info",
      "location": "tests/unit/baseAgent.test.ts:527-546",
      "evidence": "[Maintainability, originally Low; downgraded by Opposition; VERIFIED] The spy is restored without finally, but mockRestore() runs before both assertions, so a failed assertion cannot leak it. Only an exception from run() or synthesize() could, and that test would already be failing.",
      "recommendation": "None required.",
      "blocking": false
    },
    {
      "id": "M4",
      "severity": "Info",
      "location": "tests/unit/baseAgent.test.ts:452-578",
      "evidence": "[Maintainability; confirmed; VERIFIED] The provenance tests span parser, agent and orchestrator but live in baseAgent.test.ts, which already holds the validator tests.",
      "recommendation": "None required.",
      "blocking": false
    },
    {
      "id": "M5",
      "severity": "Info",
      "location": "memory-bank/README.md:56; .github/workflows/ci.yml:76; .github/workflows/memory-bank-size.yml:54",
      "evidence": "[Maintainability; confirmed; PRE-EXISTING; VERIFIED] The progress.md line limit is 400 in the first two files and 600 in the third. The file is 225 lines, under both.",
      "recommendation": "None in this change.",
      "blocking": false
    },
    {
      "id": "M6",
      "severity": "Info",
      "location": "src/core/agents/adversarial.ts:52; src/core/agents/complexity.ts:35; src/core/agents/secrets.ts:168",
      "evidence": "[Maintainability; confirmed; VERIFIED] Three prompts still invite a label other than llm, which the code now ignores. progress.md says so, and prompt edits were excluded by the owner.",
      "recommendation": "Consider when prompts are next changed and calibrated.",
      "blocking": false
    },
    {
      "id": "A1",
      "severity": "Low",
      "location": "src/core/agents/*.ts",
      "evidence": "[Architecture Drift; confirmed, count clarified by Opposition; VERIFIED] Seven prompts carry a '- source:' instruction line (adversarial, breakingChange, complexity, dependencies, licenseCompliance, migrationSafety, secrets), and 15 agent files include the field in their JSON example. All are harmless because the value is overwritten. Same subject as M6.",
      "recommendation": "Same as M6.",
      "blocking": false
    },
    {
      "id": "A2",
      "severity": "Low",
      "location": "src/core/schema.ts:64-71",
      "evidence": "[Architecture Drift; confirmed; VERIFIED] EvidenceSource still lists heuristic, lizard, git and policy. A search of src for `source: '` assignments found only gitleaksParser.ts:57, npmAuditParser.ts:119 and parsing.ts:198, so no code produces them. Narrowing an exported type affects consumers and goes beyond the smallest correction.",
      "recommendation": "Leave for a separate schema decision.",
      "blocking": false
    },
    {
      "id": "A3",
      "severity": "Info",
      "location": "CHANGELOG.md:55-57",
      "evidence": "[Architecture Drift; not independently checked by Opposition] Downstream readers of the JSON source field are outside this repository. The orchestrator reports a search of the companion project's scripts and review command found no reader. Within this repository the command-line, MCP and editor-extension source do not read a finding's source; only orchestrator.ts:253 and :317 and evidenceVerifier.ts:202 do.",
      "recommendation": "None; the CHANGELOG consumer note covers outside readers.",
      "blocking": false
    },
    {
      "id": "T1",
      "severity": "Low",
      "location": "tests/unit/baseAgent.test.ts:548-577",
      "evidence": "[Testing, originally Medium INFERRED; downgraded by Opposition, now VERIFIED] The gap is real: with 'npm-audit' removed from DETERMINISTIC_SOURCES at run time, the fixture's critical finding is still published as critical from npm-audit, so this row cannot detect loss of that exemption. The gitleaks row does discriminate: the same removal turned its High into medium. The npm exemption is already covered by orchestrator.test.ts:475 (solo High at confidence 40) and :825 (claim filter). The patch does not change the exemption.",
      "recommendation": "Optional: use a High npm-audit record if this fixture is next edited. Do not cite this row as evidence for the exemption.",
      "blocking": false
    },
    {
      "id": "T2",
      "severity": "Low",
      "location": "src/core/agents/coverageAnalyst.ts:138",
      "evidence": "[Testing, originally Medium INFERRED; downgraded by Opposition] The recovery path calls the shared validator, which is where the fix is, so it is protected today. The risk exists only if a later change moves the assignment into base.ts.",
      "recommendation": "Optional: one truncated coverage response with a forged label.",
      "blocking": false
    },
    {
      "id": "T3",
      "severity": "Low",
      "location": "src/core/agents/secrets.ts:117-126; tests/unit/secretsAgent.test.ts",
      "evidence": "[Testing, originally Medium INFERRED; downgraded by Opposition] No test asserts provenance on the secrets fallback, but it returns a filtered super.run() result, so it goes through the same parser and validator the new tests exercise.",
      "recommendation": "Optional assertion in an existing fallback test.",
      "blocking": false
    },
    {
      "id": "T4",
      "severity": "Low",
      "location": "src/core/evidenceVerifier.ts:199-203; tests/unit/evidenceVerifier.test.ts:143-151",
      "evidence": "[Testing, originally Medium INFERRED; downgraded by Opposition] No test composes parsing with the evidence check. Both halves are covered: the new tests prove the parsed source is llm, and existing tests prove gitleaks findings are skipped and llm findings are checked. The check is optional and report-only.",
      "recommendation": "None required.",
      "blocking": false
    },
    {
      "id": "T5",
      "severity": "Low",
      "location": "src/core/agents/orchestrator.ts:317-323",
      "evidence": "[Testing; confirmed; VERIFIED] No forged-label case covers a solo critical below confidence 60. The exemption is one early return ahead of both severity branches (:317), and the High cases exercise it.",
      "recommendation": "None required.",
      "blocking": false
    },
    {
      "id": "T6",
      "severity": "Info",
      "location": "tests/unit/baseAgent.test.ts:452-455",
      "evidence": "[Testing; confirmed; VERIFIED] The describe comment says the tests run the model's raw response, but the two 'preserves' rows use tool-parser output. The spy part of this finding is covered by M3.",
      "recommendation": "Optional wording.",
      "blocking": false
    },
    {
      "id": "T7",
      "severity": "Info",
      "location": "CHANGELOG.md:57-58",
      "evidence": "[Testing; confirmed; VERIFIED] No new test asserts the exit-code consequence. It follows from shouldFail reading the published severities at src/cli/index.ts:429, and the severity change and the drop are both tested.",
      "recommendation": "None required.",
      "blocking": false
    }
  ],
  "rationale": "The one-line change is sufficient for its stated purpose. validateAndNormalizeFindings is the only route from a model response to a Finding (callers: base.ts:168 and coverageAnalyst.ts:138), the override follows the spread, and only the gitleaks and npm-audit parsers assign a deterministic label. A probe with forged, null, numeric, object, array, empty and __proto__ labels gave llm every time. The saved red run shows the nine forged-label tests failing on unfixed code for the expected reason; Opposition re-ran the test file with the fix and all 39 passed. The full suite, typecheck, format and lint results were read from saved logs, not re-run. The baseline health script was re-run: exit 2, all 8 checks skipped, matching the orchestrator, so it verified nothing. ACR was not run because no live inference was authorized. Two High defects are recorded (O1, O2). Both are pre-existing, in files this patch does not touch, unaffected by it, and within work the owner reserved, so they do not block this patch, but O1 is not yet in the project's records and needs the owner's attention. Opposition withdrew M2, downgraded M3 and T1 to T4, and narrowed C1."
}
```
