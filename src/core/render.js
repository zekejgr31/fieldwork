/**
 * Text renderers. Rovo agents and MCP clients read Markdown; auditors get a CSV
 * evidence index. Restricted evidence (work items the reader cannot open) is
 * shown without its title.
 */
import { ATTRIBUTES } from './attributes.js';
import { actorLabel } from './control.js';
import { formatDate, formatRange } from './dates.js';
import { FREQUENCIES } from './periods.js';
import { FRAMEWORKS, FRAMEWORK_KEYS, mappingLabel } from './library.js';
import { STATUS } from './readiness.js';

const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const pct = (score) => (score === null || score === undefined ? 'n/a' : `${score}/100`);

export const SLICE_MARK = { covered: '✓', gap: '✗', due: '…', upcoming: '·' };

export function periodLine(period) {
  return `${period.label} (${formatRange(period.start, period.end)})`;
}

export function evidenceLabel(e, baseUrl = '') {
  if (e.restricted) return `${e.issueKey ? 'A work item' : 'A link'} you cannot open`;
  if (e.kind === 'issue') {
    const link = baseUrl ? `[${e.issueKey}](${baseUrl}/browse/${e.issueKey})` : e.issueKey;
    return e.title && e.title !== e.issueKey ? `${link} ${e.title}` : link;
  }
  return `[${e.title || e.url}](${e.url})`;
}

export function timeline(slices) {
  return slices.map((s) => `${s.label} ${SLICE_MARK[s.state]}`).join('  ');
}

export function renderOverview(view, { limit = 12 } = {}) {
  const lines = [`**Audit readiness: ${pct(view.score)}** for ${periodLine(view.period)}.`];
  const c = view.counts;
  lines.push(
    `${c.ready} of ${view.applicable} controls are ready. ${c.missing} have no evidence, ${c.gaps} have gaps, ${c.exceptions} have test exceptions, ${c.untested} are not tested yet and ${c.dueSoon} are due soon.`,
  );
  if (view.frameworks.length > 1 || view.framework) {
    lines.push('', view.frameworks.map((f) => `- ${f.label}: ${pct(f.score)} (${f.ready} of ${f.controls} controls ready)`).join('\n'));
  }
  if (view.gaps.length) {
    lines.push('', '**Fix first:**');
    view.gaps.slice(0, limit).forEach((g) => lines.push(`- **${g.controlId}** ${g.controlName}: ${g.text}${g.owner?.name ? ` Owner: ${g.owner.name}.` : ''}`));
    if (view.gaps.length > limit) lines.push(`- …and ${view.gaps.length - limit} more.`);
  } else if (view.applicable) {
    lines.push('', 'Nothing to fix right now: every control with something due has evidence and passing tests.');
  }
  return lines.join('\n');
}

export function renderControlList(rows, period) {
  if (!rows.length) return 'No controls yet. Load the starter library in the Fieldwork page to begin.';
  const lines = [`Controls for ${periodLine(period)}:`, '', '| Control | Frequency | Status | Evidence in period | Frameworks |', '|---|---|---|---|---|'];
  rows.forEach((r) => {
    lines.push(
      `| ${r.control.id} ${cell(r.control.name)} | ${FREQUENCIES[r.control.frequency]?.label ?? r.control.frequency} | ${STATUS[r.status].label} | ${r.evidenceInPeriod} | ${cell(mappingLabel(r.control.mappings))} |`,
    );
  });
  return lines.join('\n');
}

export function renderTestSummary(test) {
  if (!test) return 'Not tested for this period.';
  const s = test.summary;
  const lines = [
    `Population: ${test.populationSize} work item${test.populationSize === 1 ? '' : 's'}${test.truncated ? ' (first 1,000 only)' : ''}. Sample: ${s.tested} drawn with seed \`${test.seed}\` on ${formatDate(test.at?.slice(0, 10))}.`,
    `Attributes tested: ${test.attributes.map((a) => ATTRIBUTES[a]?.label ?? a).join(', ')}.`,
    `**Result: ${s.conclusion}**`,
  ];
  const exceptions = (test.items ?? []).filter((i) => i.exception);
  if (exceptions.length) {
    lines.push('', 'Exceptions:');
    exceptions.slice(0, 15).forEach((i) => {
      const reasons = i.outcomes.filter((o) => o.outcome === 'fail').map((o) => `${ATTRIBUTES[o.attribute]?.label}: ${o.reason}`);
      lines.push(`- ${i.restricted ? 'A work item you cannot open' : `**${i.key}** ${cell(i.summary)}`}: ${reasons.join(' ')}`);
    });
  }
  return lines.join('\n');
}

/** Criteria are cited only for the frameworks this audit uses (all of them when unknown). */
const inUse = (view) => (view.settings?.frameworks?.length ? view.settings.frameworks : FRAMEWORK_KEYS);

