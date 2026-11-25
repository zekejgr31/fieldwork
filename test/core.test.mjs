import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, formatRange, isIsoDate, toIsoDate } from '../src/core/dates.js';
import { defaultPeriod, normalizePeriod, sliceCoverage, slicesFor } from '../src/core/periods.js';
import { compareKeys, drawSample, hashSeed, recommendedSampleSize, sampleSizeFor } from '../src/core/sampling.js';
import { approvalsFrom, buildFacts, parseJiraDate, transitionsFrom } from '../src/core/facts.js';
import { evaluate, needsFor, normalizeAttributes, summarize } from '../src/core/attributes.js';
import { candidateJql, populationJql, stripOrderBy, textTerm } from '../src/core/jql.js';
import {
  actorLabel,
  addEvidence,
  controlFromTemplate,
  makeActor,
  normalizeControlId,
  recordTest,
  referencedKeys,
  removeEvidence,
  validateControl,
} from '../src/core/control.js';
import { assessControl, overview } from '../src/core/readiness.js';
import { evidenceTerms, findControl, normalizeFramework } from '../src/core/match.js';
import { FRAMEWORK_KEYS, STARTER_CONTROLS, starterControlsFor } from '../src/core/library.js';
import { evidenceIndexCsv, renderControl, renderOverview, renderPacket, toCsv } from '../src/core/render.js';
import { ATTRIBUTE_KEYS } from '../src/core/attributes.js';
import { FREQUENCY_KEYS } from '../src/core/periods.js';
import { controlDocument } from '../src/core/graphdoc.js';

const FY26 = { start: '2026-01-01', end: '2026-12-31', label: 'FY2026 audit period' };
const JACOB = makeActor({ accountId: 'u-jacob', name: 'Jacob', source: 'home' });
const NOW = new Date('2026-11-25T12:00:00Z');

function quarterly(evidenceDates) {
  let c = controlFromTemplate(STARTER_CONTROLS.find((s) => s.id === 'ACC-03'), NOW);
  evidenceDates.forEach((d, i) => {
    c = addEvidence(c, { issueKey: `SEC-${i + 1}`, title: `Access review ${d}`, evidenceDate: d }, JACOB, NOW).control;
  });
  return c;
}

// ---------- dates and periods ----------

test('dates are strict ISO and ranges read naturally', () => {
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(toIsoDate('2026-03-02T23:30:00.000Z'), '2026-03-02');
  assert.equal(toIsoDate('2026-03-02T10:15:30.000+0000'), '2026-03-02');
  assert.equal(toIsoDate('2026-03-31T22:15:30.000-0500'), '2026-04-01');
  assert.equal(toIsoDate('not a date'), null);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(formatRange('2026-01-01', '2026-03-31'), 'Jan 1 – Mar 31, 2026');
  assert.equal(formatRange('2025-10-01', '2026-09-30'), 'Oct 1, 2025 – Sep 30, 2026');
});

test('validates audit periods', () => {
  assert.equal(normalizePeriod({ start: '2026-01-01', end: '2026-12-31' }).ok, true);
  assert.equal(normalizePeriod({ start: '2026-12-31', end: '2026-01-01' }).ok, false);
  assert.equal(normalizePeriod({ start: '2026-01-01', end: '2026-01-10' }).ok, false);
  assert.equal(normalizePeriod({ start: '2026-01-01', end: '2029-01-01' }).ok, false);
  assert.deepEqual(defaultPeriod('2026-11-25'), { start: '2026-01-01', end: '2026-12-31', label: 'FY2026 audit period' });
});

