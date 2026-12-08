/**
 * Rovo actions. The same actions are exposed to the Fieldwork Rovo agent, to other
 * agents as reusable tools, and through the rovo:mcp module to MCP clients such as
 * Claude Code or Cursor. Actions always return text.
 */
import { ATTRIBUTES } from './core/attributes.js';
import { actorLabel, normalizeIssueKey } from './core/control.js';
import { formatDate } from './core/dates.js';
import { normalizeFramework } from './core/match.js';
import { STATUS } from './core/readiness.js';
import { periodLine, renderControl, renderControlList, renderOverview, renderPacket, renderTestSummary } from './core/render.js';
import { getBaseUrl } from './jira.js';
import {
  FieldworkError,
  findEvidenceCandidates,
  getControlView,
  getRegister,
  linkEvidence,
  resolveActor,
  runControlTest,
  workItemEvidence,
} from './service.js';
import { logFailure } from './core/log.js';

function safe(handler) {
  return async (payload = {}, ctx = {}) => {
    try {
      return await handler(payload, ctx);
    } catch (error) {
      if (error instanceof FieldworkError) return `Fieldwork could not do that: ${error.message}`;
      logFailure('action', error);
      return 'Fieldwork hit an unexpected error. Please try again in a moment.';
    }
  };
}

/** External agents identify themselves with recordedBy ("Claude Code"); Rovo leaves it empty. */
function actorFor(payload, ctx) {
  const recordedBy = String(payload?.recordedBy ?? '').trim();
  const external = recordedBy && !/^rovo\b/i.test(recordedBy);
  return resolveActor({
    source: external ? 'mcp' : 'rovo',
    agent: recordedBy || 'Rovo',
    accountId: ctx?.principal?.accountId ?? ctx?.accountId,
  });
}

const cloudIdFrom = (payload, ctx) => payload?.context?.cloudId ?? ctx?.cloudId ?? null;
const issueKeyFrom = (payload) => payload?.issueKey || payload?.context?.jira?.issueKey || payload?.context?.jira?.issue?.key;

function frameworkFrom(payload) {
  const raw = String(payload?.framework ?? '').trim();
  if (!raw || /^all$/i.test(raw)) return null;
  const f = normalizeFramework(raw);
  if (!f) throw new FieldworkError(`Unknown framework "${raw}". Use SOC 2, ISO 27001 or HIPAA.`);
  return f;
}

export const getReadiness = safe(async (payload) => {
  const { view } = await getRegister({ framework: frameworkFrom(payload) });
  if (!view.total) return 'There are no controls yet. Open Fieldwork in Jira (Apps menu) and load the starter library for SOC 2, ISO 27001 or HIPAA.';
  return renderOverview(view);
});

export const listGaps = safe(async (payload) => {
  const { view } = await getRegister({ framework: frameworkFrom(payload) });
  const kinds = String(payload?.kind ?? '').toLowerCase();
  let gaps = view.gaps;
  if (kinds.includes('evidence') || kinds.includes('missing')) gaps = gaps.filter((g) => g.kind === 'missing' || g.kind === 'gap');
  else if (kinds.includes('exception')) gaps = gaps.filter((g) => g.kind === 'exceptions');
  else if (kinds.includes('due')) gaps = gaps.filter((g) => g.kind === 'dueSoon');
  if (!gaps.length) return `No open gaps for ${periodLine(view.period)}${kinds ? ` of that kind` : ''}.`;
  const lines = [`${gaps.length} open item${gaps.length === 1 ? '' : 's'} for ${periodLine(view.period)}, most serious first:`, ''];
  gaps.slice(0, 40).forEach((g) => lines.push(`- **${g.controlId}** ${g.controlName}: ${g.text}${g.owner?.name ? ` Owner: ${g.owner.name}.` : ' No owner.'}`));
  return lines.join('\n');
});

export const listControlsAction = safe(async (payload) => {
  const { view } = await getRegister({ framework: frameworkFrom(payload) });
  const status = String(payload?.status ?? '').trim().toLowerCase();
  const rows = status ? view.rows.filter((r) => STATUS[r.status].label.toLowerCase().includes(status) || r.status.toLowerCase() === status) : view.rows;
  return renderControlList(rows, view.period);
});

export const getControl = safe(async (payload) => {
  if (!payload?.control) throw new FieldworkError('Tell me which control: an ID like ACC-03, a reference like CC6.2, or its name.');
  const view = await getControlView(payload.control);
  return renderControl(view, { baseUrl: (await getBaseUrl()) ?? '' });
});

