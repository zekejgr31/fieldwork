/**
 * The control record: what the control is, how often it must operate, the evidence
 * linked to it, how it is tested, and an append-only activity trail.
 * Pure functions only; persistence lives in src/store.js.
 */
import { isIsoDate, toIsoDate } from './dates.js';
import { FREQUENCY_KEYS } from './periods.js';
import { FRAMEWORK_KEYS } from './library.js';
import { normalizeAttributes, parseStatuses } from './attributes.js';
import { cleanJql } from './jql.js';

export const CONTROL_ID_RE = /^[A-Z][A-Z0-9]{1,7}-\d{1,4}$/;
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;
const EVIDENCE_LIMIT = 200; // keeps one control well under the 240 KiB Forge KVS value limit
const ACTIVITY_LIMIT = 60;

export const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function normalizeIssueKey(value) {
  const key = String(value ?? '').trim().toUpperCase();
  return ISSUE_KEY_RE.test(key) ? key : null;
}

/** "acc 3", "ACC-3", "acc-03" all become "ACC-03" when such a control exists. */
export function normalizeControlId(value) {
  const m = String(value ?? '').trim().toUpperCase().match(/^([A-Z][A-Z0-9]{1,7})[\s_-]*(\d{1,4})$/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, '0')}`;
}

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function cleanMappings(mappings) {
  const out = {};
  for (const f of FRAMEWORK_KEYS) {
    const refs = Array.isArray(mappings?.[f]) ? mappings[f] : String(mappings?.[f] ?? '').split(/[,;]/);
    const list = refs.map((r) => clip(r, 30)).filter(Boolean).slice(0, 12);
    if (list.length) out[f] = list;
  }
  return out;
}

function cleanKeywords(keywords) {
  const list = Array.isArray(keywords) ? keywords : String(keywords ?? '').split(/[,;]/);
  return [...new Set(list.map((k) => clip(k, 40).toLowerCase()).filter(Boolean))].slice(0, 8);
}

export function cleanTest(test) {
  if (!test) return null;
  const jql = cleanJql(test.jql);
  if (!jql) return null;
  const attributes = normalizeAttributes(test.attributes);
  if (!attributes.length) return null;
  const sla = Number(test.slaDays);
  const size = Number(test.sampleSize);
  return {
    jql,
    attributes,
    approvalStatuses: parseStatuses(test.approvalStatuses),
    slaDays: Number.isFinite(sla) && sla > 0 ? Math.min(sla, 365) : null,
    sampleSize: Number.isFinite(size) && size > 0 ? Math.min(Math.floor(size), 60) : null,
  };
}

/** Validates user input for a control. Returns { ok, control | error }. */
export function validateControl(input, existing = null) {
  const id = existing?.id ?? normalizeControlId(input?.id);
  if (!id || !CONTROL_ID_RE.test(id)) return { ok: false, error: 'Give the control an ID like ACC-03.' };
  const name = clip(input?.name ?? existing?.name, 120);
  if (name.length < 3) return { ok: false, error: 'Give the control a name.' };
  const frequency = input?.frequency ?? existing?.frequency ?? 'annual';
  if (!FREQUENCY_KEYS.includes(frequency)) return { ok: false, error: 'Pick how often the control operates.' };
  const pick = (k, max) => clip(input?.[k] !== undefined ? input[k] : existing?.[k], max);
  const ruleInput = input?.rule !== undefined ? input.rule : existing?.rule;
  const testInput = input?.test !== undefined ? input.test : existing?.test;
  const owner = input?.owner !== undefined ? input.owner : existing?.owner;
  return {
    ok: true,
    control: {
      ...(existing ?? {}),
      v: 1,
      id,
      name,
      domain: pick('domain', 60) || 'General',
      frequency,
      description: pick('description', 600),
      evidenceHint: pick('evidenceHint', 300),
      keywords: cleanKeywords(input?.keywords !== undefined ? input.keywords : existing?.keywords),
      mappings: cleanMappings(input?.mappings !== undefined ? input.mappings : existing?.mappings),
      rule: cleanJql(ruleInput) || null,
      test: cleanTest(testInput),
      owner: owner?.accountId ? { accountId: String(owner.accountId), name: clip(owner.name ?? owner.displayName, 80) || null } : null,
      notApplicable: Boolean(input?.notApplicable ?? existing?.notApplicable ?? false),
      naReason: pick('naReason', 300),
      evidence: existing?.evidence ?? [],
      lastTest: existing?.lastTest ?? null,
      activity: existing?.activity ?? [],
    },
  };
}

/** A starter-library template turned into a stored control. */
export function controlFromTemplate(template, now = new Date()) {
  const { control } = validateControl(template);
  const at = now.toISOString();
  return { ...control, origin: 'library', createdAt: at, updatedAt: at };
}

/** Fills missing fields so records written by older versions keep working. */
export function upgradeControl(record) {
  if (!record || typeof record !== 'object') return null;
  return {
    mappings: {},
    rule: null,
    test: null,
    owner: null,
    notApplicable: false,
    naReason: '',
    lastTest: null,
    ...record,
    evidence: Array.isArray(record.evidence) ? record.evidence : [],
    activity: Array.isArray(record.activity) ? record.activity : [],
  };
}

export function makeActor({ accountId, name, agent, source } = {}) {
  return {
    accountId: accountId ?? null,
    name: clip(name, 80) || null,
    agent: clip(agent, 60) || null,
    source: source ?? 'home',
  };
}

/** "Jacob", "Jacob via Rovo", "Claude Code via MCP for Jacob", "Evidence rule". */
export function actorLabel(by) {
  if (!by) return 'Someone';
  if (by.source === 'rule') return 'Evidence rule';
  const name = by.name || 'Someone';
  if (by.source === 'rovo') return `${name} via Rovo`;
  if (by.source === 'mcp') return `${by.agent || 'An AI agent'} via MCP for ${name}`;
  if (by.source === 'panel') return `${name} (from the work item)`;
  return name;
}

function log(control, entry, now) {
  return [{ at: now.toISOString(), ...entry }, ...(control.activity ?? [])].slice(0, ACTIVITY_LIMIT);
}

export function touch(control, entry, now = new Date()) {
  return { ...control, activity: log(control, entry, now), updatedAt: now.toISOString() };
}

/**
 * Adds evidence: a Jira work item ({ issueKey, issueId, title, url, evidenceDate })
 * or a link ({ url, title, evidenceDate }). Idempotent per work item / URL.
 */
export function addEvidence(control, input, by, now = new Date()) {
  const issueKey = normalizeIssueKey(input?.issueKey);
  const url = clip(input?.url, 500);
  if (!issueKey && !/^https:\/\/\S+$/i.test(url)) return { control, added: false, error: 'Give a work item key like SEC-12 or an https:// link.' };
  const evidenceDate = toIsoDate(input?.evidenceDate) ?? now.toISOString().slice(0, 10);
  if (!isIsoDate(evidenceDate)) return { control, added: false, error: 'The evidence date must look like 2026-03-31.' };
  const existing = control.evidence.find((e) => (issueKey ? e.issueKey === issueKey : e.url === url));
  if (existing) return { control, added: false, duplicate: existing };
  if (control.evidence.length >= EVIDENCE_LIMIT) return { control, added: false, error: 'This control already has the maximum amount of evidence.' };
  const item = {
    id: newId('ev'),
    kind: issueKey ? 'issue' : 'link',
    issueKey: issueKey ?? null,
    issueId: input?.issueId ? String(input.issueId) : null,
    title: clip(input?.title, 200) || issueKey || url,
    url: issueKey ? null : url,
    evidenceDate,
    note: clip(input?.note, 300) || null,
    addedAt: now.toISOString(),
    by,
  };
  const next = {
    ...control,
    evidence: [item, ...control.evidence].sort((a, b) => (a.evidenceDate < b.evidenceDate ? 1 : a.evidenceDate > b.evidenceDate ? -1 : 0)),
  };
  return {
    control: touch(next, { action: 'linked', by, detail: `${item.issueKey ?? item.title} (${evidenceDate})` }, now),
    added: true,
    item,
  };
}

export function removeEvidence(control, evidenceId, by, now = new Date()) {
  const item = control.evidence.find((e) => e.id === evidenceId);
  if (!item) return { control, removed: false };
  const next = { ...control, evidence: control.evidence.filter((e) => e.id !== evidenceId) };
  return { control: touch(next, { action: 'unlinked', by, detail: item.issueKey ?? item.title }, now), removed: true, item };
}

/** Stores a test run (sample, results and conclusion) on the control. */
export function recordTest(control, run, by, now = new Date()) {
  const lastTest = { ...run, at: now.toISOString(), by };
  return touch({ ...control, lastTest }, { action: 'tested', by, detail: run.summary?.conclusion ?? 'Test run' }, now);
}

/** Every work item key a control references (evidence and the last sample). */
export function referencedKeys(control) {
  const keys = new Set(control.evidence.filter((e) => e.issueKey).map((e) => e.issueKey));
  (control.lastTest?.items ?? []).forEach((i) => i.key && keys.add(i.key));
  return [...keys];
}