test('slices periods by calendar quarter, half and month, clipped to the window', () => {
  assert.deepEqual(
    slicesFor('quarterly', FY26).map((s) => s.label),
    ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'],
  );
  const fiscal = { start: '2025-10-01', end: '2026-09-30', label: 'FY26' };
  assert.deepEqual(
    slicesFor('quarterly', fiscal).map((s) => s.label),
    ['Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'],
  );
  const odd = { start: '2026-02-15', end: '2026-08-14', label: 'Odd' };
  const q = slicesFor('quarterly', odd);
  assert.deepEqual([q[0].start, q[0].end, q.at(-1).start, q.at(-1).end], ['2026-02-15', '2026-03-31', '2026-07-01', '2026-08-14']);
  assert.deepEqual(slicesFor('semiannual', fiscal).map((s) => s.label), ['H2 2025', 'H1 2026', 'H2 2026']);
  assert.equal(slicesFor('monthly', FY26).length, 12);
  assert.equal(slicesFor('monthly', FY26)[1].end, '2026-02-28');
  assert.equal(slicesFor('annual', FY26).length, 1);
  assert.equal(slicesFor('event', FY26).length, 0);
});

test('slice coverage marks covered, gap, due and upcoming', () => {
  const c = quarterly(['2026-02-10', '2026-05-20']);
  const states = sliceCoverage(c, FY26, '2026-11-25').map((s) => s.state);
  assert.deepEqual(states, ['covered', 'covered', 'gap', 'due']);
  const early = sliceCoverage(c, FY26, '2026-04-02').map((s) => s.state);
  assert.deepEqual(early, ['covered', 'covered', 'upcoming', 'upcoming']);
});

// ---------- sampling ----------

test('recommends sample sizes by population size', () => {
  assert.equal(recommendedSampleSize(0), 0);
  assert.equal(recommendedSampleSize(7), 7);
  assert.equal(recommendedSampleSize(40), 10);
  assert.equal(recommendedSampleSize(180), 25);
  assert.equal(recommendedSampleSize(5000), 40);
  assert.equal(sampleSizeFor(180, 15), 15);
  assert.equal(sampleSizeFor(8, 15), 8);
  assert.equal(sampleSizeFor(5000, 500), 60);
});

test('samples are reproducible, distinct and independent of input order', () => {
  const population = Array.from({ length: 120 }, (_, i) => `CHG-${i + 1}`);
  const a = drawSample(population, 25, 'FW-ABC123');
  const b = drawSample([...population].reverse(), 25, 'FW-ABC123');
  const c = drawSample(population, 25, 'FW-ZZZ999');
  assert.equal(a.length, 25);
  assert.equal(new Set(a).size, 25);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(a.every((k) => population.includes(k)));
  assert.deepEqual([...a].sort(compareKeys), a);
  assert.equal(drawSample(['A-1', 'A-2'], 10, 's').length, 2);
  assert.equal(hashSeed('x'), hashSeed('x'));
});

// ---------- facts and attribute tests ----------

const T = (iso) => `${iso}T10:00:00.000+0000`;

function changeIssue({ key = 'CHG-7', created = '2026-03-01', resolved = '2026-03-05', assignee = 'dana', reporter = 'omar', attachments = 0 } = {}) {
  const user = (id) => (id ? { accountId: id, displayName: { dana: 'Dana Ruiz', omar: 'Omar Haddad', priya: 'Priya Shah' }[id] } : null);
  return {
    id: '10007',
    key,
    fields: {
      summary: 'Rotate payment API keys',
      status: { name: 'Done', statusCategory: { key: 'done' } },
      created: T(created),
      resolutiondate: resolved ? T(resolved) : null,
      reporter: user(reporter),
      assignee: user(assignee),
      attachment: Array.from({ length: attachments }, () => ({})),
    },
  };
}

const history = (date, from, to, by) => ({
  created: T(date),
  author: { accountId: by, displayName: { dana: 'Dana Ruiz', omar: 'Omar Haddad', priya: 'Priya Shah' }[by] },
  items: [{ field: 'status', fromString: from, toString: to }],
});

