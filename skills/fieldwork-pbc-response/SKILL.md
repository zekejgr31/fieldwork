---
name: fieldwork-pbc-response
description: Answer an auditor's evidence request (a "PBC" or "provided by client" item) for one control, using the evidence and sample tests in Fieldwork. Use when someone pastes an auditor's request, asks what to send the auditor for a control, or asks to prepare audit evidence for SOC 2, ISO 27001 or HIPAA.
allowed-tools: fieldwork-get-control fieldwork-evidence-packet fieldwork-run-test fieldwork-find-evidence
---

# Answering an auditor's request with Fieldwork

Auditors send a list of requests ("please provide evidence that user access was reviewed each
quarter", "provide the population of production changes and evidence for the sample"). A good
answer is complete, dated inside the audit period, and honest about anything missing.

## Steps

1. Identify the control. If the request names a criterion (CC6.3, A.8.32, 164.308(a)(4)) or
   describes an activity, call `fieldwork-get-control` with that text. If several controls match,
   ask the user which one at most once.
2. Call `fieldwork-evidence-packet` for the control. Read the evidence table and the
   "Open items before sending this to the auditor" section.
3. If the control has a sample test and it was not run for this audit period, or the user asks for
   a fresh sample, call `fieldwork-run-test`. Never rerun a test only to get a better result; if
   the auditor already received a sample, reuse its seed so the sample is identical.
4. If evidence is missing for a quarter or month, call `fieldwork-find-evidence` and show the
   candidates. Do not link anything without the user's confirmation.
5. Reply with a draft the user can send:
   - one sentence restating what the auditor asked for;
   - the evidence list (date, work item or link) for the audit period;
   - for sample tests: population size, sample size, seed and the result in the auditor's words
     ("No exceptions noted", or each exception with its reason and the remediation if known);
   - a short "Still open" list for gaps, clearly marked as internal notes to resolve before sending.

## Rules

- Use only what Fieldwork returns. Never invent evidence, dates, approvers or results.
- Never state that the company is compliant or that a control is effective; describe what the
  evidence shows and leave conclusions to the auditor.
- Evidence the user cannot open appears as restricted; mention that it exists without guessing
  its content.
- Keep the draft short enough to paste into an email or the auditor's portal.
