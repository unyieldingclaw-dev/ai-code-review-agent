---
type: code-review
fingerprint: v2 commit 8bd2df179d85de441de33cc57b144a650e49e2c9 3155e250110061a978a538359db57567b8d3813c726adf9eaef8eebcc2cea0c5
verdict: Request Changes
---
```json
{
  "review_id": "v201-code-opposition-42bd96ac-20261217T012837Z",
  "invocation": "docs/review-log/invocations/1797469350280-42bd96ac2bc742168289645597d2f012.json",
  "scope": "staged product patch",
  "reviewer": "claude-opposition:claude-opus-5-5:v201-code-review-42bd96ac",
  "completed_at": "2026-12-17T01:28:37Z",
  "covered": [],
  "findings": [
    {
      "id": "S1",
      "severity": "High",
      "location": "src/utils/shell.ts (runGit); README.md, Reviewing a project you do not trust",
      "evidence": "VERIFIED. A reviewed project must not be able to choose a program that runs. With one supported way of pointing ACR at a project the user cloned, git can still start a program the project chose. Reproduced independently by two reviewers, through the command line and the MCP tool, in 2.0.0 and in this patch. The approved later version prevents it; the backport left that protection out. Details are in the private report.",
      "recommendation": "Apply the small git hardening described and tested in the private report in runGit, add a regression test that fails without it, and state the remaining condition for older git versions in the README.",
      "blocking": true
    },
    {
      "id": "S2",
      "severity": "Medium",
      "location": "README.md, Reviewing a project you do not trust",
      "evidence": "INFERRED. One documented way of starting ACR does not follow the new section's own advice, and the section does not name it. It is unchanged since 2.0.0. Revised from High and blocking: another application starts the program there, and a project opened in that application can already supply commands through its own settings. Details are in the private report.",
      "recommendation": "Name this way of starting ACR in the README section as unsuitable for projects the user does not trust. Correcting the shipped instructions themselves is the owner's decision.",
      "blocking": false
    },
    {
      "id": "S3",
      "severity": "Low",
      "location": "docs/architecture/codebase-inventory.md:56-57",
      "evidence": "VERIFIED. The statement that the reviewed project cannot supply the program is wider than what the code ensures while S1 is open.",
      "recommendation": "Correct S1, or limit the statement to the choice of the tools ACR starts itself.",
      "blocking": false
    },
    {
      "id": "S4",
      "severity": "Low",
      "location": "src/mcp/tool.ts (gitSync); CHANGELOG.md, 2.0.1 consumer notes",
      "evidence": "VERIFIED. The MCP tool now reports every error from starting or reading git, including output above the size limit. The release note names only a git that could not be started.",
      "recommendation": "Word the note to cover git output that could not be read as well.",
      "blocking": false
    },
    {
      "id": "S5",
      "severity": "Low",
      "location": "src/utils/shell.ts (comment above commandFor); tests/unit/toolPath.test.ts; CHANGELOG.md, 2.0.1",
      "evidence": "VERIFIED. A code comment and the tests are more specific about the corrected problem than the release notes, and the notes say that the separate extension is still affected.",
      "recommendation": "Keep the time between the first public push and the npm publication short. Shortening the comment is optional.",
      "blocking": false
    },
    {
      "id": "S6",
      "severity": "Info",
      "location": "src/utils/toolPath.ts (repositoryOf)",
      "evidence": "VERIFIED in the code; the consequence is speculative. A submodule counts as its own repository, so the repository around it is not treated as part of the reviewed project.",
      "recommendation": "No change in this patch.",
      "blocking": false
    },
    {
      "id": "F1",
      "severity": "Low",
      "location": "README.md, Optional dependencies",
      "evidence": "VERIFIED. The README names only the home folder as a case in which installed tools count as inside the project. Any surrounding repository that also holds the tools has the same effect.",
      "recommendation": "Say that tools inside any repository that contains the project count as inside.",
      "blocking": false
    },
    {
      "id": "F3",
      "severity": "Low",
      "location": "CHANGELOG.md, 2.0.1 consumer notes",
      "evidence": "VERIFIED. The note says that the model looks instead of a tool that is found only inside the project. That does not hold for git, which has no fallback: ACR reports an error.",
      "recommendation": "Add that a git found only inside the project makes ACR report an error.",
      "blocking": false
    },
    {
      "id": "M1",
      "severity": "Medium",
      "location": "README.md, Cursor Integration (MCP); CHANGELOG.md, 2.0.1 consumer notes",
      "evidence": "VERIFIED. The Cursor section shows the ordinary configuration first and points to the safe setup only after it. The release notes refer to the README for safe starting and do not name its main rule.",
      "recommendation": "Move the pointer above the configuration example. Optionally name the main rule in the release notes.",
      "blocking": false
    },
    {
      "id": "A1",
      "severity": "Low",
      "location": "src/utils/toolPath.ts; src/utils/shell.ts",
      "evidence": "VERIFIED. This patch and the next major version differ in how they treat a review of part of a repository, so bringing them together will conflict, and a careless resolution could lose a protection.",
      "recommendation": "When merging, keep the next version's refusal together with the correction for S1, and run the regression tests of both.",
      "blocking": false
    },
    {
      "id": "A2",
      "severity": "Info",
      "location": "src/mcp/tool.ts; src/utils/shell.ts (runTool)",
      "evidence": "VERIFIED. An internal function signature and one MCP message changed. The message change is in the release notes, and no defect follows from either.",
      "recommendation": "No change needed.",
      "blocking": false
    },
    {
      "id": "A3",
      "severity": "Info",
      "location": "CHANGELOG.md, 2.0.1 heading",
      "evidence": "VERIFIED. The release date is written before the release is authorized.",
      "recommendation": "Confirm the date when the version is tagged.",
      "blocking": false
    },
    {
      "id": "T1",
      "severity": "Low",
      "location": "tests/unit/toolPath.test.ts",
      "evidence": "INFERRED. Some tests of Windows behaviour cannot fail on Linux. The project's Windows mutation run shows that they detect the removed protection there, but no Windows CI runs them.",
      "recommendation": "Run the suite on Windows before the release and record the result. No test change is needed in this patch.",
      "blocking": false
    }
  ],
  "rationale": "The patch closes the program-selection defects it names, and ordinary projects behave as in 2.0.0. One requirement is still missed. With one supported way of pointing ACR at a project the user cloned, the project can still make git start a program of its choice. Two independent tests reproduced this. The approved later version prevents it; the backport left that protection out. The safe-use instructions do not warn about it, and a release that tells users to upgrade for this reason should not leave it open. A small correction has been tested and did not change results for ordinary projects. Other findings do not block. Details are in the private report."
}
```