export const linkEvidenceAction = safe(async (payload, ctx) => {
  if (!payload?.control) throw new FieldworkError('Tell me which control the evidence is for.');
  const { control, added, item, period } = await linkEvidence({
    control: payload.control,
    issueKey: payload.issueKey,
    url: payload.url,
    title: payload.title,
    evidenceDate: payload.evidenceDate,
    note: payload.note,
    actor: await actorFor(payload, ctx),
  });
  const what = item?.issueKey ?? item?.title ?? 'That evidence';
  if (!added) return `${what} was already linked to ${control.id} ${control.name} (dated ${formatDate(item?.evidenceDate)}).`;
  const inPeriod = item.evidenceDate >= period.start && item.evidenceDate <= period.end;
  return `Linked ${what} to **${control.id} ${control.name}** as evidence dated ${formatDate(item.evidenceDate)}, recorded as ${actorLabel(item.by)}.${
    inPeriod ? '' : ` Note: that date is outside ${periodLine(period)}, so it does not count for this audit.`
  }`;
});

export const findEvidence = safe(async (payload) => {
  if (!payload?.control) throw new FieldworkError('Tell me which control to find evidence for.');
  const { control, candidates, jql, period } = await findEvidenceCandidates({ control: payload.control });
  if (!candidates.length) {
    return `I found no unlinked work items for ${control.id} ${control.name} resolved in ${periodLine(period)}. Expected evidence: ${control.evidenceHint || 'proof the control operated'}.`;
  }
  const lines = [
    `Possible evidence for **${control.id} ${control.name}** (resolved in ${periodLine(period)}, not linked yet). Ask the user before linking any of them:`,
    '',
  ];
  candidates.forEach((c) => lines.push(`- **${c.key}** ${c.summary} (resolved ${formatDate(c.resolved)})`));
  lines.push('', `Search used: \`${jql}\``);
  return lines.join('\n');
});

export const runTest = safe(async (payload, ctx) => {
  if (!payload?.control) throw new FieldworkError('Tell me which control to test.');
  const { control, test } = await runControlTest({
    control: payload.control,
    sampleSize: payload.sampleSize,
    seed: payload.seed,
    actor: await actorFor(payload, ctx),
    cloudId: cloudIdFrom(payload, ctx),
  });
  const lines = [`**${control.id} ${control.name}**: sample test for ${periodLine(test.period)}.`, renderTestSummary(test)];
  const attrs = test.attributes.map((a) => `${ATTRIBUTES[a].label}: ${ATTRIBUTES[a].help}`);
  lines.push('', 'What each attribute means:', ...attrs.map((a) => `- ${a}`));
  return lines.join('\n');
});

export const evidencePacket = safe(async (payload) => {
  if (!payload?.control) throw new FieldworkError('Tell me which control the auditor asked about.');
  const view = await getControlView(payload.control);
  return renderPacket(view, { baseUrl: (await getBaseUrl()) ?? '' });
});

export const workItemEvidenceAction = safe(async (payload) => {
  const key = normalizeIssueKey(issueKeyFrom(payload));
  if (!key) throw new FieldworkError('Tell me the work item key, for example SEC-12.');
  const { issue, linkedTo, sampledIn } = await workItemEvidence({ issueKey: key });
  const lines = [`**${issue.key}** ${issue.summary}`];
  if (!linkedTo.length && !sampledIn.length) {
    lines.push('', 'This work item is not evidence for any control and was not sampled in a test. Use "Link evidence" to attach it to a control.');
    return lines.join('\n');
  }
  if (linkedTo.length) {
    lines.push('', 'Evidence for:');
    linkedTo.forEach((l) => lines.push(`- ${l.controlId} ${l.controlName}${l.slice ? ` (${l.slice})` : ''}, dated ${formatDate(l.evidenceDate)}, linked by ${actorLabel(l.by)}`));
  }
  if (sampledIn.length) {
    lines.push('', 'Sampled in tests:');
    sampledIn.forEach((s) => {
      const fails = s.outcomes.filter((o) => o.outcome === 'fail').map((o) => o.reason);
      lines.push(`- ${s.controlId} ${s.controlName}: ${s.exception ? `exception (${fails.join(' ')})` : 'passed'} (seed ${s.seed})`);
    });
  }
  return lines.join('\n');
});
