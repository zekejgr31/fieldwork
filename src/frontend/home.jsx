import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  CheckboxGroup,
  CodeBlock,
  DatePicker,
  DonutChart,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  RadioGroup,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
  Toggle,
  UserPicker,
  xcss,
} from '@forge/react';
import { rovo } from '@forge/bridge';
import { ATTRIBUTES, ATTRIBUTE_KEYS } from '../core/attributes.js';
import { actorLabel } from '../core/control.js';
import { formatRange } from '../core/dates.js';
import { FRAMEWORKS, FRAMEWORK_KEYS, STARTER_CONTROLS } from '../core/library.js';
import { FREQUENCIES, FREQUENCY_KEYS, isPeriodic } from '../core/periods.js';
import { STATUS } from '../core/readiness.js';
import {
  AGENT,
  Mappings,
  OUTCOME_LOZENGE,
  SectionTitle,
  Stat,
  StatusLozenge,
  Timeline,
  call,
  card,
  dateLabel,
  marks,
  section,
  warnBox,
} from './shared.jsx';

const FRAMEWORK_OPTIONS = FRAMEWORK_KEYS.map((f) => ({ label: FRAMEWORKS[f].long, value: f }));
const FREQUENCY_OPTIONS = FREQUENCY_KEYS.map((f) => ({ label: FREQUENCIES[f].label, value: f }));
const STATUS_FILTERS = [
  { label: 'All controls', value: 'all' },
  { label: 'Needs attention', value: 'attention' },
  { label: 'Ready', value: 'ready' },
  { label: 'Not applicable', value: 'na' },
];
const ISSUE_LOZENGE = {
  missing: { appearance: 'removed', text: 'No evidence' },
  gap: { appearance: 'removed', text: 'Gap' },
  exceptions: { appearance: 'removed', text: 'Exceptions' },
  untested: { appearance: 'moved', text: 'Not tested' },
  dueSoon: { appearance: 'moved', text: 'Due soon' },
};
const DONUT_COLORS = [
  { key: 'Ready', value: '#22A06B' },
  { key: 'No evidence or gaps', value: '#C9372C' },
  { key: 'Test exceptions', value: '#E56910' },
  { key: 'Not tested', value: '#CF9F02' },
  { key: 'Due soon', value: '#8F7EE7' },
  { key: 'Nothing due yet', value: '#8590A2' },
];

const NO_ROVO = "Rovo isn't available on this site, so the Fieldwork agent can't open here.";
/** rovo.open() does nothing on sites without Rovo, so check first and say so. */
const askRovo = async (prompt, onError) => {
  try {
    if (!(await rovo.isEnabled())) return onError(NO_ROVO);
    await rovo.open({ ...AGENT, prompt });
  } catch {
    onError(NO_ROVO);
  }
};
const filterBox = xcss({ minWidth: '220px' });
const selectBox = xcss({ minWidth: '230px' });

// ---------------------------------------------------------------- onboarding