test('parses Jira dates, transitions and JSM approvals', () => {
  assert.equal(parseJiraDate('2026-03-02T10:15:30.000+0000'), '2026-03-02T10:15:30.000Z');
  assert.equal(parseJiraDate({ iso8601: '2026-03-02T10:15:30+0100' }), '2026-03-02T09:15:30.000Z');
  const t = transitionsFrom([history('2026-03-03', 'Approved', 'Done', 'dana'), history('2026-03-02', 'To Do', 'Approved', 'priya')]);
  assert.deepEqual(t.map((x) => x.to), ['Approved', 'Done']);
  const jsm = approvalsFrom({
    values: [
      {
        name: 'Change approval',
        finalDecision: 'approved',
        completedDate: { iso8601: '2026-03-02T09:00:00+0000' },
        approvers: [{ approver: { accountId: 'priya', displayName: 'Priya Shah' }, approverDecision: 'approved' }],
      },
    ],
  });
  assert.equal(jsm[0].decision, 'approved');
  assert.equal(jsm[0].approvers[0].name, 'Priya Shah');
});

test('approval and segregation of duties: independent approval before release passes', () => {
  const facts = buildFacts(changeIssue(), {
    histories: [history('2026-03-02', 'To Do', 'Approved', 'priya'), history('2026-03-05', 'Approved', 'Done', 'dana')],
    graph: { pullRequests: [{ label: '#42 Rotate keys (merged)', url: 'https://bitbucket.org/x/pr/42' }], deployments: [] },
  });
  const r = evaluate(facts, ['approvedBeforeDone', 'segregationOfDuties', 'linkedPullRequest', 'linkedDeployment']);
  const by = Object.fromEntries(r.outcomes.map((o) => [o.attribute, o]));
  assert.equal(by.approvedBeforeDone.outcome, 'pass');
  assert.match(by.approvedBeforeDone.reason, /Priya Shah moved it to Approved on Mar 2, 2026/);
  assert.equal(by.segregationOfDuties.outcome, 'pass');
  assert.equal(by.linkedPullRequest.outcome, 'pass');
  assert.equal(by.linkedDeployment.outcome, 'fail');
  assert.equal(r.exception, true);
});

test('flags approvals after release, self-approval and missing approvals', () => {
  const late = buildFacts(changeIssue(), { histories: [history('2026-03-07', 'Done', 'Approved', 'priya')] });
  const lr = evaluate(late, ['approvedBeforeDone', 'segregationOfDuties']);
  assert.equal(lr.outcomes[0].outcome, 'fail');
  assert.match(lr.outcomes[0].reason, /only after it was resolved/);
  assert.equal(lr.outcomes[1].outcome, 'skipped');

  const self = buildFacts(changeIssue(), { histories: [history('2026-03-02', 'To Do', 'Approved', 'dana')] });
  const sr = evaluate(self, ['segregationOfDuties']);
  assert.equal(sr.outcomes[0].outcome, 'fail');
  assert.match(sr.outcomes[0].reason, /Dana Ruiz, who also implemented it/);

  const requester = buildFacts(changeIssue(), { histories: [history('2026-03-02', 'To Do', 'Approved', 'omar')] });
  assert.match(evaluate(requester, ['segregationOfDuties']).outcomes[0].reason, /self-approval/);

  const none = buildFacts(changeIssue(), { histories: [] });
  assert.match(evaluate(none, ['approvedBeforeDone']).outcomes[0].reason, /No approval found/);

  const jsm = buildFacts(changeIssue(), {
    histories: [],
    jsm: {
      values: [
        {
          name: 'CAB',
          finalDecision: 'approved',
          completedDate: { iso8601: '2026-03-04T09:00:00+0000' },
          approvers: [{ approver: { accountId: 'priya', displayName: 'Priya Shah' }, approverDecision: 'approved' }],
        },
      ],
    },
  });
  const jr = evaluate(jsm, ['approvedBeforeDone', 'segregationOfDuties']);
  assert.equal(jr.exception, false);
  assert.match(jr.outcomes[0].reason, /approved it on Mar 4, 2026 \(CAB\)/);
});

