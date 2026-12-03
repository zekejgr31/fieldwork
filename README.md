# Fieldwork: find your audit exceptions before your auditor does

> AI can think. Knowing what to do takes context.

Every SOC 2, ISO 27001 or HIPAA audit ends the same way: a list of requests from the auditor
("provide the population of production changes and evidence for this sample", "show the
quarterly access review for Q3"), and weeks of screenshots, spreadsheets and chasing people.
Most of that evidence already lives in Jira: access reviews, change requests, offboarding tickets,
incident reviews, vulnerability fixes. What is missing is the context an auditor brings:
**which control each work item proves, whether every quarter and month of the audit period is
covered, and whether the control actually worked on a random sample.**

**Fieldwork** is a Forge app for Jira that brings that insider knowledge to the team being audited.
It keeps the control register in Jira, links the work items that prove each control operated, and
tests event-driven controls the way an auditor does, so you find the exceptions months before
fieldwork starts, not during it.

Built for compliance leads, security engineers and engineering managers in regulated companies
(SaaS selling to enterprises, fintech, healthtech), and for the auditors they work with.

| Where | What you get |
|---|---|
| **Fieldwork page** (Jira, Apps menu) | Audit readiness per framework, the controls to fix first, every control with its coverage per quarter or month, evidence and sample tests |
| **Work item panel** | Which controls a work item proves, whether it was sampled and passed, and one click to use it as evidence |
| **Evidence rules** | Label a work item (`fw-access-review`) and it is linked to its control when it is resolved, every day |
| **Sample tests** | JQL population for the audit period, reproducible random sample, automatic attribute checks, exceptions with reasons |
| **Rovo** | The *Fieldwork* agent answers "which controls have no evidence?", finds evidence, runs tests and drafts the answer to an auditor's request |
| **MCP** | Claude Code, Cursor or any MCP client checks readiness, links evidence it produced and runs tests, through the Atlassian MCP server |
| **Teamwork Graph** | Reads linked pull requests and deployments to test change management; publishes every control's status as a document so Rovo Search finds it |

## See it

**Demo video (3 min):** https://youtu.be/NKEBXsdwyL8

| | |
|---|---|
| ![Audit readiness for the FY2026 period](docs/screenshots/01-readiness.jpg) | ![A quarterly control with a Q3 gap](docs/screenshots/02-coverage-gap.jpg) |
| **Readiness:** a score per framework, every control by status, what to fix first | **Coverage by slice:** Q1 and Q2 covered, Q3 a gap, Q4 due |
| ![Sample test with two exceptions](docs/screenshots/05-sample-test.jpg) | ![Rovo drafts the auditor response](docs/screenshots/06-rovo-auditor-response.jpg) |
| **Sample test:** every change approved by someone other than its implementer or requester | **Rovo** drafts the response to the auditor's request |
| ![Claude Code links evidence over MCP](docs/screenshots/08-claude-code-mcp.jpg) | ![Evidence credited to Claude Code via MCP](docs/screenshots/09-credited-via-mcp.jpg) |
| **Claude Code over MCP** links the restore test it just finished | **Credited honestly** in the control's evidence |

## How auditors think, built in

- **Audit periods are sliced.** A Type II audit covers a window, for example Jan 1 to Dec 31. A
  quarterly control needs evidence dated inside *every* quarter, a monthly control every month, an
  annual control once. Fieldwork shows each slice as covered, a gap, due now or upcoming, and warns
  before the current one closes empty.
- **Event-driven controls are tested by sample.** For "every production change is approved by
  someone other than its author", the auditor asks for the population (all changes in the period),
  picks a random sample, and checks attributes on each item. Fieldwork does exactly that:
  - population: plain JQL, automatically limited to the audit period (or use `{start}` and `{end}`);
  - sample: default sizes by population (all up to 10, then 10, 25 or 40; editable), drawn from a
    **seed** so anyone can re-perform the selection and get the same items;
  - attributes: approved before it was done (Jira Service Management approvals or a move to the
    approval status, from the changelog), **independent approver** (not the implementer or the
    requester), **linked pull request** and **linked deployment** (Teamwork Graph), **within SLA**,
    **evidence attached**;
  - result in the auditor's words: "No exceptions noted", or every exception with its reason
    ("Approved by Dana Ruiz, who also implemented it"). Checks that cannot run are reported as
    "not checked", never silently passed.
- **Answering a request is one step.** The auditor response for a control bundles the description,
  criteria, a dated evidence table and the test result, plus a list of what to fix before sending.
  A CSV evidence index covers the whole register.

## The starter library

23 common controls in plain language (our own wording, not framework text), each mapped to the
**SOC 2** Trust Services Criteria, **ISO/IEC 27001:2022** (Annex A and clauses) and the **HIPAA
Security Rule** (45 CFR 164), with evidence rules and sample tests ready to use: access reviews,
privileged access, MFA, onboarding approvals, offboarding within two days, change management,
vulnerability scanning and SLAs, penetration testing, incident response, backups and restore tests,
disaster recovery, vendor reviews, asset inventory, encryption, training, risk assessment, internal
audit and management review. Edit them, add your own, or mark them not applicable.

> Mappings are a starting point, not legal or audit advice. Review them with your auditor.

| Label a work item with | It becomes evidence for |
|---|---|
| `fw-access-review` | ACC-03 Quarterly user access review |
| `fw-privileged-review` | ACC-04 Privileged access review |
| `fw-change` | CHG-01 Production changes (population for the sample test) |
| `fw-offboarding` | ACC-02 Access removed when people leave (SLA test) |
| `fw-vuln-scan` / `fw-vulnerability` | VUL-01 Monthly scanning / VUL-02 Critical fixes within 30 days |
| `fw-restore-test` | BCK-01 Backups restored in a test |
| `fw-security-incident` | INC-01 Security incidents handled and reviewed |

Every control shows its own label or population JQL.

## How it works

```
 Jira work items ──► evidence rules (daily, JQL) ─┐
 Work item panel ──► "use as evidence" ───────────┤
 Rovo agent / MCP ─► link evidence ───────────────┼──► control register (Forge KVS)
                                                  │        │
 JQL population ──► seeded sample ──► attribute tests ─────┤
   ├─ changelog + JSM approvals (approval, independent approver)
   └─ Teamwork Graph (linked pull requests, deployments)
                                                           ▼
            Fieldwork page · Rovo agent + skill · MCP tools · Teamwork Graph documents
```

## Modules

| Module | Key | Purpose |
|---|---|---|
| `jira:globalPage` | `fieldwork-home` | Readiness, controls, evidence, sample tests, settings |
| `jira:issueContext` | `fieldwork-panel` | Evidence status of the current work item |
| `rovo:agent` | `fieldwork-agent` | Conversational audit readiness |
| `rovo:skill` | `fieldwork-pbc-response` | Playbook for answering an auditor's request |
| `rovo:mcp` | `fieldwork-mcp` | Exposes the nine actions as MCP tools |
| `action` × 9 | `fieldwork-*` | Readiness, gaps, controls, control, find evidence, link evidence, run test, auditor response, work item evidence |
| `scheduledTrigger` | `fieldwork-daily` | Runs evidence rules and refreshes the graph every day |
| `scheduledTrigger` | `fieldwork-personal-data-report` | Weekly personal data report: erases closed accounts, refreshes renamed ones |
| `graph:connector` | `fieldwork-graph` | Publishes controls to the Teamwork Graph as documents |

## Use it from Claude Code (MCP)

```bash
claude mcp add --transport http fieldwork https://mcp.atlassian.com/forge/<app-id>
```

A site admin enables the tools once (Atlassian Administration → Apps → Connected apps → Fieldwork
→ Tools). Add [`agent-skills/fieldwork/SKILL.md`](agent-skills/fieldwork/SKILL.md) to your agent so
it records evidence when it finishes work that proves a control (a restore test, a reviewed change)
and answers readiness questions. Entries show up as "Claude Code via MCP for &lt;you&gt;".

## Teamwork Graph

- **Consumes** the Teamwork Graph API (`requestTeamworkGraph`, as the user) with the curated
  queries `jiraWorkItemLinkedExternalPullRequests` and `jiraWorkItemLinkedExternalDeployments`:
  the change management test checks that each sampled change has a reviewed pull request and a
  deployment.
- **Connects data into the graph** with the `graph:connector` module and `@forge/teamwork-graph`:
  once a site admin adds the Fieldwork connection (Atlassian Administration → Apps → Connected apps
  → Fieldwork → Connections), every control becomes an `atlassian:document` with its status,
  coverage and last test result, refreshed on every change and daily. Rovo Search and any agent can
  then answer "is our access review done?". The documents never include evidence titles.

## Privacy and security

- Runs entirely on Atlassian (Forge). No external egress.
- Everything a person triggers runs **as that person**: tests and evidence searches only see what
  they can see. Evidence and sampled work items a viewer cannot open are shown as "restricted",
  without their titles. Only the daily evidence rule runs as the app.
- By default only Jira administrators change controls and settings (switchable); everyone can
  link evidence, and every change is recorded in the control's activity trail with who and how.
- See [PRIVACY.md](PRIVACY.md).

## Develop

```bash
npm install
npm test          # unit tests for periods, sampling, attribute tests, readiness, matching and rendering
forge deploy
forge install --site <your-site>.atlassian.net --product jira
```

Pure logic lives in `src/core/` (no Forge imports) and is covered by `test/core.test.mjs`.
The Forge-facing code is in `src/` (`service.js`, `jira.js`, `graph.js`, `actions.js`,
`resolvers.js`, `triggers.js`) and the UI Kit pages are in `src/frontend/`.

## License

MIT
