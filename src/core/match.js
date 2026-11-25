/**
 * Finds the control a person or an agent means: by ID ("ACC-03", "acc 3"), by a
 * framework reference ("CC6.2", "A.5.18", "164.308(a)(4)") or by words in its name.
 */
import { normalizeControlId } from './control.js';
import { FRAMEWORKS, FRAMEWORK_KEYS } from './library.js';

const STOP = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'or', 'to', 'in', 'on', 'is', 'are', 'our', 'we', 'control', 'controls', 'evidence', 'test']);

function tokens(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9.()]+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

const normRef = (ref) => String(ref ?? '').toLowerCase().replace(/^(soc\s*2|iso(\s*27001)?|hipaa)\s*/i, '').replace(/\s+/g, '');

/** Light stemming so "restored" matches "restore" and "policies" matches "policy", but "rest" does not match "restore". */
export function stem(token) {
  if (token.length <= 4 || /\d/.test(token)) return token;
  return token.replace(/ies$/, 'y').replace(/(ing|ion|ed|es|al|s|e)$/, '');
}

const stems = (text) => new Set(tokens(text).map(stem));

/** Best weight of one query stem across a control's fields: name and keywords 3, domain 2, description 1. */
function weightOf(word, fields) {
  if (fields.name.has(word) || fields.keywords.has(word)) return 3;
  if (fields.domain.has(word)) return 2;
  return fields.description.has(word) ? 1 : 0;
}

/** Returns { control } for a confident match, { candidates } when ambiguous, or {} when nothing matches. */
export function findControl(controls, query) {
  const q = String(query ?? '').trim();
  if (!q) return {};
  const byId = normalizeControlId(q);
  if (byId) {
    const hit = controls.find((c) => c.id === byId);
    if (hit) return { control: hit };
  }
  const ref = normRef(q);
  if (ref.length >= 3) {
    const refHits = controls.filter((c) => FRAMEWORK_KEYS.some((f) => (c.mappings?.[f] ?? []).some((r) => normRef(r) === ref)));
    if (refHits.length === 1) return { control: refHits[0] };
    if (refHits.length > 1) return { candidates: refHits };
  }
  const words = [...new Set(tokens(q).map(stem))];
  if (!words.length) return {};
  const scored = controls
    .map((c) => {
      const fields = {
        name: stems(c.name),
        keywords: stems((c.keywords ?? []).join(' ')),
        domain: stems(c.domain),
        description: stems(c.description),
      };
      return { c, score: words.reduce((s, w) => s + weightOf(w, fields), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.id.localeCompare(b.c.id));
  if (!scored.length) return {};
  if (scored[0].score >= 3 && (scored.length === 1 || scored[0].score >= scored[1].score + 2)) return { control: scored[0].c };
  return { candidates: scored.slice(0, 5).map((x) => x.c) };
}

/** Accepts "soc2", "SOC 2", "iso", "ISO 27001", "hipaa"; returns a framework key or null. */
export function normalizeFramework(value) {
  const v = String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!v || v === 'all') return null;
  if (v.startsWith('soc')) return 'soc2';
  if (v.startsWith('iso') || v === '27001') return 'iso27001';
  if (v.startsWith('hipaa')) return 'hipaa';
  return FRAMEWORK_KEYS.find((k) => FRAMEWORKS[k].label.toLowerCase().replace(/[^a-z0-9]/g, '') === v) ?? null;
}

const CADENCE = new Set(['annual', 'annually', 'yearly', 'quarterly', 'monthly', 'weekly', 'every', 'within', 'days', 'day', 'when', 'kept', 'current']);

/** Search terms for finding candidate evidence for a control in Jira (most specific first). */
export function evidenceTerms(control) {
  const name = tokens(control.name).filter((t) => !/^\d/.test(t) && !CADENCE.has(t));
  const terms = (control.keywords ?? []).slice(0, 2).map((k) => k.toLowerCase());
  if (name.length) terms.push(name.slice(0, 4).join(' '));
  if (name.length > 2) terms.push(name.slice(-2).join(' '));
  return [...new Set(terms)].slice(0, 3);
}