test('Teamwork Graph unavailable is unknown, never a silent pass', () => {
  const facts = buildFacts(changeIssue(), { graph: null });
  const r = evaluate(facts, ['linkedPullRequest']);
  assert.equal(r.outcomes[0].outcome, 'unknown');
  assert.equal(r.exception, false);
  const s = summarize([r], ['linkedPullRequest']);
  assert.match(s.conclusion, /No exceptions noted\. 1 check could not be performed\./);
});

test('SLA and documentation attributes', () => {
  const fast = buildFacts(changeIssue({ created: '2026-04-01', resolved: '2026-04-02' }));
  const slow = buildFacts(changeIssue({ created: '2026-04-01', resolved: '2026-04-06' }));
  const open = buildFacts(changeIssue({ created: '2026-11-20', resolved: null }));
  open.statusCategory = 'indeterminate';
  assert.equal(evaluate(fast, ['withinSla'], { slaDays: 2 }).outcomes[0].outcome, 'pass');
  assert.match(evaluate(slow, ['withinSla'], { slaDays: 2 }).outcomes[0].reason, /Resolved in 5 days, over the 2 days SLA/);
  assert.equal(evaluate(open, ['withinSla'], { slaDays: 2, now: NOW.toISOString() }).outcomes[0].outcome, 'fail');
  assert.equal(evaluate(fast, ['withinSla'], {}).outcomes[0].outcome, 'unknown');
  const doc = buildFacts(changeIssue({ attachments: 2 }), { remoteLinks: [{}] });
  assert.match(evaluate(doc, ['documented']).outcomes[0].reason, /2 attachments, 1 linked document/);
  assert.equal(evaluate(buildFacts(changeIssue(), { remoteLinks: [] }), ['documented']).outcomes[0].outcome, 'fail');
});

test('summaries use the auditor’s wording', () => {
  const ok = { key: 'A-1', outcomes: [{ attribute: 'withinSla', outcome: 'pass' }], exception: false };
  const bad = { key: 'A-2', outcomes: [{ attribute: 'withinSla', outcome: 'fail' }], exception: true };
  assert.equal(summarize([ok, ok], ['withinSla']).conclusion, 'No exceptions noted.');
  const s = summarize([ok, bad], ['withinSla']);
  assert.equal(s.conclusion, '1 exception noted in 2 sampled items.');
  assert.equal(s.passRate, 0.5);
  assert.equal(summarize([], ['withinSla']).conclusion, 'Nothing to test: the population is empty for this period.');
  assert.deepEqual(normalizeAttributes('withinSla, bogus documented'), ['withinSla', 'documented']);
  assert.deepEqual(needsFor(['linkedDeployment']), { changelog: false, jsm: false, graph: true, remoteLinks: false });
});

// ---------- JQL ----------

test('scopes populations to the audit period', () => {
  assert.equal(
    populationJql('labels = "fw-change" AND statusCategory = Done ORDER BY created DESC', FY26),
    '(labels = "fw-change" AND statusCategory = Done) AND resolved >= "2026-01-01" AND resolved < "2027-01-01" ORDER BY key ASC',
  );
  assert.equal(
    populationJql('project = CHG AND created >= {start} AND created < {end}', FY26),
    'project = CHG AND created >= "2026-01-01" AND created < "2027-01-01" ORDER BY key ASC',
  );
  assert.equal(populationJql('   ', FY26), '');
  assert.equal(stripOrderBy('a = b order by key'), 'a = b');
  assert.equal(textTerm('access "review" (Q3)'), '"access review Q3"');
  assert.match(candidateJql(['access review'], FY26), /^\(text ~ "access review"\) AND resolved >= "2026-01-01"/);
});

// ---------- controls ----------

