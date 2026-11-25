/**
 * Calendar helpers on ISO dates ("YYYY-MM-DD"), always in UTC so an audit period
 * means the same thing for every user regardless of their time zone.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

export function isIsoDate(value) {
  if (!ISO_DATE_RE.test(String(value ?? ''))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Accepts an ISO date, an ISO date-time (including Jira's "+0000" offsets, which some
 * browsers refuse to parse), a Date or a timestamp; returns "YYYY-MM-DD" in UTC or null.
 */
export function toIsoDate(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && isIsoDate(value)) return value;
  const input = typeof value === 'string' ? value.replace(/T(.+)([+-]\d{2})(\d{2})$/, 'T$1$2:$3') : value;
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / DAY_MS);
}

/** Fractional days between two date-times. */
export function elapsedDays(from, to) {
  return (new Date(to).getTime() - new Date(from).getTime()) / DAY_MS;
}

export function monthStart(year, monthIndex) {
  const d = new Date(Date.UTC(year, monthIndex, 1));
  return d.toISOString().slice(0, 10);
}

export function monthEnd(year, monthIndex) {
  const d = new Date(Date.UTC(year, monthIndex + 1, 0));
  return d.toISOString().slice(0, 10);
}

export function formatDate(isoDate) {
  if (!isIsoDate(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "Jan 1 – Mar 31, 2026" or "Oct 1, 2025 – Mar 31, 2026". */
export function formatRange(start, end) {
  if (!isIsoDate(start) || !isIsoDate(end)) return '';
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  const left = ys === ye ? `${MONTHS[ms - 1]} ${ds}` : `${MONTHS[ms - 1]} ${ds}, ${ys}`;
  return `${left} – ${MONTHS[me - 1]} ${de}, ${ye}`;
}

export function monthName(monthIndex) {
  return MONTHS[monthIndex];
}

export function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
