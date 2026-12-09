---
date: 2026-12-09
topic: ai-building
title: A rule in a prompt is not a guardrail
concepts:
  - agent-checks
  - pipeline-tracking
related:
  - 2026-12-08-sell-to-people-already-asking
---

# A rule in a prompt is not a guardrail

**Topic:** [[topics/ai-building|AI tools and building]]
**Concepts:** [[concepts/agent-checks|Agent checks]] · [[concepts/pipeline-tracking|Pipeline tracking]]

## Idea

Writing "never do X" in an agent's instructions only states intent; models drift, and old instructions go stale. A rule becomes a guardrail when something checks the agent's real output and fails loudly when the rule breaks. Write the check at the same time as the rule.

## Example

Imagine an assistant whose instructions say "keep one tracker." Weeks later it has created a second spreadsheet, and nothing flagged it because the only safeguard was the sentence in its prompt. A small scheduled check that counts tracker-like spreadsheets would have caught the drift the same day.

## 10-minute exercise

Pick one agent. List its three most important "never" rules. For each, write one pass/fail check against a real artifact, for example "exactly one spreadsheet named like a tracker exists" or "no file was written outside its folder."

## Question

Should every agent spec require one written check per "never" rule before the agent is allowed to run on a schedule?
