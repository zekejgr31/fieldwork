/** Operations shared by the Jira pages, the Rovo agent, the MCP tools and the daily trigger. */
import { getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { evaluate, needsFor, summarize } from './core/attributes.js';
import {
  addEvidence,
  controlFromTemplate,
  makeActor,
  normalizeControlId,
  normalizeIssueKey,
  recordTest,
  referencedKeys,
  removeEvidence,
  touch,
  validateControl,
} from './core/control.js';
import { todayIso, toIsoDate } from './core/dates.js';
import { buildFacts } from './core/facts.js';
import { candidateJql, populationJql, ruleJql } from './core/jql.js';
import { FRAMEWORK_KEYS, starterControlsFor } from './core/library.js';
import { logFailure } from './core/log.js';
import { evidenceTerms, findControl } from './core/match.js';
import { defaultPeriod, normalizePeriod, slicesFor } from './core/periods.js';
import { assessControl, overview } from './core/readiness.js';
import { drawSample, newSeed, sampleSizeFor } from './core/sampling.js';
import { deleteControlDocument, controlDocument, linkedEngineeringWork, pushControlDocuments, registerUrl } from './graph.js';
import {
  JiraError,
  getBaseUrl,
  getIssueForTest,
  getIssueSummary,
  getJsmApprovals,
  getMyself,
  getRemoteLinks,
  isJiraAdmin,
  searchIssues,
  visibleIssues,
} from './jira.js';
import { deleteControl, listControls, loadControl, loadSettings, saveControl, saveSettings, updateControl } from './store.js';

export class FieldworkError extends Error {}

const today = () => todayIso(new Date());
const RULE_ACTOR = makeActor({ source: 'rule', name: 'Evidence rule' });
const POPULATION_LIMIT = 1000;

// ---------- settings, people and permissions ----------

export async function getSettings() {
  const stored = await loadSettings();
  return {
    v: 1,
    period: defaultPeriod(today()),
    frameworks: ['soc2', 'iso27001'],
    editPolicy: 'admins',
    graphConnection: null,
    lastCollect: null,
    cloudId: null,
    seededAt: null,
    ...(stored ?? {}),
  };
}

/** Remembers the site's cloud ID the first time a page loads, for triggers and MCP calls. */
export async function rememberCloudId(settings, cloudId) {
  if (!cloudId || settings.cloudId === cloudId) return settings;
  return saveSettings({ ...settings, cloudId });
}

function cloudIdFallback(settings) {
  if (settings.cloudId) return settings.cloudId;
  try {
    const contexts = getAppContext()?.installation?.contexts ?? [];
    for (const c of contexts) {
      const m = String(c).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
      if (m) return m[0];
    }
  } catch {
    // no context available
  }
  return null;
}

export async function canEdit(settings) {
  if (settings.editPolicy === 'everyone') return true;
  return isJiraAdmin();
}

async function requireEditor(settings) {
  if (!(await canEdit(settings))) {
    throw new FieldworkError('Only Jira administrators can change controls and settings. An admin can let everyone edit in Fieldwork settings.');
  }
}

export async function resolveActor({ source, agent, accountId } = {}) {
  const me = await getMyself();
  return makeActor({ accountId: me?.accountId ?? accountId, name: me?.displayName, agent, source });
}

export function mcpUrl() {
  try {
    const id = String(getAppContext()?.appAri?.appId ?? '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
    return id ? `https://mcp.atlassian.com/forge/${id}` : null;
  } catch {
    return null;
  }
}

// ---------- reading the register ----------

/** Hides the titles of evidence and sampled work items the current user cannot open. */
async function redact(controls) {
  const keys = [...new Set(controls.flatMap(referencedKeys))];
  if (!keys.length) return controls;
  const visible = await visibleIssues(keys);
  return controls.map((c) => ({
    ...c,
    evidence: c.evidence.map((e) => (e.issueKey && !visible.has(e.issueKey) ? { ...e, title: null, restricted: true } : e)),
    lastTest: c.lastTest
      ? {
          ...c.lastTest,
          items: (c.lastTest.items ?? []).map(({ people, ...i }) =>
            visible.has(i.key)
              ? i
              : {
                  ...i,
                  key: 'Restricted',
                  summary: null,
                  restricted: true,
                  outcomes: i.outcomes.map((o) => ({ ...o, reason: 'Hidden because you cannot open this work item.' })),
                },
          ),
        }
      : null,
  }));
}

/** Resolves a control from an ID, a framework reference or words; explains ambiguity. */
export function pickControl(controls, ref) {
  if (!controls.length) throw new FieldworkError('There are no controls yet. Open Fieldwork in Jira and load the starter library first.');
  const { control, candidates } = findControl(controls, ref);
  if (control) return control;
  if (candidates?.length) {
    throw new FieldworkError(`"${ref}" matches several controls: ${candidates.map((c) => `${c.id} ${c.name}`).join('; ')}. Say which one.`);
  }
  throw new FieldworkError(`No control matches "${ref ?? ''}". Use an ID such as ACC-03, a reference such as CC6.2, or words from its name.`);
}

export async function getRegister({ framework = null, withRedaction = true } = {}) {
  const settings = await getSettings();
  const raw = await listControls();
  const controls = withRedaction ? await redact(raw) : raw;
  return { settings, controls, view: overview(controls, settings.period, today(), framework, settings.frameworks) };
}

export async function getControlView(ref) {
  const settings = await getSettings();
  const controls = await listControls();
  const picked = pickControl(controls, ref);
  const [control] = await redact([picked]);
  return { settings, control, period: settings.period, assessment: assessControl(control, settings.period, today()) };
}

// ---------- Teamwork Graph sync (best effort) ----------

export async function syncGraph(controls, settings) {
  const connectionId = settings?.graphConnection?.id;
  if (!connectionId || !controls.length) return { pushed: 0, skipped: true };
  const url = registerUrl(await getBaseUrl());
  const docs = controls.map((c) => controlDocument(c, assessControl(c, settings.period, today()), settings.period, url));
  return pushControlDocuments(connectionId, docs);
}

async function syncOne(control, settings) {
  try {
    await syncGraph([control], settings);
  } catch (error) {
    logFailure('graph sync', error);
  }
}

/** graph:connector lifecycle: an admin created, updated or deleted the Fieldwork connection. */
export async function connectionChanged(event) {
  const action = String(event?.action ?? event?.type ?? '').toUpperCase();
  const connectionId = event?.connectionId ?? event?.connection?.id ?? event?.id ?? null;
  console.log(`Fieldwork connection ${action || 'change'} (${Object.keys(event ?? {}).join(',')})`);
  const settings = await getSettings();
  if (action === 'DELETED') {
    await saveSettings({ ...settings, graphConnection: null });
    return;
  }
  if (!connectionId) return;
  const next = await saveSettings({ ...settings, graphConnection: { id: String(connectionId), at: new Date().toISOString() } });
  await syncGraph(await listControls(), next);
}

// ---------- settings and the starter library ----------

export async function updateSettings(input) {
  const settings = await getSettings();
  await requireEditor(settings);
  const next = { ...settings };
  if (input.period) {
    const p = normalizePeriod(input.period);
    if (!p.ok) throw new FieldworkError(p.error);
    next.period = p.period;
  }
  if (Array.isArray(input.frameworks)) {
    const fw = FRAMEWORK_KEYS.filter((f) => input.frameworks.includes(f));
    if (!fw.length) throw new FieldworkError('Pick at least one framework.');
    next.frameworks = fw;
  }
  if (input.editPolicy && ['admins', 'everyone'].includes(input.editPolicy)) next.editPolicy = input.editPolicy;
  await saveSettings(next);
  await syncGraph(await listControls(), next).catch(() => null);
  return next;
}

/** Loads the starter controls for the chosen frameworks. Existing controls are never overwritten. */
export async function seedLibrary({ frameworks, period, actor }) {
  const settings = await getSettings();
  await requireEditor(settings);
  const fw = FRAMEWORK_KEYS.filter((f) => (frameworks ?? []).includes(f));
  if (!fw.length) throw new FieldworkError('Pick at least one framework.');
  const p = period ? normalizePeriod(period) : { ok: true, period: settings.period };
  if (!p.ok) throw new FieldworkError(p.error);
  const existing = new Set((await listControls()).map((c) => c.id));
  const now = new Date();
  const created = starterControlsFor(fw)
    .filter((t) => !existing.has(t.id))
    .map((t) => touch(controlFromTemplate(t, now), { action: 'created', by: actor, detail: 'From the starter library' }, now));
  for (let i = 0; i < created.length; i += 20) {
    const batch = created.slice(i, i + 20);
    const result = await kvs.batchSet(batch.map((c) => ({ key: `control:${c.id}`, value: c })));
    if (result?.failedKeys?.length) {
      await Promise.all(result.failedKeys.map((f) => saveControl(batch.find((c) => `control:${c.id}` === f.key))));
    }
  }
  const next = await saveSettings({ ...settings, frameworks: fw, period: p.period, seededAt: now.toISOString() });
  await syncGraph(await listControls(), next).catch(() => null);
  return { created: created.length, skipped: existing.size };
}

// ---------- controls ----------

export async function saveControlInput(input, { actor, create = false }) {
  const settings = await getSettings();
  await requireEditor(settings);
  // Normalize first ("cus-1" is stored as "CUS-01") so a new control can never overwrite an existing one.
  const id = normalizeControlId(input?.id);
  const existing = id ? await loadControl(id) : null;
  if (create && existing) throw new FieldworkError(`A control with ID ${existing.id} already exists.`);
  if (!create && !existing) throw new FieldworkError('That control no longer exists.');
  const v = validateControl(input, create ? null : existing);
  if (!v.ok) throw new FieldworkError(v.error);
  const now = new Date();
  const base = create ? { ...v.control, origin: 'custom', createdAt: now.toISOString() } : v.control;
  const control = touch(base, { action: create ? 'created' : 'edited', by: actor }, now);
  await saveControl(control);
  await syncOne(control, settings);
  return control;
}

export async function removeControl(id) {
  const settings = await getSettings();
  await requireEditor(settings);
  const control = await loadControl(String(id ?? '').toUpperCase());
  if (!control) throw new FieldworkError('That control no longer exists.');
  await deleteControl(control.id);
  await deleteControlDocument(settings.graphConnection?.id, control.id);
  return { deleted: control.id };
}

// ---------- evidence ----------

export async function linkEvidence({ control: ref, issueKey, url, title, evidenceDate, note, actor }) {
  const settings = await getSettings();
  const control = pickControl(await listControls(), ref);
  let input;
  const key = normalizeIssueKey(issueKey);
  if (issueKey && !key) throw new FieldworkError(`"${issueKey}" is not a work item key. Use a key like SEC-12.`);
  if (key) {
    const meta = await getIssueSummary(key);
    if (!meta) throw new FieldworkError(`Work item ${key} does not exist or you do not have permission to view it.`);
    if (!meta.resolved && !toIsoDate(evidenceDate)) {
      throw new FieldworkError(
        `${meta.key} is not resolved yet, so it cannot show the control operated. Resolve it first, or give the evidence date when the control operated.`,
      );
    }
    input = {
      issueKey: meta.key,
      issueId: meta.id,
      title: meta.summary,
      evidenceDate: toIsoDate(evidenceDate) ?? toIsoDate(meta.resolved) ?? today(),
      note,
    };
  } else if (url) {
    input = { url: String(url).trim(), title: title || String(url).replace(/^https:\/\//i, '').slice(0, 80), evidenceDate, note };
  } else {
    throw new FieldworkError('Give a work item key (for example SEC-12) or an https:// link to use as evidence.');
  }
  const result = await updateControl(control.id, (current) => {
    const r = addEvidence(current, input, actor);
    if (r.error) throw new FieldworkError(r.error);
    return { ...r, changed: r.added };
  });
  if (result.changed) await syncOne(result.control, settings);
  return { control: result.control, added: Boolean(result.added), item: result.item ?? result.duplicate ?? null, period: settings.period };
}

export async function unlinkEvidence({ controlId, evidenceId, actor }) {
  const settings = await getSettings();
  const editor = await canEdit(settings);
  const result = await updateControl(String(controlId ?? '').toUpperCase(), (current) => {
    const item = current.evidence.find((e) => e.id === evidenceId);
    if (!item) return { control: current, changed: false };
    if (!editor && item.by?.accountId !== actor.accountId) {
      throw new FieldworkError('Only Jira administrators, or the person who linked it, can remove evidence.');
    }
    const r = removeEvidence(current, evidenceId, actor);
    return { ...r, changed: r.removed };
  });
  if (!result) throw new FieldworkError('That control no longer exists.');
  if (result.changed) await syncOne(result.control, settings);
  return result.control;
}

/** Runs every evidence rule: work items matching a rule and resolved in the period become evidence. */
export async function collectEvidence({ asApp = false, only = null } = {}) {
  const settings = await getSettings();
  const controls = (await listControls()).filter((c) => c.rule && !c.notApplicable && (!only || c.id === only));
  let added = 0;
  const errors = [];
  const changed = [];
  for (const c of controls) {
    let found;
    try {
      found = await searchIssues(ruleJql(c.rule, settings.period), { asApp, max: 200 });
    } catch (error) {
      errors.push(`${c.id}: ${error.message}`);
      continue;
    }
    const linked = new Set(c.evidence.map((e) => e.issueKey).filter(Boolean));
    const fresh = found.issues.filter((i) => !linked.has(i.key));
    if (!fresh.length) continue;
    const result = await updateControl(c.id, (current) => {
      let next = current;
      let count = 0;
      for (const issue of fresh) {
        const r = addEvidence(
          next,
          { issueKey: issue.key, issueId: issue.id, title: issue.summary, evidenceDate: toIsoDate(issue.resolved) ?? today() },
          RULE_ACTOR,
        );
        if (r.added) {
          next = r.control;
          count += 1;
        }
      }
      return { control: next, changed: count > 0, count };
    });
    if (result?.changed) {
      added += result.count;
      changed.push(result.control);
    }
  }
  const lastCollect = { at: new Date().toISOString(), added, rules: controls.length, errors: errors.slice(0, 10) };
  const next = await saveSettings({ ...(await getSettings()), lastCollect });
  if (changed.length) await syncGraph(changed, next).catch(() => null);
  return lastCollect;
}

/** Likely evidence for a control: work items resolved in the period that mention it and are not linked yet. */
export async function findEvidenceCandidates({ control: ref }) {
  const settings = await getSettings();
  const control = pickControl(await listControls(), ref);
  const jql = candidateJql(evidenceTerms(control), settings.period);
  if (!jql) return { control, jql: '', candidates: [] };
  const { issues } = await searchIssues(jql, { max: 25 });
  const linked = new Set(control.evidence.map((e) => e.issueKey).filter(Boolean));
  const candidates = issues
    .filter((i) => !linked.has(i.key))
    .slice(0, 10)
    .map((i) => ({ key: i.key, summary: i.summary, resolved: toIsoDate(i.resolved) }));
  return { control, jql, candidates, period: settings.period };
}

// ---------- sample tests ----------

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

function remainingMs() {
  try {
    return getAppContext().invocationRemainingTimeInMillis();
  } catch {
    return Infinity;
  }
}

const trimItem = (item) => ({
  key: item.key,
  summary: String(item.summary ?? '').slice(0, 140),
  exception: item.exception,
  outcomes: item.outcomes.map((o) => ({ attribute: o.attribute, outcome: o.outcome, reason: String(o.reason ?? '').slice(0, 220) })),
  people: (item.people ?? []).map((p) => ({ accountId: p.accountId, name: String(p.name ?? '').slice(0, 80) })),
});

/**
 * Tests a control the way an auditor would: find the population with JQL, draw a
 * reproducible sample, check every attribute on every sampled work item.
 */
export async function runControlTest({ control: ref, sampleSize, seed, actor, cloudId }) {
  const settings = await getSettings();
  const control = pickControl(await listControls(), ref);
  if (control.notApplicable) throw new FieldworkError(`${control.id} is marked not applicable.`);
  if (!control.test) throw new FieldworkError(`${control.id} has no sample test. Add a population JQL and the attributes to test in the control first.`);
  const { jql: baseJql, attributes, approvalStatuses, slaDays } = control.test;
  const jql = populationJql(baseJql, settings.period);
  let population;
  try {
    population = await searchIssues(jql, { max: POPULATION_LIMIT });
  } catch (error) {
    throw new FieldworkError(error instanceof JiraError ? error.message : 'Jira search failed. Please retry.');
  }
  const keys = population.issues.map((i) => i.key);
  const size = sampleSizeFor(keys.length, sampleSize ?? control.test.sampleSize);
  const usedSeed = String(seed ?? '').trim().slice(0, 40) || newSeed();
  const sample = drawSample(keys, size, usedSeed);
  const needs = needsFor(attributes);
  const site = cloudId ?? cloudIdFallback(settings);
  const now = new Date().toISOString();
  const items = await mapLimit(sample, 6, async (key) => {
    if (remainingMs() < 6000) {
      return { key, summary: '', exception: false, outcomes: attributes.map((a) => ({ attribute: a, outcome: 'unknown', reason: 'Not checked: time limit reached. Run the test again with the same seed.' })) };
    }
    const issue = await getIssueForTest(key, { changelog: needs.changelog });
    if (!issue) {
      return { key, summary: '', exception: false, outcomes: attributes.map((a) => ({ attribute: a, outcome: 'unknown', reason: 'Could not open this work item.' })) };
    }
    const [jsm, remoteLinks, graphWork] = await Promise.all([
      needs.jsm ? getJsmApprovals(key) : Promise.resolve(null),
      needs.remoteLinks ? getRemoteLinks(key) : Promise.resolve(null),
      needs.graph ? linkedEngineeringWork(site, issue.id) : Promise.resolve(undefined),
    ]);
    const facts = buildFacts(issue, { jsm, remoteLinks, graph: graphWork });
    return evaluate(facts, attributes, { approvalStatuses, slaDays, now });
  });
  const summary = summarize(items, attributes);
  const run = {
    period: { start: settings.period.start, end: settings.period.end, label: settings.period.label },
    jql,
    populationSize: keys.length,
    truncated: population.truncated,
    seed: usedSeed,
    sampleSize: size,
    attributes,
    approvalStatuses,
    slaDays,
    items: items.map(trimItem),
    summary,
  };
  const result = await updateControl(control.id, (current) => ({ control: recordTest(current, run, actor), changed: true }));
  await syncOne(result.control, settings);
  const [visible] = await redact([result.control]);
  return { control: visible, test: visible.lastTest, period: settings.period };
}

// ---------- the work item view ----------

export async function workItemEvidence({ issueKey }) {
  const key = normalizeIssueKey(issueKey);
  if (!key) throw new FieldworkError('Open this from a work item, or give a key like SEC-12.');
  const meta = await getIssueSummary(key);
  if (!meta) throw new FieldworkError(`Work item ${key} does not exist or you do not have permission to view it.`);
  const settings = await getSettings();
  const controls = await listControls();
  const linkedTo = [];
  const sampledIn = [];
  for (const c of controls) {
    c.evidence
      .filter((e) => e.issueKey === key)
      .forEach((e) => {
        const slice = slicesFor(c.frequency, settings.period).find((s) => e.evidenceDate >= s.start && e.evidenceDate <= s.end);
        linkedTo.push({ controlId: c.id, controlName: c.name, evidenceId: e.id, evidenceDate: e.evidenceDate, slice: slice?.label ?? null, by: e.by });
      });
    const sampled = (c.lastTest?.items ?? []).find((i) => i.key === key);
    if (sampled) sampledIn.push({ controlId: c.id, controlName: c.name, exception: sampled.exception, outcomes: sampled.outcomes, at: c.lastTest.at, seed: c.lastTest.seed });
  }
  return {
    issue: meta,
    period: settings.period,
    linkedTo,
    sampledIn,
    controls: controls.filter((c) => !c.notApplicable).map((c) => ({ id: c.id, name: c.name, frequency: c.frequency })),
  };
}
