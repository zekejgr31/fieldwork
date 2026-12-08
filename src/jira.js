/**
 * Jira and Jira Service Management REST helpers. Everything a person triggers runs
 * as that person (so tests and evidence respect their permissions); only the daily
 * evidence rule runs as the app.
 */
import api, { route } from '@forge/api';
import { logFailure } from './core/log.js';

export class JiraError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'JiraError';
    this.status = status;
  }
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };
const FACT_FIELDS = ['summary', 'status', 'created', 'resolutiondate', 'reporter', 'assignee', 'attachment', 'issuetype', 'project'];

const client = (asApp) => (asApp ? api.asApp() : api.asUser());

async function errorText(res) {
  try {
    const json = await res.json();
    const messages = [...(json.errorMessages ?? []), ...Object.values(json.errors ?? {})];
    return messages.join(' ') || `Jira returned ${res.status}.`;
  } catch {
    return `Jira returned ${res.status}.`;
  }
}

/**
 * Runs a JQL search with the enhanced search API, following nextPageToken.
 * Returns { issues: [{ id, key, summary, resolved }], truncated }.
 */
export async function searchIssues(jql, { asApp = false, max = 1000, fields = ['summary', 'resolutiondate'] } = {}) {
  const issues = [];
  let nextPageToken;
  do {
    const res = await client(asApp).requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    if (res.status === 400) throw new JiraError(`Jira could not run this JQL: ${await errorText(res)}`, res.status);
    if (!res.ok) throw new JiraError(await errorText(res), res.status);
    const json = await res.json();
    (json.issues ?? []).forEach((i) =>
      issues.push({ id: i.id, key: i.key, summary: i.fields?.summary ?? '', resolved: i.fields?.resolutiondate ?? null, fields: i.fields }),
    );
    nextPageToken = json.nextPageToken;
  } while (nextPageToken && issues.length < max);
  return { issues: issues.slice(0, max), truncated: Boolean(nextPageToken) || issues.length > max };
}

/** One work item with the fields attribute tests read, plus its full status history when asked. */
export async function getIssueForTest(key, { changelog = false } = {}) {
  // route`` encodes every interpolated value, so the expand parameter has to be literal text.
  const fields = FACT_FIELDS.join(',');
  const path = changelog
    ? route`/rest/api/3/issue/${key}?fields=${fields}&expand=changelog`
    : route`/rest/api/3/issue/${key}?fields=${fields}`;
  const res = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new JiraError(await errorText(res), res.status);
  const issue = await res.json();
  if (changelog && issue.changelog && issue.changelog.total > (issue.changelog.histories ?? []).length) {
    issue.changelog.histories = await getAllHistories(key);
  }
  return issue;
}

async function getAllHistories(key) {
  const histories = [];
  for (let startAt = 0; startAt < 500; startAt += 100) {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) break;
    const page = await res.json();
    histories.push(...(page.values ?? []));
    if (page.isLast || !(page.values ?? []).length) break;
  }
  return histories;
}

/** JSM approvals for a request, or null when the work item is not a service request. */
export async function getJsmApprovals(key) {
  try {
    const res = await api.asUser().requestJira(route`/rest/servicedeskapi/request/${key}/approval`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function getRemoteLinks(key) {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}/remotelink`, { headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Basic facts for linking a work item as evidence: id, summary, status, resolution date. */
export async function getIssueSummary(key, { asApp = false } = {}) {
  const res = await client(asApp).requestJira(route`/rest/api/3/issue/${key}?fields=summary,status,resolutiondate,project,issuetype`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) throw new JiraError(await errorText(res), res.status);
  const json = await res.json();
  return {
    id: json.id,
    key: json.key,
    summary: json.fields?.summary ?? '',
    status: json.fields?.status?.name ?? null,
    statusCategory: json.fields?.status?.statusCategory?.key ?? null,
    resolved: json.fields?.resolutiondate ?? null,
    projectKey: json.fields?.project?.key ?? null,
  };
}

/**
 * Of the given keys, the ones the current user can open (Map key -> { summary, resolved }).
 * Uses bulk fetch, which reports missing or hidden work items instead of failing the whole call.
 */
export async function visibleIssues(keys) {
  const visible = new Map();
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100);
    try {
      const res = await api.asUser().requestJira(route`/rest/api/3/issue/bulkfetch`, {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ issueIdsOrKeys: batch, fields: ['summary', 'resolutiondate'] }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      (json.issues ?? []).forEach((issue) =>
        visible.set(issue.key, { summary: issue.fields?.summary ?? '', resolved: issue.fields?.resolutiondate ?? null }),
      );
    } catch (error) {
      logFailure('visibility check', error);
    }
  }
  return visible;
}

export async function getMyself() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const me = await res.json();
    return { accountId: me.accountId, displayName: me.displayName };
  } catch {
    return null;
  }
}

/** True when the current user is a Jira administrator. */
export async function isJiraAdmin() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return false;
    const json = await res.json();
    return Boolean(json?.permissions?.ADMINISTER?.havePermission);
  } catch {
    return false;
  }
}

let cachedBaseUrl = null;
export async function getBaseUrl() {
  if (cachedBaseUrl) return cachedBaseUrl;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } });
    if (res.ok) cachedBaseUrl = String((await res.json()).baseUrl ?? '').replace(/\/$/, '') || null;
  } catch {
    cachedBaseUrl = null;
  }
  return cachedBaseUrl;
}