export function renderControl(view, { baseUrl = '' } = {}) {
  const { control, assessment, period } = view;
  const lines = [
    `### ${control.id} ${control.name}`,
    `Status: **${STATUS[assessment.status].label}** for ${periodLine(period)}. Frequency: ${FREQUENCIES[control.frequency]?.label ?? control.frequency}.${control.owner?.name ? ` Owner: ${control.owner.name}.` : ''}`,
  ];
  if (control.description) lines.push('', control.description);
  const refs = mappingLabel(control.mappings, inUse(view));
  if (refs) lines.push('', `Maps to: ${refs}.`);
  if (control.notApplicable) {
    lines.push('', `Marked not applicable${control.naReason ? `: ${control.naReason}` : ''}.`);
    return lines.join('\n');
  }
  if (assessment.slices.length) lines.push('', `Coverage: ${timeline(assessment.slices)}  (✓ covered, ✗ gap, … due now, · upcoming)`);
  if (assessment.issues.length) {
    lines.push('', 'Open issues:');
    assessment.issues.forEach((i) => lines.push(`- ${i.text}`));
  }
  const inPeriod = control.evidence.filter((e) => e.evidenceDate >= period.start && e.evidenceDate <= period.end);
  lines.push('', `Evidence in this period (${inPeriod.length}):`);
  if (!inPeriod.length) lines.push(`- None yet. Expected: ${control.evidenceHint || 'evidence that the control operated.'}`);
  inPeriod.slice(0, 25).forEach((e) => lines.push(`- ${formatDate(e.evidenceDate)}: ${evidenceLabel(e, baseUrl)} _(${actorLabel(e.by)})_`));
  if (control.test) {
    lines.push('', '**Sample test**', `Population JQL: \`${control.test.jql}\``, renderTestSummary(assessment.test));
  } else if (control.rule) {
    lines.push('', `Evidence rule (collected daily): \`${control.rule}\``);
  }
  return lines.join('\n');
}

/** The response to an auditor's request for one control (a "PBC" item). */
export function renderPacket(view, { baseUrl = '' } = {}) {
  const { control, assessment, period } = view;
  const inPeriod = control.evidence.filter((e) => e.evidenceDate >= period.start && e.evidenceDate <= period.end);
  const lines = [
    `## ${control.id} ${control.name}`,
    `Audit period: ${periodLine(period)}`,
    control.description ? `Control description: ${control.description}` : null,
    mappingLabel(control.mappings, inUse(view)) ? `Criteria: ${mappingLabel(control.mappings, inUse(view))}` : null,
    '',
    '| Date | Evidence | Linked by |',
    '|---|---|---|',
    ...inPeriod.map((e) => `| ${e.evidenceDate} | ${cell(evidenceLabel(e, baseUrl))} | ${cell(actorLabel(e.by))} |`),
  ].filter((l) => l !== null);
  if (!inPeriod.length) lines.push('| | No evidence linked for this period | |');
  if (control.test) {
    lines.push('', '**Test of operating effectiveness**', renderTestSummary(assessment.test));
    const sample = (assessment.test?.items ?? []).map((i) => (i.restricted ? 'restricted' : i.key));
    if (sample.length) lines.push(`Sampled items: ${sample.join(', ')}.`);
  }
  if (assessment.issues.length) {
    lines.push('', '**Open items before sending this to the auditor:**');
    assessment.issues.forEach((i) => lines.push(`- ${i.text}`));
  }
  return lines.join('\n');
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : s;
}

export function toCsv(rows) {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

/** Evidence index for the auditor: one row per evidence item, plus one row per control without evidence. */
export function evidenceIndexCsv(rows, period, baseUrl = '') {
  const header = ['Control ID', 'Control', 'Frequency', ...FRAMEWORK_KEYS.map((f) => FRAMEWORKS[f].label), 'Status', 'Evidence date', 'Evidence', 'Link', 'Linked by', 'Last test result'];
  const out = [header];
  for (const r of rows) {
    const c = r.control;
    const base = [c.id, c.name, FREQUENCIES[c.frequency]?.label ?? c.frequency, ...FRAMEWORK_KEYS.map((f) => (c.mappings?.[f] ?? []).join('; '))];
    const result = c.test ? r.test?.summary?.conclusion ?? 'Not tested' : '';
    const items = c.evidence.filter((e) => e.evidenceDate >= period.start && e.evidenceDate <= period.end);
    if (!items.length) out.push([...base, STATUS[r.status].label, '', 'No evidence', '', '', result]);
    for (const e of items) {
      const link = e.restricted ? '' : e.kind === 'issue' ? (baseUrl ? `${baseUrl}/browse/${e.issueKey}` : e.issueKey) : e.url;
      const title = e.restricted ? 'Restricted' : e.kind === 'issue' ? `${e.issueKey} ${e.title ?? ''}`.trim() : e.title;
      out.push([...base, STATUS[r.status].label, e.evidenceDate, title, link, actorLabel(e.by), result]);
    }
  }
  return toCsv(out);
}
