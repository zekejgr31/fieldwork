/**
 * The Teamwork Graph document for a control. It carries the control, its status,
 * coverage and last test result, and deliberately never the titles of evidence
 * work items, because graph documents are searchable by everyone in the workspace.
 */
import { formatRange } from './dates.js';
import { mappingLabel } from './library.js';
import { FREQUENCIES } from './periods.js';
import { STATUS } from './readiness.js';

export function controlDocumentText(control, assessment, period) {
  const lines = [
    `Fieldwork audit control ${control.id}: ${control.name}`,
    `Status for ${period.label} (${formatRange(period.start, period.end)}): ${STATUS[assessment.status].label}.`,
    `Frequency: ${FREQUENCIES[control.frequency]?.label ?? control.frequency}.${control.owner?.name ? ` Owner: ${control.owner.name}.` : ''}`,
  ];
  const refs = mappingLabel(control.mappings);
  if (refs) lines.push(`Maps to: ${refs}.`);
  if (control.description) lines.push(`What the control requires: ${control.description}`);
  if (control.evidenceHint) lines.push(`Evidence expected: ${control.evidenceHint}`);
  if (assessment.slices?.length) lines.push(`Coverage: ${assessment.slices.map((s) => `${s.label} ${s.state}`).join(', ')}.`);
  if (assessment.issues?.length) lines.push(`Open issues: ${assessment.issues.map((i) => i.text).join(' ')}`);
  lines.push(`Evidence in this period: ${assessment.evidenceInPeriod} item${assessment.evidenceInPeriod === 1 ? '' : 's'}.`);
  if (assessment.test?.summary) lines.push(`Last sample test: ${assessment.test.summary.conclusion}`);
  if (control.keywords?.length) lines.push(`Also known as: ${control.keywords.join(', ')}.`);
  lines.push('Open Fieldwork in Jira to see the evidence and run tests.');
  return lines.join('\n');
}

export function controlDocument(control, assessment, period, url, now = new Date()) {
  const at = now.toISOString();
  return {
    schemaVersion: '1.0',
    id: `fieldwork-control-${control.id}`,
    updateSequenceNumber: now.getTime(),
    displayName: `${control.id} ${control.name}`,
    description: `Fieldwork audit control · ${STATUS[assessment.status].label} · ${period.label}`,
    url,
    createdAt: control.createdAt ?? at,
    lastUpdatedAt: control.updatedAt ?? at,
    permissions: [{ accessControls: [{ principals: [{ type: 'EVERYONE' }] }] }],
    'atlassian:document': {
      type: { category: 'DOCUMENT', mimeType: 'text/plain' },
      content: { mimeType: 'text/plain', text: controlDocumentText(control, assessment, period) },
      labels: ['fieldwork', 'audit-control', ...Object.keys(control.mappings ?? {})],
    },
  };
}
