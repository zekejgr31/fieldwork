# Fieldwork privacy policy

_Last updated: December 2, 2026_

Fieldwork is a Forge app for Jira that helps teams prepare for security and compliance audits.
This policy explains what data it handles.

## What Fieldwork stores

In your site's installation, Fieldwork stores:

- **Settings:** the audit period, the chosen frameworks, who may edit controls, the site's cloud ID,
  the result of the last evidence collection, and the ID of the Teamwork Graph connection if an
  admin created one.
- **Controls:** the controls your team loads or writes (name, description, frequency, framework
  references, owner's Atlassian account ID and display name, evidence rule and test settings).
- **Evidence references:** for each piece of evidence, the Jira work item key, ID and summary (or,
  for a link, its URL and title), the evidence date, an optional note, and who linked it (Atlassian
  account ID, display name, how it was linked: Fieldwork page, work item panel, Rovo, MCP or an
  evidence rule, and the name of the AI agent if one linked it).
- **Sample test results:** the population query, size and seed, and for each sampled work item its
  key, summary and the outcome of each check with its reason. Reasons can include the display names
  of approvers and assignees, because that is what an independence check is about.
- **Activity trail:** for each control, the last changes with who made them and when.

Fieldwork does not copy attachments, comments or descriptions of work items.

## Where it is stored

In Forge hosted storage on Atlassian's infrastructure, in your Atlassian site's installation.
Fieldwork declares no external egress: it runs entirely on Atlassian (Forge) and sends nothing to
any server outside Atlassian.

## Teamwork Graph

If a site admin creates the Fieldwork connection in Atlassian Administration, Fieldwork publishes
each control to the Teamwork Graph as a document: its name, description, framework references,
owner name, status, coverage per period slice, count of evidence items and last test conclusion.
These documents are searchable by everyone in your Atlassian workspace (for example in Rovo Search)
and **never include evidence titles or sampled work items**. Deleting the connection deletes the
published documents.

## How it is used

Only to show the control register in Jira, answer questions in Rovo, serve the Fieldwork MCP tools,
collect evidence by the rules your team defines, and publish control documents to the Teamwork
Graph when enabled. Searches and tests run as the user who starts them, and evidence the current
user cannot open is shown without its title. Fieldwork does not sell or share your data, does not
analyze it for any other purpose and does not use it to train models.

## Retention and deletion

Data stays until someone removes the evidence or the control in Fieldwork, or the app is
uninstalled. When the app is uninstalled, Forge hosted storage for the installation is deleted
according to Atlassian's hosted storage data lifecycle.

## Closed accounts and name changes

Once a week Fieldwork reports the Atlassian account IDs it stores to Atlassian's personal data
reporting API, as Atlassian requires. When Atlassian answers that an account was closed, Fieldwork
removes that account ID and name everywhere it appears, including inside sample test reasons, which
then say "Former user"; a control owned by that account is left without an owner. When a person
changes their name, Fieldwork updates it.

## Contact

Questions or deletion requests: open an issue in the Fieldwork repository or contact the app
partner listed on the Atlassian Marketplace listing.