test('validates controls and normalizes IDs', () => {
  assert.equal(normalizeControlId('acc 3'), 'ACC-03');
  assert.equal(normalizeControlId('CHG-01'), 'CHG-01');
  assert.equal(normalizeControlId('nope'), null);
  assert.equal(validateControl({ id: 'x', name: 'Thing' }).ok, false);
  assert.equal(validateControl({ id: 'ACC-9', name: 'No' }).ok, false);
  const v = validateControl({ id: 'CUS-1', name: 'Clean desk checks', frequency: 'monthly', mappings: { soc2: 'CC6.4, CC6.5', bogus: ['x'] } });
  assert.equal(v.ok, true);
  assert.deepEqual(v.control.mappings, { soc2: ['CC6.4', 'CC6.5'] });
  assert.equal(validateControl({ id: 'CUS-2', name: 'Bad', frequency: 'hourly' }).ok, false);
});

test('evidence is idempotent per work item, removable and attributed', () => {
  let c = quarterly([]);
  const first = addEvidence(c, { issueKey: 'sec-12', title: 'Q1 access review', evidenceDate: '2026-03-28' }, JACOB, NOW);
  assert.equal(first.added, true);
  c = first.control;
  assert.equal(addEvidence(c, { issueKey: 'SEC-12' }, JACOB, NOW).added, false);
  assert.equal(addEvidence(c, { url: 'ftp://x' }, JACOB, NOW).added, false);
  const link = addEvidence(c, { url: 'https://acme.atlassian.net/wiki/x', title: 'Access policy', evidenceDate: '2026-02-01' }, JACOB, NOW);
  assert.equal(link.item.kind, 'link');
  c = link.control;
  assert.equal(c.evidence[0].evidenceDate, '2026-03-28');
  assert.equal(c.activity[0].action, 'linked');
  c = removeEvidence(c, first.item.id, JACOB, NOW).control;
  assert.equal(c.evidence.length, 1);
  assert.equal(c.activity[0].action, 'unlinked');
  assert.equal(actorLabel(makeActor({ name: 'Jacob', source: 'rovo' })), 'Jacob via Rovo');
  assert.equal(actorLabel(makeActor({ name: 'Jacob', agent: 'Claude Code', source: 'mcp' })), 'Claude Code via MCP for Jacob');
  assert.equal(actorLabel(makeActor({ source: 'rule' })), 'Evidence rule');
});