function Onboarding({ settings, canEdit, busy, onSeed }) {
  const [frameworks, setFrameworks] = useState(settings.frameworks?.length ? settings.frameworks : ['soc2', 'iso27001']);
  const [start, setStart] = useState(settings.period.start);
  const [end, setEnd] = useState(settings.period.end);
  const [label, setLabel] = useState(settings.period.label);
  const count = STARTER_CONTROLS.filter((c) => frameworks.some((f) => c.mappings[f]?.length)).length;
  return (
    <Stack space="space.300">
      <EmptyState
        header="Find your audit exceptions before your auditor does"
        description="Fieldwork keeps your SOC 2, ISO 27001 or HIPAA controls in Jira, links the work items that prove each one operated, checks every quarter and month of the audit period for gaps, and tests event-driven controls on a reproducible sample, just like your auditor will."
      />
      {!canEdit ? (
        <SectionMessage appearance="information" title="Ask a Jira administrator to set up Fieldwork">
          <Text>Only Jira administrators can load the control library. Once it is loaded, everyone can link evidence.</Text>
        </SectionMessage>
      ) : (
        <Box xcss={card}>
          <Stack space="space.200">
            <Heading size="small">Set up your audit</Heading>
            <Stack space="space.050">
              <Label labelFor="fw-frameworks">Frameworks</Label>
              <CheckboxGroup name="fw-frameworks" options={FRAMEWORK_OPTIONS} value={frameworks} onChange={setFrameworks} />
            </Stack>
            <Inline space="space.200" shouldWrap>
              <Stack space="space.050">
                <Label labelFor="fw-start">Audit period starts</Label>
                <DatePicker id="fw-start" value={start} onChange={setStart} />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="fw-end">Audit period ends</Label>
                <DatePicker id="fw-end" value={end} onChange={setEnd} />
              </Stack>
              <Stack space="space.050">
                <Label labelFor="fw-label">Name</Label>
                <Textfield id="fw-label" value={label} onChange={(e) => setLabel(e.target.value)} />
              </Stack>
            </Inline>
            <Text color="color.text.subtle">
              The starter library has {String(count)} common controls written in plain language, each mapped to the criteria of the frameworks you pick, with
              evidence rules and sample tests ready to use. You can edit, add or mark controls not applicable afterwards.
            </Text>
            <Inline>
              <Button appearance="primary" isDisabled={busy || !frameworks.length} onClick={() => onSeed({ frameworks, period: { start, end, label } })}>
                {`Load ${count} starter controls`}
              </Button>
            </Inline>
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------- readiness tab

function Readiness({ view, settings, onOpen }) {
  const c = view.counts;
  const donut = [
    { status: 'Ready', count: c.ready },
    { status: 'No evidence or gaps', count: c.missing + c.gaps },
    { status: 'Test exceptions', count: c.exceptions },
    { status: 'Not tested', count: c.untested },
    { status: 'Due soon', count: c.dueSoon },
    { status: 'Nothing due yet', count: c.notDue },
  ].filter((d) => d.count > 0);
  return (
    <Stack space="space.300">
      <Inline space="space.150" shouldWrap>
        <Stat label="Audit readiness" value={view.score === null ? '—' : `${view.score}/100`} hint={settings.period.label} />
        <Stat label="Controls ready" value={`${c.ready}/${view.applicable}`} hint={c.na ? `${c.na} not applicable` : 'Applicable controls'} />
        <Stat label="Missing evidence" value={c.missing + c.gaps} hint="No evidence or a gap in a slice" />
        <Stat label="Test exceptions" value={c.exceptions} hint="Controls with failed samples" />
        <Stat label="Due soon" value={c.dueSoon} hint="Current slice still empty" />
      </Inline>

      <Inline space="space.300" shouldWrap alignBlock="start">
        <Box xcss={card}>
          <Stack space="space.150">
            <Heading size="small">By framework</Heading>
            {view.frameworks.map((f) => (
              <Stack key={f.key} space="space.050">
                <Inline spread="space-between">
                  <Text weight="medium">{FRAMEWORKS[f.key].long}</Text>
                  <Text>{f.score === null ? 'Nothing due' : `${f.score}/100`}</Text>
                </Inline>
                <ProgressBar value={(f.score ?? 0) / 100} appearance={f.score === 100 ? 'success' : 'default'} ariaLabel={`${f.label} readiness`} />
                <Text size="small" color="color.text.subtlest">{`${f.ready} of ${f.controls} controls ready`}</Text>
              </Stack>
            ))}
          </Stack>
        </Box>
        {donut.length ? (
          <Box xcss={card}>
            <DonutChart
              data={donut}
              colorAccessor="status"
              valueAccessor="count"
              labelAccessor="status"
              title="Controls by status"
              height={280}
              colorPalette={DONUT_COLORS}
              showMarkLabels
            />
          </Box>
        ) : null}
      </Inline>

      <Stack space="space.100">
        <SectionTitle count={view.gaps.length}>Fix first</SectionTitle>
        {view.gaps.length ? (
          view.gaps.slice(0, 12).map((g, i) => {
            const l = ISSUE_LOZENGE[g.kind] ?? ISSUE_LOZENGE.gap;
            return (
              <Box key={`${g.controlId}-${i}`} xcss={card}>
                <Inline spread="space-between" alignBlock="center">
                  <Stack space="space.025">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance={l.appearance}>{l.text}</Lozenge>
                      <Text weight="bold">{`${g.controlId} ${g.controlName}`}</Text>
                    </Inline>
                    <Text>{g.text}</Text>
                    <Text size="small" color="color.text.subtlest">
                      {g.owner?.name ? `Owner: ${g.owner.name}` : 'No owner yet'}
                    </Text>
                  </Stack>
                  <Button onClick={() => onOpen(g.controlId)}>Open</Button>
                </Inline>
              </Box>
            );
          })
        ) : (
          <SectionMessage appearance="success" title="Nothing to fix right now">
            <Text>Every control with something due has evidence, and every sample test passed. No exceptions noted.</Text>
          </SectionMessage>
        )}
      </Stack>
    </Stack>
  );
}

// ---------------------------------------------------------------- controls tab

const HEAD = {
  cells: [
    { key: 'control', content: 'Control', isSortable: true, width: 36 },
    { key: 'frequency', content: 'Frequency', isSortable: true, width: 12 },
    { key: 'coverage', content: 'Coverage', width: 14 },
    { key: 'status', content: 'Status', isSortable: true, width: 13 },
    { key: 'evidence', content: 'Evidence', isSortable: true, width: 8 },
    { key: 'owner', content: 'Owner', isSortable: true, width: 11 },
    { key: 'open', content: '', width: 6 },
  ],
};

function ControlsTable({ view, settings, canEdit, busy, onOpen, onAdd, onCollect }) {
  const [filter, setFilter] = useState(STATUS_FILTERS[0]);
  const rows = view.rows.filter((r) => {
    if (filter.value === 'all') return true;
    if (filter.value === 'ready') return r.status === 'ready';
    if (filter.value === 'na') return r.status === 'na';
    return !['ready', 'na', 'notDue'].includes(r.status);
  });
  const lc = settings.lastCollect;
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Box xcss={filterBox}>
          <Select inputId="fw-filter" options={STATUS_FILTERS} value={filter} onChange={(o) => setFilter(o ?? STATUS_FILTERS[0])} />
        </Box>
        <ButtonGroup>
          <Button isDisabled={busy} onClick={onCollect}>
            Collect evidence now
          </Button>
          {canEdit ? (
            <Button appearance="primary" isDisabled={busy} onClick={onAdd}>
              Add control
            </Button>
          ) : null}
        </ButtonGroup>
      </Inline>
      <Text size="small" color="color.text.subtlest">
        {lc
          ? `Evidence rules last ran ${dateLabel(lc.at.slice(0, 10))}: ${lc.added} new item${lc.added === 1 ? '' : 's'} from ${lc.rules} rule${lc.rules === 1 ? '' : 's'}. They run again every day.`
          : 'Evidence rules run every day: label a work item (for example fw-access-review) and it is linked to its control when it is resolved.'}
      </Text>
      <DynamicTable
        caption={`${rows.length} control${rows.length === 1 ? '' : 's'}`}
        head={HEAD}
        rowsPerPage={25}
        rows={rows.map((r) => ({
          key: r.control.id,
          cells: [
            {
              key: r.control.id,
              content: (
                <Stack space="space.025">
                  <Text weight="bold">{`${r.control.id} ${r.control.name}`}</Text>
                  <Text size="small" color="color.text.subtlest">
                    {r.control.domain}
                  </Text>
                </Stack>
              ),
            },
            { key: r.control.frequency, content: <Text>{FREQUENCIES[r.control.frequency]?.label ?? r.control.frequency}</Text> },
            {
              key: `cov-${r.control.id}`,
              content: isPeriodic(r.control.frequency) ? (
                <Text>{marks(r.slices)}</Text>
              ) : (
                <Text size="small">{r.control.test ? r.test?.summary?.conclusion ?? 'Not tested' : 'Per event'}</Text>
              ),
            },
            { key: STATUS[r.status].rank, content: <StatusLozenge status={r.status} /> },
            { key: r.evidenceInPeriod, content: <Text>{String(r.evidenceInPeriod)}</Text> },
            { key: r.control.owner?.name ?? '', content: <Text>{r.control.owner?.name ?? '—'}</Text> },
            {
              key: `open-${r.control.id}`,
              content: (
                <Button spacing="compact" onClick={() => onOpen(r.control.id)}>
                  Open
                </Button>
              ),
            },
          ],
        }))}
      />
    </Stack>
  );
}

// ---------------------------------------------------------------- control detail

function EvidenceList({ control, period, canEdit, busy, onRemove }) {
  const inPeriod = control.evidence.filter((e) => e.evidenceDate >= period.start && e.evidenceDate <= period.end);
  const older = control.evidence.length - inPeriod.length;
  if (!control.evidence.length) {
    return <Text color="color.text.subtle">{`No evidence yet. Expected: ${control.evidenceHint || 'proof the control operated.'}`}</Text>;
  }
  return (
    <Stack space="space.075">
      {inPeriod.map((e) => (
        <Box key={e.id} xcss={card}>
          <Inline spread="space-between" alignBlock="center">
            <Stack space="space.025">
              <Inline space="space.100" alignBlock="center">
                <Lozenge>{dateLabel(e.evidenceDate)}</Lozenge>
                {e.restricted ? (
                  <Text color="color.text.subtle">A work item you cannot open</Text>
                ) : e.kind === 'issue' ? (
                  <Text>
                    <Link href={`/browse/${e.issueKey}`}>{e.issueKey}</Link>
                    {` ${e.title && e.title !== e.issueKey ? e.title : ''}`}
                  </Text>
                ) : (
                  <Link href={e.url} openNewTab>
                    {e.title || e.url}
                  </Link>
                )}
              </Inline>
              <Text size="small" color="color.text.subtlest">
                {`Linked by ${actorLabel(e.by)}${e.note ? ` · ${e.note}` : ''}`}
              </Text>
            </Stack>
            {canEdit ? (
              <Button appearance="subtle" spacing="compact" isDisabled={busy} onClick={() => onRemove(e.id)}>
                Remove
              </Button>
            ) : null}
          </Inline>
        </Box>
      ))}
      {!inPeriod.length ? <Text color="color.text.subtle">No evidence dated inside this audit period.</Text> : null}
      {older ? <Text size="small" color="color.text.subtlest">{`${older} older item${older === 1 ? '' : 's'} outside ${period.label} not shown.`}</Text> : null}
    </Stack>
  );
}

function AddEvidence({ control, busy, onLink }) {
  const [ref, setRef] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [candidates, setCandidates] = useState(null);
  const [searching, setSearching] = useState(false);
  const isUrl = /^https:\/\//i.test(ref.trim());
  const submit = async (payload) => {
    const ok = await onLink(payload);
    if (ok) {
      setRef('');
      setTitle('');
      setDate('');
    }
  };
  const suggest = async () => {
    setSearching(true);
    const res = await call('candidates', { controlId: control.id });
    setSearching(false);
    setCandidates(res.ok ? res.data : { error: res.error });
  };
  return (
    <Stack space="space.150">
      <Inline space="space.150" shouldWrap alignBlock="end">
        <Stack space="space.050">
          <Label labelFor="fw-ev-ref">Work item key or https:// link</Label>
          <Textfield id="fw-ev-ref" placeholder="SEC-12" value={ref} onChange={(e) => setRef(e.target.value)} />
        </Stack>
        {isUrl ? (
          <Stack space="space.050">
            <Label labelFor="fw-ev-title">Title</Label>
            <Textfield id="fw-ev-title" placeholder="Q3 access review export" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Stack>
        ) : null}
        <Stack space="space.050">
          <Label labelFor="fw-ev-date">Evidence date</Label>
          <DatePicker id="fw-ev-date" value={date} placeholder="Resolution date" onChange={setDate} />
        </Stack>
        <Button
          appearance="primary"
          isDisabled={busy || !ref.trim()}
          onClick={() => submit(isUrl ? { url: ref.trim(), title, evidenceDate: date || undefined } : { issueKey: ref.trim(), evidenceDate: date || undefined })}
        >
          Link evidence
        </Button>
      </Inline>
      <Text size="small" color="color.text.subtlest">
        For a work item, the evidence date defaults to its resolution date. Every link records who added it.
      </Text>
      <Inline space="space.100" alignBlock="center">
        <Button isDisabled={busy || searching} onClick={suggest}>
          {searching ? 'Searching…' : 'Find likely evidence in Jira'}
        </Button>
      </Inline>
      {candidates?.error ? (
        <SectionMessage appearance="error">
          <Text>{candidates.error}</Text>
        </SectionMessage>
      ) : null}
      {candidates && !candidates.error ? (
        candidates.candidates.length ? (
          <Stack space="space.075">
            <Text size="small" color="color.text.subtle">
              Resolved in this period, mention this control and are not linked yet:
            </Text>
            {candidates.candidates.map((c) => (
              <Inline key={c.key} space="space.100" alignBlock="center">
                <Button spacing="compact" isDisabled={busy} onClick={() => submit({ issueKey: c.key })}>
                  Link
                </Button>
                <Text>
                  <Link href={`/browse/${c.key}`}>{c.key}</Link>
                  {` ${c.summary} · resolved ${dateLabel(c.resolved)}`}
                </Text>
              </Inline>
            ))}
          </Stack>
        ) : (
          <Text color="color.text.subtle">No unlinked work items resolved in this period mention this control.</Text>
        )
      ) : null}
    </Stack>
  );
}

const SAMPLE_HEAD = {
  cells: [
    { key: 'item', content: 'Sampled work item', isSortable: true, width: 34 },
    { key: 'result', content: 'Result', isSortable: true, width: 12 },
    { key: 'details', content: 'What we checked', width: 54 },
  ],
};

function SampleTest({ control, test, busy, onRun }) {
  const [size, setSize] = useState('');
  const [seed, setSeed] = useState('');
  const t = control.test;
  return (
    <Stack space="space.150">
      <Text>
        Population: every work item matching this JQL and resolved inside the audit period. Fieldwork draws a random sample you can reproduce from its seed,
        then checks each attribute on each sampled item.
      </Text>
      <CodeBlock language="sql" text={t.jql} />
      <TagGroup>
        {t.attributes.map((a) => (
          <Tag key={a} text={ATTRIBUTES[a]?.label ?? a} />
        ))}
        {t.slaDays ? <Tag text={`SLA ${t.slaDays} days`} /> : null}
      </TagGroup>
      <Inline space="space.150" alignBlock="end" shouldWrap>
        <Stack space="space.050">
          <Label labelFor="fw-size">Sample size</Label>
          <Textfield id="fw-size" type="number" width={110} placeholder={t.sampleSize ? String(t.sampleSize) : 'Auto'} value={size} onChange={(e) => setSize(e.target.value)} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="fw-seed">Seed (to reproduce a sample)</Label>
          <Textfield id="fw-seed" width={190} placeholder="New random seed" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </Stack>
        <Button appearance="primary" isDisabled={busy} onClick={() => onRun({ sampleSize: size ? Number(size) : undefined, seed: seed || undefined })}>
          {busy ? 'Testing…' : 'Run sample test'}
        </Button>
      </Inline>
      {test ? (
        <Stack space="space.150">
          <SectionMessage appearance={test.summary.exceptions ? 'warning' : test.summary.tested ? 'success' : 'information'} title={test.summary.conclusion}>
            <Text>
              {`Population ${test.populationSize}${test.truncated ? ' (first 1,000)' : ''} · sample ${test.summary.tested} · seed ${test.seed} · run ${dateLabel(test.at?.slice(0, 10))} by ${actorLabel(test.by)}`}
            </Text>
          </SectionMessage>
          {test.items?.length ? (
            <DynamicTable
              head={SAMPLE_HEAD}
              rowsPerPage={25}
              rows={test.items.map((i, idx) => ({
                key: `${i.key}-${idx}`,
                cells: [
                  {
                    key: i.key,
                    content: i.restricted ? (
                      <Text color="color.text.subtle">A work item you cannot open</Text>
                    ) : (
                      <Text>
                        <Link href={`/browse/${i.key}`}>{i.key}</Link>
                        {` ${i.summary ?? ''}`}
                      </Text>
                    ),
                  },
                  {
                    key: i.exception ? 0 : 1,
                    content: <Lozenge appearance={i.exception ? 'removed' : 'success'}>{i.exception ? 'Exception' : 'Pass'}</Lozenge>,
                  },
                  {
                    key: `d-${idx}`,
                    content: (
                      <Stack space="space.025">
                        {i.outcomes.map((o) => (
                          <Inline key={o.attribute} space="space.075" alignBlock="start">
                            <Lozenge appearance={OUTCOME_LOZENGE[o.outcome].appearance}>{OUTCOME_LOZENGE[o.outcome].text}</Lozenge>
                            <Text size="small">{`${ATTRIBUTES[o.attribute]?.label}: ${o.reason}`}</Text>
                          </Inline>
                        ))}
                      </Stack>
                    ),
                  },
                ],
              }))}
            />
          ) : null}
        </Stack>
      ) : (
        <Text color="color.text.subtle">Not tested for this audit period yet.</Text>
      )}
    </Stack>
  );
}

function ControlDetail({ row, settings, canEdit, busy, run, onBack, onEdit, onError }) {
  const c = row.control;
  const [packet, setPacket] = useState(null);
  const preparePacket = async () => {
    const res = await call('packet', { controlId: c.id });
    if (res.ok) setPacket(res.data.markdown);
    else onError(res.error);
  };
  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="start" shouldWrap>
        <Stack space="space.100">
          <Inline>
            <Button appearance="subtle" spacing="compact" onClick={onBack}>
              ← All controls
            </Button>
          </Inline>
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Heading size="medium">{`${c.id} ${c.name}`}</Heading>
            <StatusLozenge status={row.status} bold />
          </Inline>
          <Text color="color.text.subtle">
            {`${FREQUENCIES[c.frequency]?.label ?? c.frequency} · ${c.domain}${c.owner?.name ? ` · Owner: ${c.owner.name}` : ' · No owner yet'}`}
          </Text>
        </Stack>
        <ButtonGroup>
          <Button onClick={() => askRovo(`Prepare the auditor's evidence response for ${c.id} ${c.name}.`, onError)}>Ask Fieldwork</Button>
          {canEdit ? (
            <Button isDisabled={busy} onClick={() => onEdit(c)}>
              Edit control
            </Button>
          ) : null}
        </ButtonGroup>
      </Inline>

      {c.description ? <Text>{c.description}</Text> : null}
      <Mappings mappings={c.mappings} frameworks={settings.frameworks} />

      {c.notApplicable ? (
        <SectionMessage appearance="information" title="Not applicable">
          <Text>{c.naReason || 'This control is marked not applicable and is left out of the readiness score.'}</Text>
        </SectionMessage>
      ) : null}

      {row.issues.length ? (
        <Box xcss={warnBox}>
          <Stack space="space.050">
            {row.issues.map((i, idx) => (
              <Text key={idx}>{`• ${i.text}`}</Text>
            ))}
          </Stack>
        </Box>
      ) : null}

      {row.slices.length ? (
        <Stack space="space.100">
          <SectionTitle>{`Coverage in ${settings.period.label}`}</SectionTitle>
          <Timeline slices={row.slices} />
          <Text size="small" color="color.text.subtlest">
            ✓ covered · ✗ no evidence · … due now · · upcoming. Each slice needs at least one piece of evidence dated inside it.
          </Text>
        </Stack>
      ) : null}

      <Stack space="space.100">
        <SectionTitle count={row.evidenceInPeriod}>Evidence</SectionTitle>
        <EvidenceList control={c} period={settings.period} canEdit={canEdit} busy={busy} onRemove={(id) => run('unlinkEvidence', { controlId: c.id, evidenceId: id })} />
      </Stack>

      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="xsmall">Add evidence</Heading>
          <AddEvidence control={c} busy={busy} onLink={(payload) => run('linkEvidence', { controlId: c.id, ...payload })} />
        </Stack>
      </Box>

      {c.rule ? (
        <Stack space="space.100">
          <SectionTitle>Evidence rule</SectionTitle>
          <Text>Work items matching this JQL and resolved in the audit period are linked automatically every day.</Text>
          <CodeBlock language="sql" text={c.rule} />
          <Inline>
            <Button isDisabled={busy} onClick={() => run('collect', { controlId: c.id })}>
              Collect now
            </Button>
          </Inline>
        </Stack>
      ) : null}

      {c.test ? (
        <Stack space="space.100">
          <SectionTitle>Sample test</SectionTitle>
          <SampleTest control={c} test={row.test} busy={busy} onRun={(opts) => run('runTest', { controlId: c.id, ...opts })} />
        </Stack>
      ) : c.frequency === 'event' && canEdit ? (
        <SectionMessage appearance="information" title="Event-driven controls are tested by sample">
          <Text>Edit the control to add a population JQL and the attributes to test, such as an independent approval before release.</Text>
        </SectionMessage>
      ) : null}

      <Stack space="space.100">
        <SectionTitle>Auditor request</SectionTitle>
        <Text>When the auditor asks for this control, send the evidence index and test result in one reply.</Text>
        <Inline>
          <Button onClick={preparePacket}>Prepare auditor response</Button>
        </Inline>
        {packet ? <CodeBlock language="markdown" text={packet} shouldWrapLongLines /> : null}
      </Stack>

      {c.activity?.length ? (
        <Stack space="space.075">
          <SectionTitle>Activity</SectionTitle>
          {c.activity.slice(0, 8).map((a, idx) => (
            <Text key={idx} size="small" color="color.text.subtle">
              {`${dateLabel(a.at?.slice(0, 10))} · ${a.action} · ${actorLabel(a.by)}${a.detail ? ` · ${a.detail}` : ''}`}
            </Text>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}

// ---------------------------------------------------------------- control editor

function toForm(c) {
  return {
    id: c?.id ?? '',
    name: c?.name ?? '',
    domain: c?.domain ?? '',
    frequency: c?.frequency ?? 'annual',
    description: c?.description ?? '',
    evidenceHint: c?.evidenceHint ?? '',
    soc2: (c?.mappings?.soc2 ?? []).join(', '),
    iso27001: (c?.mappings?.iso27001 ?? []).join(', '),
    hipaa: (c?.mappings?.hipaa ?? []).join(', '),
    rule: c?.rule ?? '',
    testJql: c?.test?.jql ?? '',
    attributes: c?.test?.attributes ?? [],
    approvalStatuses: (c?.test?.approvalStatuses ?? ['Approved']).join(', '),
    slaDays: c?.test?.slaDays ? String(c.test.slaDays) : '',
    sampleSize: c?.test?.sampleSize ? String(c.test.sampleSize) : '',
    owner: c?.owner ?? null,
    notApplicable: Boolean(c?.notApplicable),
    naReason: c?.naReason ?? '',
  };
}

function fromForm(f) {
  return {
    id: f.id,
    name: f.name,
    domain: f.domain,
    frequency: f.frequency,
    description: f.description,
    evidenceHint: f.evidenceHint,
    mappings: { soc2: f.soc2, iso27001: f.iso27001, hipaa: f.hipaa },
    rule: f.rule,
    test: f.testJql.trim()
      ? { jql: f.testJql, attributes: f.attributes, approvalStatuses: f.approvalStatuses, slaDays: f.slaDays, sampleSize: f.sampleSize }
      : null,
    owner: f.owner,
    notApplicable: f.notApplicable,
    naReason: f.naReason,
  };
}

function Field({ id, label, children }) {
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      {children}
    </Stack>
  );
}

function ControlEditor({ editing, busy, onClose, onSave, onDelete }) {
  const create = !editing.control;
  const [f, setF] = useState(toForm(editing.control));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  return (
    <Modal onClose={onClose} width="x-large" label={create ? 'Add control' : `Edit ${f.id}`}>
      <ModalHeader>
        <ModalTitle>{create ? 'Add a control' : `Edit ${f.id} ${f.name}`}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Inline space="space.150" shouldWrap>
            {create ? (
              <Field id="ce-id" label="ID">
                <Textfield id="ce-id" width={120} placeholder="CUS-01" value={f.id} onChange={set('id')} />
              </Field>
            ) : null}
            <Field id="ce-name" label="Name">
              <Textfield id="ce-name" width={360} value={f.name} onChange={set('name')} />
            </Field>
            <Field id="ce-domain" label="Area">
              <Textfield id="ce-domain" width={200} placeholder="Access control" value={f.domain} onChange={set('domain')} />
            </Field>
          </Inline>
          <Inline space="space.150" shouldWrap>
            <Field id="ce-frequency" label="Frequency">
              <Box xcss={selectBox}>
                <Select
                  inputId="ce-frequency"
                  options={FREQUENCY_OPTIONS}
                  value={FREQUENCY_OPTIONS.find((o) => o.value === f.frequency)}
                  onChange={(o) => setF({ ...f, frequency: o?.value ?? 'annual' })}
                />
              </Box>
            </Field>
            <Stack space="space.050">
              <UserPicker
                label="Owner"
                name="ce-owner"
                placeholder="Who runs this control?"
                defaultValue={f.owner?.accountId}
                onChange={(u) => setF({ ...f, owner: u?.id ? { accountId: u.id, name: u.name } : null })}
              />
            </Stack>
          </Inline>
          <Field id="ce-description" label="What the control requires">
            <TextArea id="ce-description" value={f.description} onChange={set('description')} resize="smart" />
          </Field>
          <Field id="ce-hint" label="Evidence expected">
            <Textfield id="ce-hint" value={f.evidenceHint} onChange={set('evidenceHint')} />
          </Field>
          <Inline space="space.150" shouldWrap>
            <Field id="ce-soc2" label="SOC 2 criteria">
              <Textfield id="ce-soc2" width={180} placeholder="CC6.2, CC6.3" value={f.soc2} onChange={set('soc2')} />
            </Field>
            <Field id="ce-iso" label="ISO 27001 controls">
              <Textfield id="ce-iso" width={180} placeholder="A.5.18" value={f.iso27001} onChange={set('iso27001')} />
            </Field>
            <Field id="ce-hipaa" label="HIPAA citations">
              <Textfield id="ce-hipaa" width={220} placeholder="164.308(a)(4)(ii)(C)" value={f.hipaa} onChange={set('hipaa')} />
            </Field>
          </Inline>
          <Field id="ce-rule" label="Evidence rule (JQL, optional)">
            <TextArea id="ce-rule" isMonospaced placeholder='labels = "fw-access-review" AND statusCategory = Done' value={f.rule} onChange={set('rule')} />
          </Field>
          <Box xcss={card}>
            <Stack space="space.150">
              <Heading size="xsmall">Sample test (for event-driven controls)</Heading>
              <Field id="ce-test" label="Population JQL">
                <TextArea id="ce-test" isMonospaced placeholder='labels = "fw-change" AND statusCategory = Done' value={f.testJql} onChange={set('testJql')} />
              </Field>
              <Text size="small" color="color.text.subtlest">
                Without {'{start}'} or {'{end}'}, Fieldwork limits the population to work items resolved inside the audit period.
              </Text>
              <Field id="ce-attrs" label="Attributes to test">
                <CheckboxGroup
                  name="ce-attrs"
                  options={ATTRIBUTE_KEYS.map((a) => ({ label: `${ATTRIBUTES[a].label}: ${ATTRIBUTES[a].help}`, value: a }))}
                  value={f.attributes}
                  onChange={(values) => setF({ ...f, attributes: values })}
                />
              </Field>
              <Inline space="space.150" shouldWrap>
                <Field id="ce-approval" label="Approval statuses">
                  <Textfield id="ce-approval" width={200} value={f.approvalStatuses} onChange={set('approvalStatuses')} />
                </Field>
                <Field id="ce-sla" label="SLA (days)">
                  <Textfield id="ce-sla" type="number" width={100} value={f.slaDays} onChange={set('slaDays')} />
                </Field>
                <Field id="ce-sample" label="Sample size">
                  <Textfield id="ce-sample" type="number" width={100} placeholder="Auto" value={f.sampleSize} onChange={set('sampleSize')} />
                </Field>
              </Inline>
            </Stack>
          </Box>
          <Toggle id="ce-na" label="Not applicable" isChecked={f.notApplicable} onChange={() => setF({ ...f, notApplicable: !f.notApplicable })} />
          {f.notApplicable ? (
            <Field id="ce-na-reason" label="Why it does not apply">
              <Textfield id="ce-na-reason" value={f.naReason} onChange={set('naReason')} />
            </Field>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Inline spread="space-between" grow="fill">
          {!create ? (
            confirmDelete ? (
              <Button appearance="danger" isDisabled={busy} onClick={() => onDelete(f.id)}>
                Delete for good
              </Button>
            ) : (
              <Button appearance="subtle" onClick={() => setConfirmDelete(true)}>
                Delete control
              </Button>
            )
          ) : (
            <Text> </Text>
          )}
          <ButtonGroup>
            <Button appearance="subtle" onClick={onClose}>
              Cancel
            </Button>
            <Button appearance="primary" isDisabled={busy || !f.name.trim() || (create && !f.id.trim())} onClick={() => onSave(fromForm(f), create)}>
              {create ? 'Add control' : 'Save'}
            </Button>
          </ButtonGroup>
        </Inline>
      </ModalFooter>
    </Modal>
  );
}

// ---------------------------------------------------------------- settings tab

function SettingsTab({ data, busy, run, onError }) {
  const { settings, canEdit, mcpUrl } = data;
  const [start, setStart] = useState(settings.period.start);
  const [end, setEnd] = useState(settings.period.end);
  const [label, setLabel] = useState(settings.period.label);
  const [frameworks, setFrameworks] = useState(settings.frameworks);
  const [policy, setPolicy] = useState(settings.editPolicy);
  const [csv, setCsv] = useState(null);
  const buildCsv = async () => {
    const res = await call('packet', {});
    if (res.ok) setCsv(res.data.csv);
    else onError(res.error);
  };
  return (
    <Stack space="space.300">
      <Box xcss={card}>
        <Stack space="space.150">
          <Heading size="small">Audit period and frameworks</Heading>
          <Inline space="space.200" shouldWrap>
            <Field id="st-start" label="Starts">
              <DatePicker id="st-start" value={start} onChange={setStart} isDisabled={!canEdit} />
            </Field>
            <Field id="st-end" label="Ends">
              <DatePicker id="st-end" value={end} onChange={setEnd} isDisabled={!canEdit} />
            </Field>
            <Field id="st-label" label="Name">
              <Textfield id="st-label" value={label} onChange={(e) => setLabel(e.target.value)} isDisabled={!canEdit} />
            </Field>
          </Inline>
          <CheckboxGroup name="st-frameworks" options={FRAMEWORK_OPTIONS} value={frameworks} onChange={setFrameworks} isDisabled={!canEdit} />
          <Field id="st-policy" label="Who can change controls and settings">
            <RadioGroup
              name="st-policy"
              options={[
                { label: 'Jira administrators (recommended: keeps the evidence trail trustworthy)', value: 'admins' },
                { label: 'Everyone who can open Fieldwork', value: 'everyone' },
              ]}
              value={policy}
              isDisabled={!canEdit}
              onChange={(e) => setPolicy(e?.target?.value ?? e)}
            />
          </Field>
          <Text size="small" color="color.text.subtlest">
            Everyone can link evidence; each link records who added it. Changing the period keeps all evidence and re-checks every control.
          </Text>
          {canEdit ? (
            <ButtonGroup>
              <Button appearance="primary" isDisabled={busy} onClick={() => run('saveSettings', { period: { start, end, label }, frameworks, editPolicy: policy })}>
                Save settings
              </Button>
              <Button isDisabled={busy} onClick={() => run('seed', { frameworks, period: { start, end, label } })}>
                Add missing starter controls
              </Button>
            </ButtonGroup>
          ) : null}
        </Stack>
      </Box>

      <Box xcss={card}>
        <Stack space="space.150">
          <Heading size="small">Evidence index for your auditor</Heading>
          <Text>One row per piece of evidence in the period, with the control, its criteria, the link, who added it and the last test result. Paste it into a spreadsheet.</Text>
          <Inline>
            <Button onClick={buildCsv}>Build evidence index (CSV)</Button>
          </Inline>
          {csv ? <CodeBlock language="text" text={csv} /> : null}
        </Stack>
      </Box>

      <Box xcss={card}>
        <Stack space="space.150">
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">Teamwork Graph</Heading>
            <Lozenge appearance={settings.graphConnected ? 'success' : 'default'}>{settings.graphConnected ? 'Connected' : 'Not connected'}</Lozenge>
          </Inline>
          <Text>
            Fieldwork reads linked pull requests and deployments from the Teamwork Graph to test change management, and publishes every control (status,
            coverage and test result, never evidence titles) as a document in the graph, so Rovo Search and any agent can answer “is our access review done?”.
          </Text>
          <Text size="small" color="color.text.subtlest">
            To publish: a site admin opens Atlassian Administration, Apps, Connected apps, Fieldwork, Connections, and adds the Fieldwork connection.
          </Text>
          {canEdit && settings.graphConnected ? (
            <Inline>
              <Button isDisabled={busy} onClick={() => run('syncGraph', {})}>
                Publish to Teamwork Graph now
              </Button>
            </Inline>
          ) : null}
        </Stack>
      </Box>

      <Box xcss={card}>
        <Stack space="space.150">
          <Heading size="small">Use Fieldwork from AI agents (MCP)</Heading>
          <Text>
            Claude Code, Cursor or any MCP client can check readiness, link evidence and run sample tests through the Atlassian MCP server, with your permissions.
          </Text>
          {mcpUrl ? <CodeBlock language="bash" text={`claude mcp add --transport http fieldwork ${mcpUrl}`} /> : null}
          <Text size="small" color="color.text.subtlest">
            A site admin enables the tools once: Atlassian Administration, Apps, Connected apps, Fieldwork, Tools. The open-source SKILL.md in the Fieldwork repository
            teaches agents when to record evidence.
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}

// ---------------------------------------------------------------- app

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(0);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);

  const run = useCallback(async (name, payload) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await call(name, payload);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return null;
    }
    if (res.data?.view) setData(res.data);
    if (res.data?.seeded) setNotice(`Loaded ${res.data.seeded.created} controls. Label work items with the fw- labels shown in each control and Fieldwork links them automatically.`);
    if (res.data?.collected) setNotice(`Evidence rules ran: ${res.data.collected.added} new item${res.data.collected.added === 1 ? '' : 's'} linked.${res.data.collected.errors?.length ? ` Problems: ${res.data.collected.errors.join(' ')}` : ''}`);
    if (res.data?.synced) setNotice(`Published ${res.data.synced.pushed ?? 0} controls to Teamwork Graph.`);
    if (name === 'linkEvidence' && res.data?.added === false) setNotice('That evidence was already linked.');
    return res.data ?? {};
  }, []);

  useEffect(() => {
    run('home', {});
  }, [run]);

  if (!data && !error) return <Spinner label="Loading Fieldwork" />;
  if (!data) {
    return (
      <SectionMessage appearance="error" title="Fieldwork could not load">
        <Text>{error}</Text>
        <Button onClick={() => run('home', {})}>Retry</Button>
      </SectionMessage>
    );
  }

  const { view, settings, canEdit } = data;
  const row = selected ? view.rows.find((r) => r.control.id === selected) : null;
  const open = (id) => {
    setSelected(id);
    setTab(1);
  };

  return (
    <Stack space="space.300">
      <Inline spread="space-between" alignBlock="start" shouldWrap>
        <Text color="color.text.subtle">
          {`${settings.period.label} · ${formatRange(settings.period.start, settings.period.end)} · ${settings.frameworks.map((f) => FRAMEWORKS[f].label).join(' · ')}`}
        </Text>
        {view.total ? (
          <Button appearance="primary" onClick={() => askRovo(`Which controls have no evidence for ${settings.period.label}, and what should we fix first?`, setError)}>
            Ask Fieldwork
          </Button>
        ) : null}
      </Inline>

      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {notice ? (
        <SectionMessage appearance="success">
          <Text>{notice}</Text>
        </SectionMessage>
      ) : null}

      {!view.total ? (
        <Onboarding settings={settings} canEdit={canEdit} busy={busy} onSeed={(p) => run('seed', p)} />
      ) : (
        <Tabs id="fw-tabs" selected={tab} onChange={(i) => setTab(i)}>
          <TabList>
            <Tab>Readiness</Tab>
            <Tab>Controls</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel>
            <Box xcss={section}>
              <Readiness view={view} settings={settings} onOpen={open} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={section}>
              {row ? (
                <ControlDetail
                  row={row}
                  settings={settings}
                  canEdit={canEdit}
                  busy={busy}
                  run={run}
                  onBack={() => setSelected(null)}
                  onEdit={(control) => setEditing({ control })}
                  onError={setError}
                />
              ) : (
                <ControlsTable
                  view={view}
                  settings={settings}
                  canEdit={canEdit}
                  busy={busy}
                  onOpen={open}
                  onAdd={() => setEditing({ control: null })}
                  onCollect={() => run('collect', {})}
                />
              )}
            </Box>
          </TabPanel>
          <TabPanel>
            <Box xcss={section}>
              <SettingsTab data={data} busy={busy} run={run} onError={setError} />
            </Box>
          </TabPanel>
        </Tabs>
      )}

      <ModalTransition>
        {editing ? (
          <ControlEditor
            editing={editing}
            busy={busy}
            onClose={() => setEditing(null)}
            onSave={async (control, create) => {
              const saved = await run('saveControl', { control, create });
              if (saved) {
                setEditing(null);
                if (create && saved.savedId) open(saved.savedId);
              }
            }}
            onDelete={async (id) => {
              const ok = await run('deleteControl', { id });
              if (ok) {
                setEditing(null);
                setSelected(null);
              }
            }}
          />
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
