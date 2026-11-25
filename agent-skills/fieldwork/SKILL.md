---
name: fieldwork
description: Keep SOC 2, ISO 27001 and HIPAA audit evidence current from your coding agent through the Fieldwork MCP server for Jira. Use when you finish operational work that proves a control (a backup restore test, an access review, a vulnerability fix, a production change), when asked about audit readiness, or when asked to answer an auditor's request.
license: MIT
---

# Fieldwork for AI agents

Fieldwork keeps a company's audit controls in Jira: what each control requires, the evidence that
proves it operated in every quarter or month of the audit period, and sample tests that check
event-driven controls the way an auditor does. People see the same data in the Fieldwork page in
Jira and in the Fieldwork Rovo agent.

Setup (once):

```bash
claude mcp add --transport http fieldwork https://mcp.atlassian.com/forge/<app-id>
```

A site admin enables the tools for external clients (Atlassian Administration, Apps, Connected
apps, Fieldwork, Tools). Every call runs with the signed-in user's Jira permissions.

## When you finish work that is audit evidence

Examples: you ran a backup restore test, closed an access review ticket, fixed a critical
vulnerability, or shipped a change that went through review.

1. Call `fieldwork-get-control` with a description of what you did ("backup restore test",
   "access review", "CC8.1") to find the control. If several match, ask the user.
2. Call `fieldwork-link-evidence` with the control ID, the Jira work item key that records the
   work (preferred) or an https link to the log or report, the date the work happened
   (`evidenceDate`, YYYY-MM-DD) and `recordedBy` set to your name (for example "Claude Code").
3. Tell the user what you linked. Evidence appears in Jira as "Claude Code via MCP for <user>".

Only link evidence that really proves the control operated. Never create evidence for work that
did not happen, and never backdate it.

## When asked about audit readiness

- `fieldwork-get-readiness`: score per framework and what to fix first.
- `fieldwork-list-gaps`: every control without evidence, gaps per quarter or month, test
  exceptions and items due soon. Use `kind: "evidence"` for "which controls have no evidence?".
- `fieldwork-list-controls`: the whole register with status.

## When asked to test a control or answer an auditor

- `fieldwork-run-test`: draws a reproducible sample from the control's population and checks
  attributes such as an approval before release, an approver who is not the implementer, linked
  pull requests and deployments, and SLAs. Report the seed. Reuse a seed to reproduce a sample;
  never rerun only to get a different result.
- `fieldwork-evidence-packet`: the ready-to-send response for one control.
- `fieldwork-find-evidence`: candidate work items not linked yet. Ask before linking.
- `fieldwork-work-item-evidence`: which controls a work item supports.

Describe what the evidence shows. Do not claim the company "is compliant": that is the auditor's
conclusion.
