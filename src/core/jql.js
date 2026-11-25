/**
 * JQL helpers. Populations and evidence rules are plain JQL with two optional
 * placeholders, {start} and {end}, filled with the audit period. Without
 * placeholders, Fieldwork scopes the query to work items resolved in the period.
 */
import { jqlBounds } from './periods.js';

export const PLACEHOLDER_RE = /\{(start|end|periodStart|periodEnd)\}/i;
const ORDER_BY_RE = /\s+order\s+by\s+[\s\S]*$/i;

export function stripOrderBy(jql) {
  return String(jql ?? '').replace(ORDER_BY_RE, '').trim();
}

export function cleanJql(jql) {
  return stripOrderBy(String(jql ?? '').replace(/\s+/g, ' ')).slice(0, 2000);
}

/** Fills {start} and {end}; {end} becomes the day after the period so "<" includes the last day. */
export function fillPeriod(jql, period) {
  const { from, toExclusive } = jqlBounds(period);
  return cleanJql(jql)
    .replace(/\{(start|periodStart)\}/gi, `"${from}"`)
    .replace(/\{(end|periodEnd)\}/gi, `"${toExclusive}"`);
}

/**
 * The population for a period: the JQL with placeholders filled, or, when there are
 * none, the JQL limited to work items resolved inside the period.
 */
export function populationJql(jql, period) {
  const base = cleanJql(jql);
  if (!base) return '';
  if (PLACEHOLDER_RE.test(base)) return `${fillPeriod(base, period)} ORDER BY key ASC`;
  const { from, toExclusive } = jqlBounds(period);
  return `(${base}) AND resolved >= "${from}" AND resolved < "${toExclusive}" ORDER BY key ASC`;
}

/** Evidence rules: work items matching the rule and resolved in the period count as evidence. */
export function ruleJql(jql, period) {
  return populationJql(jql, period);
}

/** Quotes a value for a JQL text search, dropping characters JQL treats as syntax. */
export function textTerm(value) {
  const cleaned = String(value ?? '')
    .replace(/[“”"\\'()[\]{}+\-!^~*?:&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned ? `"${cleaned}"` : '';
}

/**
 * A text search for likely evidence: any of the terms, resolved in the period.
 * Already-linked work items are filtered out in code, not with "key not in (...)",
 * because JQL rejects the whole query if one of those keys was deleted or moved.
 */
export function candidateJql(terms, period) {
  const parts = terms.map(textTerm).filter(Boolean).slice(0, 4);
  if (!parts.length) return '';
  const { from, toExclusive } = jqlBounds(period);
  return `(${parts.map((p) => `text ~ ${p}`).join(' OR ')}) AND resolved >= "${from}" AND resolved < "${toExclusive}" ORDER BY resolved DESC`;
}
