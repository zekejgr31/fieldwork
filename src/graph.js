/**
 * Teamwork Graph, both directions:
 *  - read: pull requests and deployments linked to a sampled work item (curated
 *    queries, as the user), used by the change management attribute tests;
 *  - write: every control becomes a document in the graph through the
 *    graph:connector module, so Rovo Search and any agent can find its status.
 */
import api, { getAppContext } from '@forge/api';
import { graph } from '@forge/teamwork-graph';
import { logFailure } from './core/log.js';

export { controlDocument } from './core/graphdoc.js';

const LOOKUPS = {
  pullRequests: {
    field: 'jiraWorkItemLinkedExternalPullRequests',
    fragment: '... on ExternalPullRequest { id displayName title url status displayId }',
    label: (n) =>
      [n.displayId ? `#${n.displayId}` : null, n.title || n.displayName, n.status ? `(${String(n.status).toLowerCase()})` : null]
        .filter(Boolean)
        .join(' '),
  },
  deployments: {
    field: 'jiraWorkItemLinkedExternalDeployments',
    fragment: '... on ExternalDeployment { id displayName url }',
    label: (n) => n.displayName,
  },
};

export function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

async function lookup(kind, id) {
  const { field, fragment, label } = LOOKUPS[kind];
  const query = `query fieldwork_${field}($id: ID!) {
    ${field}(id: $id, first: 10) { edges { node { ${fragment} } } }
  }`;
  const res = await api.asUser().requestTeamworkGraph(query, { id });
  const json = await res.json();
  if (json?.errors?.length) throw new Error(json.errors.map((e) => e.message).join('; '));
  return (json?.data?.[field]?.edges ?? [])
    .map((e) => e?.node)
    .filter((n) => n?.url)
    .map((n) => ({ label: label(n) || n.url, url: n.url, status: n.status ?? null }));
}

/**
 * Linked pull requests and deployments for a work item. A list is null when that
 * lookup failed, so the attribute test reports "could not check" instead of a gap.
 */
export async function linkedEngineeringWork(cloudId, issueId) {
  if (!cloudId || !issueId) return { pullRequests: null, deployments: null };
  const id = workItemAri(cloudId, issueId);
  const [prs, deployments] = await Promise.allSettled([lookup('pullRequests', id), lookup('deployments', id)]);
  const value = (r, what) => {
    if (r.status === 'fulfilled') return r.value;
    logFailure(`Teamwork Graph ${what} lookup`, r.reason);
    return null;
  };
  return { pullRequests: value(prs, 'pull request'), deployments: value(deployments, 'deployment') };
}

// ---------- write: controls as documents in the graph ----------

/** The Fieldwork page in Jira, so search results open the register. */
export function registerUrl(baseUrl) {
  try {
    const ctx = getAppContext();
    const appId = ctx?.appAri?.appId;
    const envId = ctx?.environmentAri?.environmentId;
    if (baseUrl && appId && envId) return `${baseUrl}/jira/apps/${appId}/${envId}`;
  } catch {
    // fall through
  }
  return baseUrl || 'https://www.atlassian.com';
}

/** Pushes control documents to the graph. Never throws: the register works without it. */
export async function pushControlDocuments(connectionId, documents) {
  if (!connectionId || !documents.length) return { pushed: 0, skipped: true };
  let pushed = 0;
  let errors = 0;
  for (let i = 0; i < documents.length; i += 50) {
    try {
      const res = await graph.setObjects({ objects: documents.slice(i, i + 50), connectionId });
      if (res?.success) pushed += res.results?.accepted?.length ?? 0;
      else errors += 1;
      errors += res?.results?.rejected?.length ?? 0;
    } catch (error) {
      errors += 1;
      logFailure('Teamwork Graph push', error);
    }
  }
  if (errors) console.warn(`Fieldwork Teamwork Graph push: ${errors} error(s), ${pushed} pushed`);
  return { pushed, errors };
}

export async function deleteControlDocument(connectionId, controlId) {
  if (!connectionId) return;
  try {
    await graph.deleteObjectsByExternalId({ objectType: 'atlassian:document', externalIds: [`fieldwork-control-${controlId}`], connectionId });
  } catch (error) {
    logFailure('Teamwork Graph delete', error);
  }
}
