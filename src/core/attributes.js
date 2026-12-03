/**
 * Attribute tests: what an auditor checks on every sampled item. Each test reads
 * the facts of one work item and returns pass, fail (an exception), unknown (could
 * not be checked, never silently counted as a pass) or skipped (does not apply).
 */
import { elapsedDays, formatDate, toIsoDate } from './dates.js';

export const ATTRIBUTES = {
  approvedBeforeDone: {
    label: 'Approved before done',
    help: 'A Jira Service Management approval, or a move to the approval status, before the work item was resolved.',
  },
  segregationOfDuties: {
    label: 'Independent approver',
    help: 'Whoever approved it is not the person who implemented it (assignee) or requested it (reporter).',
  },
  linkedPullRequest: {
    label: 'Linked pull request',
    help: 'Teamwork Graph shows at least one pull request linked to the work item.',
  },
  linkedDeployment: {
    label: 'Linked deployment',
    help: 'Teamwork Graph shows at least one deployment linked to the work item.',
  },
  withinSla: {
    label: 'Done within SLA',
    help: 'Resolved within the SLA, counted in calendar days from creation.',
  },
  documented: {
    label: 'Evidence attached',
    help: 'Has at least one attachment or linked document.',
  },
};

export const ATTRIBUTE_KEYS = Object.keys(ATTRIBUTES);
export const DEFAULT_APPROVAL_STATUSES = ['Approved'];

export function normalizeAttributes(list) {
  const wanted = Array.isArray(list) ? list : String(list ?? '').split(/[\s,;]+/);
  return ATTRIBUTE_KEYS.filter((k) => wanted.includes(k));
}

export function parseStatuses(value) {
  const list = (Array.isArray(value) ? value : String(value ?? '').split(/[,;\n]/)).map((s) => String(s).trim()).filter(Boolean);
  return list.length ? list.slice(0, 5) : DEFAULT_APPROVAL_STATUSES;
}

const day = (iso) => formatDate(toIsoDate(iso));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** When the work item was done: its resolution date, or the last transition if it is in a done status. */
export function doneAt(facts) {
  if (facts.resolved) return facts.resolved;
  if (facts.statusCategory === 'done' && facts.transitions?.length) return facts.transitions.at(-1).at;
  return null;
}

/** Who implemented the work: the assignee, or whoever moved it to done. */
export function implementerOf(facts) {
  if (facts.assignee) return facts.assignee;
  if (facts.statusCategory === 'done' && facts.transitions?.length) return facts.transitions.at(-1).by;
  return null;
}

