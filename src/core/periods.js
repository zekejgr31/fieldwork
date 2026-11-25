/**
 * Audit periods and evidence coverage.
 *
 * A SOC 2 Type II or ISO 27001 surveillance audit looks at a window of time (the
 * "audit period"). A quarterly control must show evidence for every quarter inside
 * that window, a monthly control for every month, and so on. This module slices the
 * period by the control's frequency and works out which slices are covered, which
 * are gaps, which one is due now and which are still upcoming.
 */
import { addDays, daysBetween, formatRange, isIsoDate, monthEnd, monthName, monthStart } from './dates.js';

export const FREQUENCIES = {
  annual: { label: 'Annual', months: 12 },
  semiannual: { label: 'Every 6 months', months: 6 },
  quarterly: { label: 'Quarterly', months: 3 },
  monthly: { label: 'Monthly', months: 1 },
  event: { label: 'Per event (tested by sample)', months: null },
  continuous: { label: 'Continuous', months: null },
};

export const FREQUENCY_KEYS = Object.keys(FREQUENCIES);
export const PERIODIC = ['annual', 'semiannual', 'quarterly', 'monthly'];
export const DUE_SOON_DAYS = 21;

export function isPeriodic(frequency) {
  return PERIODIC.includes(frequency);
}

/** Validates and normalizes an audit period { start, end, label }. */
export function normalizePeriod(input) {
  const start = String(input?.start ?? '').trim();
  const end = String(input?.end ?? '').trim();
  if (!isIsoDate(start) || !isIsoDate(end)) return { ok: false, error: 'Use dates like 2026-01-01.' };
  if (end < start) return { ok: false, error: 'The period must end after it starts.' };
  const days = daysBetween(start, end);
  if (days < 27) return { ok: false, error: 'An audit period should be at least a month long.' };
  if (days > 731) return { ok: false, error: 'An audit period can be at most two years long.' };
  const label = String(input?.label ?? '').trim().slice(0, 60) || `Audit period ${start.slice(0, 4)}`;
  return { ok: true, period: { start, end, label } };
}

export function defaultPeriod(today) {
  const year = today.slice(0, 4);
  return { start: `${year}-01-01`, end: `${year}-12-31`, label: `FY${year} audit period` };
}

function sliceLabel(frequency, year, monthIndex) {
  if (frequency === 'quarterly') return `Q${Math.floor(monthIndex / 3) + 1} ${year}`;
  if (frequency === 'semiannual') return `H${monthIndex < 6 ? 1 : 2} ${year}`;
  if (frequency === 'monthly') return `${monthName(monthIndex)} ${year}`;
  return String(year);
}

/**
 * Slices a period by frequency, aligned to calendar months/quarters/halves and
 * clipped to the period. Annual controls get a single slice: the whole period.
 * Event-driven and continuous controls are tested by sample, not by slice.
 */
export function slicesFor(frequency, period) {
  if (!isPeriodic(frequency)) return [];
  if (frequency === 'annual') {
    return [{ label: period.label || 'Audit period', start: period.start, end: period.end, range: formatRange(period.start, period.end) }];
  }
  const months = FREQUENCIES[frequency].months;
  const slices = [];
  let year = Number(period.start.slice(0, 4));
  let month = Number(period.start.slice(5, 7)) - 1;
  month -= month % months; // align to the calendar quarter / half
  for (let guard = 0; guard < 40; guard += 1) {
    const start = monthStart(year, month);
    const endMonth = month + months - 1;
    const end = monthEnd(year + Math.floor(endMonth / 12), endMonth % 12);
    if (start > period.end) break;
    if (end >= period.start) {
      const s = start < period.start ? period.start : start;
      const e = end > period.end ? period.end : end;
      slices.push({ label: sliceLabel(frequency, year, month), start: s, end: e, range: formatRange(s, e) });
    }
    month += months;
    if (month >= 12) {
      year += Math.floor(month / 12);
      month %= 12;
    }
  }
  return slices;
}

/** Evidence dates (ISO) that fall inside [start, end]. */
function within(evidence, start, end) {
  return evidence.filter((e) => e.evidenceDate && e.evidenceDate >= start && e.evidenceDate <= end);
}

/**
 * Coverage of a periodic control: each slice is covered, a gap, due (current and
 * not yet covered) or upcoming.
 */
export function sliceCoverage(control, period, today) {
  const evidence = Array.isArray(control?.evidence) ? control.evidence : [];
  return slicesFor(control?.frequency, period).map((slice) => {
    const hits = within(evidence, slice.start, slice.end);
    let state;
    if (hits.length) state = 'covered';
    else if (slice.start > today) state = 'upcoming';
    else if (slice.end >= today) state = 'due';
    else state = 'gap';
    const daysLeft = state === 'due' ? daysBetween(today, slice.end) : null;
    return { ...slice, state, daysLeft, evidenceIds: hits.map((e) => e.id) };
  });
}

/** Latest evidence date before the period, used to explain "stale" annual evidence. */
export function latestEvidenceBefore(control, date) {
  const dates = (control?.evidence ?? []).map((e) => e.evidenceDate).filter((d) => d && d < date);
  return dates.length ? dates.sort().at(-1) : null;
}

export function evidenceInPeriod(control, period) {
  return within(Array.isArray(control?.evidence) ? control.evidence : [], period.start, period.end);
}

/** The period with the end date made exclusive for JQL ("resolved < end + 1 day"). */
export function jqlBounds(period) {
  return { from: period.start, toExclusive: addDays(period.end, 1) };
}