test('every starter control is valid, unique and testable or collectable', () => {
  const ids = new Set();
  for (const t of STARTER_CONTROLS) {
    const v = validateControl(t);
    assert.equal(v.ok, true, t.id);
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`);
    ids.add(t.id);
    assert.ok(FREQUENCY_KEYS.includes(t.frequency), t.id);
    assert.ok(Object.keys(t.mappings).every((f) => FRAMEWORK_KEYS.includes(f)), t.id);
    assert.ok(t.rule || t.test, `${t.id} needs a rule or a test`);
    if (t.test) {
      assert.ok(t.test.attributes.every((a) => ATTRIBUTE_KEYS.includes(a)), t.id);
      assert.equal(t.frequency, 'event', `${t.id}: sample tests are for event-driven controls`);
    }
  }
  assert.ok(STARTER_CONTROLS.length >= 20);
  assert.equal(starterControlsFor(['hipaa']).length, STARTER_CONTROLS.filter((c) => c.mappings.hipaa).length);
});

// ---------- readiness ----------

test('a quarterly control with a missed quarter shows the gap and partial coverage', () => {
  const c = quarterly(['2026-02-10', '2026-05-20']);
  const a = assessControl(c, FY26, '2026-11-25');
  assert.equal(a.status, 'gaps');
  assert.equal(Math.round(a.score * 100), 67);
  assert.match(a.issues[0].text, /No evidence for Q3 2026 \(Jul 1 – Sep 30, 2026\)/);
});

test('no evidence in the period collapses into one issue', () => {
  const c = quarterly(['2025-11-15']);
  const a = assessControl(c, FY26, '2026-11-25');
  assert.equal(a.status, 'missing');
  assert.equal(a.issues.filter((i) => i.kind !== 'dueSoon').length, 1);
  assert.match(a.issues[0].text, /latest is from Nov 15, 2025, before it started\. Missing: Q1 2026, Q2 2026 and Q3 2026\./);
});

test('annual controls warn when the period is about to end', () => {
  const pentest = controlFromTemplate(STARTER_CONTROLS.find((s) => s.id === 'VUL-03'), NOW);
  const a = assessControl(pentest, FY26, '2026-11-25');
  assert.equal(a.status, 'dueSoon');
  assert.match(a.issues[0].text, /due by Dec 31, 2026 \(36 days left\)/);
  assert.equal(assessControl(pentest, FY26, '2026-06-01').status, 'notDue');
});

test('event controls depend on their sample test for this period', () => {
  let chg = controlFromTemplate(STARTER_CONTROLS.find((s) => s.id === 'CHG-01'), NOW);
  assert.equal(assessControl(chg, FY26, '2026-11-25').status, 'untested');
  const run = (exceptions) => ({
    period: { start: FY26.start, end: FY26.end },
    seed: 'FW-1',
    populationSize: 40,
    attributes: chg.test.attributes,
    items: [{ key: 'CHG-3', summary: 'x', outcomes: [], exception: exceptions > 0 }],
    summary: { tested: 10, exceptions, passRate: (10 - exceptions) / 10, conclusion: exceptions ? `${exceptions} exceptions noted in 10 sampled items.` : 'No exceptions noted.' },
  });
  chg = recordTest(chg, run(0), JACOB, NOW);
  assert.equal(assessControl(chg, FY26, '2026-11-25').status, 'ready');
  const bad = recordTest(chg, run(2), JACOB, NOW);
  const a = assessControl(bad, FY26, '2026-11-25');
  assert.equal(a.status, 'exceptions');
  assert.equal(a.score, 0.8);
  assert.equal(assessControl(bad, { start: '2027-01-01', end: '2027-12-31', label: 'FY27' }, '2027-02-01').status, 'untested');
  assert.deepEqual(referencedKeys(bad), ['CHG-3']);
});

test('overview scores frameworks, ranks gaps and skips not-applicable controls', () => {
  const good = quarterly(['2026-02-10', '2026-05-20', '2026-08-01']);
  const bad = { ...quarterly([]), id: 'ACC-09', name: 'Other review' };
  const na = { ...controlFromTemplate(STARTER_CONTROLS.find((s) => s.id === 'VEN-01'), NOW), notApplicable: true };
  const view = overview([good, bad, na], FY26, '2026-11-25');
  assert.equal(view.applicable, 2);
  assert.equal(view.counts.na, 1);
  assert.equal(view.score, 50);
  assert.equal(view.gaps[0].controlId, 'ACC-09');
  assert.equal(view.rows[0].status, 'missing');
  assert.deepEqual(view.frameworks.map((f) => f.key), ['soc2', 'iso27001', 'hipaa']);
  const chosen = overview([good, bad, na], FY26, '2026-11-25', null, ['soc2', 'iso27001']);
  assert.deepEqual(chosen.frameworks.map((f) => f.key), ['soc2', 'iso27001']);
  const iso = overview([good, bad, na], FY26, '2026-11-25', 'iso27001');
  assert.equal(iso.total, 3);
  assert.match(renderOverview(view), /\*\*Audit readiness: 50\/100\*\*/);
});

// ---------- matching ----------

test('finds controls by ID, framework reference or words', () => {
  const controls = STARTER_CONTROLS.map((t) => controlFromTemplate(t, NOW));
  assert.equal(findControl(controls, 'acc 3').control.id, 'ACC-03');
  assert.equal(findControl(controls, 'CC8.1').control.id, 'CHG-01');
  assert.equal(findControl(controls, 'ISO A.8.13').control.id, 'BCK-01');
  assert.ok(findControl(controls, 'CC6.2').candidates.length >= 2);
  assert.equal(findControl(controls, 'penetration test').control.id, 'VUL-03');
  assert.equal(findControl(controls, 'backup restore').control.id, 'BCK-01');
  assert.equal(findControl(controls, 'offboarding').control.id, 'ACC-02');
  assert.equal(findControl(controls, 'MFA').control.id, 'ACC-05');
  assert.equal(findControl(controls, 'change management').control.id, 'CHG-01');
  assert.equal(findControl(controls, 'vendor reviews').control.id, 'VEN-01');
  assert.deepEqual(
    findControl(controls, 'access review').candidates.slice(0, 2).map((c) => c.id),
    ['ACC-03', 'ACC-04'],
  );
  assert.deepEqual(findControl(controls, 'zzzz'), {});
  assert.equal(normalizeFramework('SOC 2'), 'soc2');
  assert.equal(normalizeFramework('ISO 27001'), 'iso27001');
  assert.equal(normalizeFramework('all'), null);
  assert.deepEqual(evidenceTerms(controls.find((c) => c.id === 'ACC-03')), ['access review', 'user access review']);
  assert.deepEqual(evidenceTerms(controls.find((c) => c.id === 'ACC-02')), ['offboarding', 'termination', 'access removed people leave']);
});

// ---------- rendering ----------

test('renders control briefs, packets and a safe CSV evidence index', () => {
  let c = quarterly(['2026-02-10']);
  c = addEvidence(c, { issueKey: 'SEC-99', title: 'Q2 access review', evidenceDate: '2026-05-02' }, JACOB, NOW).control;
  c = addEvidence(c, { url: 'https://evil.example/x', title: '=HYPERLINK("http://evil")', evidenceDate: '2026-06-02' }, JACOB, NOW).control;
  c.evidence = c.evidence.map((e) => (e.issueKey === 'SEC-1' ? { ...e, restricted: true } : e));
  const a = assessControl(c, FY26, '2026-11-25');
  const view = { control: c, assessment: a, period: FY26 };
  const md = renderControl(view, { baseUrl: 'https://acme.atlassian.net' });
  assert.match(md, /Coverage: Q1 2026 ✓  Q2 2026 ✓  Q3 2026 ✗  Q4 2026 …/);
  assert.match(md, /A work item you cannot open/);
  assert.match(md, /\[SEC-99\]\(https:\/\/acme\.atlassian\.net\/browse\/SEC-99\)/);
  assert.match(renderPacket(view), /Open items before sending this to the auditor/);
  const csv = evidenceIndexCsv([{ control: c, ...a }], FY26, 'https://acme.atlassian.net');
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil""\)"/);
  assert.match(csv, /,Restricted,/);
  assert.equal(toCsv([['a,b', 'c']]), '"a,b",c');
});

test('Teamwork Graph documents describe the control but never leak evidence titles', () => {
  let c = quarterly(['2026-02-10']);
  c = addEvidence(c, { issueKey: 'SEC-77', title: 'Secret project Falcon access review', evidenceDate: '2026-05-02' }, JACOB, NOW).control;
  const a = assessControl(c, FY26, '2026-11-25');
  const doc = controlDocument(c, a, FY26, 'https://acme.atlassian.net/jira/apps/x/y', NOW);
  const text = doc['atlassian:document'].content.text;
  assert.equal(doc.id, 'fieldwork-control-ACC-03');
  assert.equal(doc.schemaVersion, '1.0');
  assert.match(text, /Status for FY2026 audit period \(Jan 1 – Dec 31, 2026\): Gaps\./);
  assert.match(text, /Coverage: Q1 2026 covered, Q2 2026 covered, Q3 2026 gap, Q4 2026 due\./);
  assert.match(text, /Evidence in this period: 2 items\./);
  assert.doesNotMatch(JSON.stringify(doc), /Falcon|SEC-77/);
  assert.deepEqual(doc['atlassian:document'].labels, ['fieldwork', 'audit-control', 'soc2', 'iso27001', 'hipaa']);
});