/** Every approval we can see, oldest first: JSM approvals and moves into an approval status. */
export function approvalsOf(facts, approvalStatuses = DEFAULT_APPROVAL_STATUSES) {
  const names = approvalStatuses.map((s) => s.toLowerCase());
  const out = [];
  for (const a of facts.jsmApprovals ?? []) {
    if (a.decision !== 'approved' || !a.at) continue;
    const approvers = a.approvers.filter((p) => p.decision === 'approved');
    out.push({ source: 'jsm', at: a.at, approvers: approvers.length ? approvers : a.approvers, what: a.name });
  }
  for (const t of facts.transitions ?? []) {
    if (!t.to || !names.includes(t.to.toLowerCase())) continue;
    out.push({ source: 'status', at: t.at, approvers: t.by ? [t.by] : [], what: t.to });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

function names(people) {
  return people.map((p) => p.name).join(', ') || 'someone';
}

function describeApproval(a) {
  return a.source === 'jsm'
    ? `${names(a.approvers)} approved it on ${day(a.at)} (${a.what})`
    : `${names(a.approvers)} moved it to ${a.what} on ${day(a.at)}`;
}

function testApproval(facts, options) {
  const done = doneAt(facts);
  if (!done) return { outcome: 'skipped', reason: 'Not resolved yet.' };
  const approvals = approvalsOf(facts, options.approvalStatuses);
  const before = approvals.filter((a) => a.at <= done);
  if (before.length) return { outcome: 'pass', reason: `${describeApproval(before[0])}, before it was resolved.` };
  if (approvals.length) {
    return { outcome: 'fail', reason: `Approved only after it was resolved: ${describeApproval(approvals[0])}; resolved ${day(done)}.` };
  }
  const statuses = options.approvalStatuses.map((s) => `"${s}"`).join(' or ');
  return { outcome: 'fail', reason: `No approval found: no Jira Service Management approval and it never moved to ${statuses}.` };
}

function testSegregation(facts, options, attributes) {
  const done = doneAt(facts);
  const approvals = approvalsOf(facts, options.approvalStatuses).filter((a) => !done || a.at <= done);
  if (!approvals.length) {
    return attributes.includes('approvedBeforeDone')
      ? { outcome: 'skipped', reason: 'No approval to check (see the approval test).' }
      : { outcome: 'fail', reason: 'No approval found, so there is no independent approver.' };
  }
  const implementer = implementerOf(facts);
  const requester = facts.reporter;
  const independent = approvals.flatMap((a) => a.approvers).filter((p) => p.id !== implementer?.id && p.id !== requester?.id);
  if (independent.length) {
    const who = implementer ? `; implemented by ${implementer.name}` : '';
    return { outcome: 'pass', reason: `Approved by ${independent[0].name}${who}.` };
  }
  const approver = approvals[0].approvers[0];
  if (!approver) return { outcome: 'unknown', reason: 'The approval has no recorded approver.' };
  if (implementer && approver.id === implementer.id) {
    return { outcome: 'fail', reason: `Approved by ${approver.name}, who also implemented it.` };
  }
  return { outcome: 'fail', reason: `Approved by ${approver.name}, who requested it (self-approval).` };
}

function testLinked(list, what) {
  if (list === null || list === undefined) return { outcome: 'unknown', reason: `Teamwork Graph could not be checked for ${what}s.` };
  if (!list.length) return { outcome: 'fail', reason: `No ${what} linked in Teamwork Graph.` };
  const first = list[0];
  const more = list.length > 1 ? ` and ${plural(list.length - 1, 'more')}` : '';
  return { outcome: 'pass', reason: `${first.label || first.url}${more}.` };
}

function testSla(facts, options) {
  const sla = Number(options.slaDays);
  if (!Number.isFinite(sla) || sla <= 0) return { outcome: 'unknown', reason: 'No SLA is set for this test.' };
  if (!facts.created) return { outcome: 'unknown', reason: 'Creation date unknown.' };
  const done = doneAt(facts);
  const fmt = (d) => `${Math.round(d * 10) / 10} ${Math.abs(d - 1) < 0.05 ? 'day' : 'days'}`;
  if (done) {
    const took = elapsedDays(facts.created, done);
    return took <= sla
      ? { outcome: 'pass', reason: `Resolved in ${fmt(took)} (SLA ${plural(sla, 'day')}).` }
      : { outcome: 'fail', reason: `Resolved in ${fmt(took)}, over the ${plural(sla, 'day')} SLA.` };
  }
  const open = elapsedDays(facts.created, options.now ?? new Date().toISOString());
  return open > sla
    ? { outcome: 'fail', reason: `Still open after ${fmt(open)}, over the ${plural(sla, 'day')} SLA.` }
    : { outcome: 'skipped', reason: `Open for ${fmt(open)}, within the SLA so far.` };
}

function testDocumented(facts) {
  const links = facts.remoteLinks ?? 0;
  const total = facts.attachments + links;
  if (total > 0) {
    const parts = [facts.attachments ? plural(facts.attachments, 'attachment') : null, links ? plural(links, 'linked document') : null];
    return { outcome: 'pass', reason: `${parts.filter(Boolean).join(', ')}.` };
  }
  if (facts.remoteLinks === null) return { outcome: 'fail', reason: 'No attachments (linked documents could not be checked).' };
  return { outcome: 'fail', reason: 'No attachment or linked document.' };
}

/** Tests one work item. */
export function evaluate(facts, attributes, options = {}) {
  const opts = { approvalStatuses: parseStatuses(options.approvalStatuses), slaDays: options.slaDays, now: options.now };
  const outcomes = attributes.map((attribute) => {
    let r;
    switch (attribute) {
      case 'approvedBeforeDone':
        r = testApproval(facts, opts);
        break;
      case 'segregationOfDuties':
        r = testSegregation(facts, opts, attributes);
        break;
      case 'linkedPullRequest':
        r = testLinked(facts.pullRequests, 'pull request');
        break;
      case 'linkedDeployment':
        r = testLinked(facts.deployments, 'deployment');
        break;
      case 'withinSla':
        r = testSla(facts, opts);
        break;
      case 'documented':
        r = testDocumented(facts);
        break;
      default:
        r = { outcome: 'unknown', reason: 'Unknown test.' };
    }
    return { attribute, ...r };
  });
  return {
    key: facts.key,
    summary: facts.summary,
    outcomes,
    exception: outcomes.some((o) => o.outcome === 'fail'),
    people: peopleNamed(facts, outcomes),
  };
}

/**
 * The people whose names ended up in the reasons, with their account IDs, so stored
 * results can be reported and erased under Atlassian's personal data rules.
 */
function peopleNamed(facts, outcomes) {
  const seen = new Map();
  const add = (p) => {
    if (p?.id && p.name && !seen.has(p.id)) seen.set(p.id, { accountId: p.id, name: p.name });
  };
  add(facts.reporter);
  add(facts.assignee);
  (facts.transitions ?? []).forEach((t) => add(t.by));
  (facts.jsmApprovals ?? []).forEach((a) => (a.approvers ?? []).forEach(add));
  const text = outcomes.map((o) => o.reason ?? '').join('\n');
  return [...seen.values()].filter((p) => text.includes(p.name));
}

/** Rolls item results up into the line an auditor writes in the report. */
export function summarize(items, attributes) {
  const byAttribute = Object.fromEntries(attributes.map((a) => [a, { pass: 0, fail: 0, unknown: 0, skipped: 0 }]));
  let unknown = 0;
  for (const item of items) {
    for (const o of item.outcomes) {
      if (byAttribute[o.attribute]) byAttribute[o.attribute][o.outcome] += 1;
      if (o.outcome === 'unknown') unknown += 1;
    }
  }
  const tested = items.length;
  const exceptions = items.filter((i) => i.exception).length;
  let conclusion;
  if (!tested) conclusion = 'Nothing to test: the population is empty for this period.';
  else if (!exceptions) conclusion = 'No exceptions noted.';
  else conclusion = `${plural(exceptions, 'exception')} noted in ${plural(tested, 'sampled item')}.`;
  if (unknown) conclusion += ` ${plural(unknown, 'check')} could not be performed.`;
  return { tested, exceptions, unknown, passRate: tested ? (tested - exceptions) / tested : null, byAttribute, conclusion };
}

/** Which extra lookups a test needs, so the backend only fetches what it will read. */
export function needsFor(attributes) {
  return {
    changelog: attributes.includes('approvedBeforeDone') || attributes.includes('segregationOfDuties'),
    jsm: attributes.includes('approvedBeforeDone') || attributes.includes('segregationOfDuties'),
    graph: attributes.includes('linkedPullRequest') || attributes.includes('linkedDeployment'),
    remoteLinks: attributes.includes('documented'),
  };
}
