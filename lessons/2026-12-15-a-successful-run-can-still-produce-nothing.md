---
date: 2026-12-15
topic: gaps
title: A successful run can still produce nothing
concepts:
  - output-heartbeats
  - agent-checks
related:
  - 2026-12-09-a-rule-in-a-prompt-is-not-a-guardrail
---

# A successful run can still produce nothing

**Topic:** [[topics/gaps|Gaps]]
**Concepts:** [[concepts/output-heartbeats|Output heartbeats]] · [[concepts/agent-checks|Agent checks]]

## Idea

A scheduler's "succeeded" status only proves a job started, not that it produced anything. The real proof is a dated artifact the job must leave on every run. If that artifact is missing, treat the run as failed, whatever the status says.

## Example

Hypothetical: a daily automation is supposed to append one row to a log and commit one note. Its run history shows a green check every day, but the log stops growing after day two and the commits stop too. Nobody notices for most of a week, because everyone was watching run status instead of the output.

## 10-minute exercise

List every scheduled job you run. Next to each, write the one artifact it must leave per run (a log row, a spreadsheet row, a draft, a commit). Then check whether that artifact exists for each of the last three days and circle any gap.

## Question

Should every scheduled job be required to name its proof artifact, with a daily summary that flags any day it's missing?
