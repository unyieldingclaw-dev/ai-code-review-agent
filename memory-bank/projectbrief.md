---
authority: immutable
review-cycle: never
retention: permanent
staleness-threshold: 365d
tags:
  - requirements/core
  - constraints/non-negotiable
last-reviewed: 2026-12-22
compaction_generation: 0
source_type: canonical
confidence: high
lineage: []
---

# Project Brief

**Last Updated**: 2026-12-22

## Core Purpose

ACR provides independent, comprehensive, risk-appropriate code assurance that complements the development harness. It does so through specialized examination, deterministic verification where applicable, and independent assessment of the collective evidence.

The objective is trustworthy assurance within explicitly established coverage and limitations, not merely finding defects that other checks missed.

This is the intended capability, not a claim about the current release. Claim only coverage that recorded evidence supports; `progress.md` records the current state.

## Essential Requirements

- **Relevant properties.** Examine the engineering properties that matter for the change: correctness, security, performance, architecture, maintainability, accessibility and reliability, as applicable. This does not mean every property for every change, or a separate agent for each.
- **Independent, not duplicative.** Run separately from the development harness and judge the evidence as a whole. Repeated agreement is not independent assurance.
- **Applicable evidence.** Evidence must belong to the actual candidate and its intended execution.
- **Explicit coverage.** Distinguish verified, advisory, untested and unavailable coverage. Establish completeness relative to the declared review scope. Never represent failed, cancelled or incomplete execution as successful completion, or unexamined properties as verified.
- **Human acceptance.** ACR reports findings, evidence, limitations and independent assessments. It does not authorize, merge or edit reviewed code. Verified deterministic findings may support enforcement by the consuming workflow. Model findings alone do not block a change. Final acceptance authority remains human-owned.
- **Local inference and reviewed-code privacy.** Model inference runs only on local Ollama. Reviewed source code and diffs are not transmitted to external inference services. Supported dependency-audit operations may transmit dependency metadata to the configured registry.
- **Separate from PMB.** `/ai-review` coexists with PMB's `/code-review` and does not replace it (Option B).

## Revisable Implementation Choices

These are not requirements of this file: the model and its context size, the agent set and prompts, thinking mode, sequential or parallel execution, deterministic-first ordering, output formats, and the platform and toolchain. `systemPatterns.md` and `techContext.md` record them and the rules for changing them.

## Success Measures

- Unique, actionable defects found.
- Correctness and applicability of findings.
- Coverage of the relevant engineering properties.
- Integrity and applicability of the verification evidence.
- Missing or uncertain coverage stated explicitly.
- Assurance cost and execution time in proportion to the risk.

There are no numeric targets and no composite score.

## Stakeholders

| Role         | Person/Team                     | Responsibility                               |
| ------------ | ------------------------------- | -------------------------------------------- |
| Primary User | Mizzo (solo)                    | Runs reviews on local diffs; accepts results |
| Development  | Mizzo + Claude                  | Builds the tool                              |
| Consumers    | PMB `/change-review`, npm users | Rely on exit codes and report formats        |

## Out of Scope

- Replacing PMB's `/code-review` — both coexist
- Cloud-hosted LLM inference
- Multi-repo or monorepo orchestration
