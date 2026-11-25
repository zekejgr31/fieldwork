/**
 * Turns raw Jira, Jira Service Management and Teamwork Graph responses into the
 * small "facts" object that attribute tests read. Pure: no Forge imports, so it can
 * be tested with fixtures.
 */

/** Jira dates look like 2026-03-02T10:15:30.000+0000; make them strict ISO-8601 in UTC. */
export function parseJiraDate(value) {
  if (!value) return null;
  const raw = typeof value === 'object' ? value.iso8601 ?? value.jira ?? null : value;
  if (!raw) return null;
  const fixed = String(raw).replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(fixed);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function person(user) {
  if (!user?.accountId) return null;
  return { id: user.accountId, name: user.displayName ?? 'Someone' };
}

/** Status transitions from changelog histories, oldest first. */
export function transitionsFrom(histories) {
  const out = [];
  for (const h of Array.isArray(histories) ? histories : []) {
    const at = parseJiraDate(h?.created);
    if (!at) continue;
    for (const item of h.items ?? []) {
      if (item?.field !== 'status' && item?.fieldId !== 'status') continue;
      out.push({ at, from: item.fromString ?? null, to: item.toString ?? null, by: person(h.author) });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** JSM approvals (GET /rest/servicedeskapi/request/{key}/approval). */
export function approvalsFrom(response) {
  const values = Array.isArray(response?.values) ? response.values : Array.isArray(response) ? response : [];
  return values.map((v) => ({
    name: v.name ?? 'Approval',
    decision: String(v.finalDecision ?? 'pending').toLowerCase(),
    at: parseJiraDate(v.completedDate) ?? null,
    approvers: (v.approvers ?? [])
      .map((a) => ({ ...person(a.approver), decision: String(a.approverDecision ?? 'pending').toLowerCase() }))
      .filter((a) => a.id),
  }));
}

/**
 * Builds facts for one work item.
 * @param issue Jira issue JSON (fields + optional changelog)
 * @param extra { histories, jsm, remoteLinks, graph: { pullRequests, deployments } | null }
 */
export function buildFacts(issue, extra = {}) {
  const f = issue?.fields ?? {};
  const histories = extra.histories ?? issue?.changelog?.histories ?? [];
  return {
    key: issue?.key,
    id: issue?.id,
    summary: f.summary ?? '',
    status: f.status?.name ?? null,
    statusCategory: f.status?.statusCategory?.key ?? null,
    created: parseJiraDate(f.created),
    resolved: parseJiraDate(f.resolutiondate),
    reporter: person(f.reporter),
    assignee: person(f.assignee),
    transitions: transitionsFrom(histories),
    jsmApprovals: extra.jsm === undefined || extra.jsm === null ? null : approvalsFrom(extra.jsm),
    attachments: Array.isArray(f.attachment) ? f.attachment.length : 0,
    remoteLinks: Array.isArray(extra.remoteLinks) ? extra.remoteLinks.length : null,
    // null means "could not check" (no graph, or that lookup failed); [] means "checked, none linked".
    pullRequests: Array.isArray(extra.graph?.pullRequests) ? extra.graph.pullRequests : null,
    deployments: Array.isArray(extra.graph?.deployments) ? extra.graph.deployments : null,
  };
}
