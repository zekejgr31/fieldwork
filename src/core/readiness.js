/**
 * Audit readiness: for every control, is there evidence for each slice of the
 * period that has come due, and did its last sample test pass? Rolled up into a
 * 0 to 100 score per framework and a ranked list of what to fix first.
 */
import { DUE_SOON_DAYS, evidenceInPeriod, isPeriodic, latestEvidenceBefore, sliceCoverage } from './periods.js';
import { formatDate } from './dates.js';
import { FRAMEWORKS, FRAMEWORK_KEYS } from './library.js';

export const STATUS = {
  ready: { label: 'Ready', appearance: 'success', rank: 0 },
  notDue: { label: 'Nothing due yet', appearance: 'default', rank: 1 },
  dueSoon: { label: 'Due soon', appearance: 'moved', rank: 2 },
  untested: { label: 'Not tested', appearance: 'moved', rank: 3 },
  gaps: { label: 'Gaps', appearance: 'removed', rank: 4 },
  exceptions: { label: 'Exceptions', appearance: 'removed', rank: 5 },
  missing: { label: 'No evidence', appearance: 'removed', rank: 6 },
  na: { label: 'Not applicable', appearance: 'default', rank: -1 },
};

const sameWindow = (test, period) => test?.period?.start === period.start && test?.period?.end === period.end;

/** How early to warn that the current slice still has no evidence. */
export function dueSoonDays(frequency) {
  return { annual: 60, semiannual: 45, quarterly: DUE_SOON_DAYS, monthly: 7 }[frequency] ?? DUE_SOON_DAYS;
}

function listLabels(labels) {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

/** Readiness of one control for the period, as of `today` (ISO date). */
export function assessControl(control, period, today) {
  if (control.notApplicable) {
    return { status: 'na', score: null, slices: [], issues: [], evidenceInPeriod: 0, test: null };
  }
  const issues = [];
  const inPeriod = evidenceInPeriod(control, period).length;
  const periodStarted = period.start <= today;
  const test = control.test ? (sameWindow(control.lastTest, period) ? control.lastTest : null) : null;
  const testSummary = test?.summary ?? null;
  const passRate = testSummary?.passRate ?? null;

  let slices = [];
  let coverage = null;
  if (isPeriodic(control.frequency)) {
    slices = sliceCoverage(control, period, today);
    const ended = slices.filter((s) => s.state === 'gap' || (s.state === 'covered' && s.end < today));
    const currentCovered = slices.filter((s) => s.state === 'covered' && s.end >= today && s.start <= today);
    const due = ended.length + currentCovered.length;
    const covered = slices.filter((s) => s.state === 'covered' && s.start <= today).length;
    coverage = due ? Math.min(1, covered / due) : null;
    const gapSlices = slices.filter((s) => s.state === 'gap');
    if (!inPeriod && gapSlices.length) {
      const before = latestEvidenceBefore(control, period.start);
      const which = control.frequency === 'annual' ? '' : ` Missing: ${listLabels(gapSlices.map((s) => s.label))}.`;
      issues.push({
        kind: 'missing',
        severity: 4,
        text: before
          ? `No evidence in this period; the latest is from ${formatDate(before)}, before it started.${which}`
          : `No evidence in this period.${which}`,
      });
    } else {
      gapSlices.forEach((s) => issues.push({ kind: 'gap', severity: 3, text: `No evidence for ${s.label} (${s.range}).` }));
    }
    const current = slices.find((s) => s.state === 'due');
    if (current && current.daysLeft <= dueSoonDays(control.frequency)) {
      issues.push({
        kind: 'dueSoon',
        severity: 1,
        text: `${current.label} evidence is due by ${formatDate(current.end)} (${current.daysLeft} day${current.daysLeft === 1 ? '' : 's'} left).`,
      });
    }
  } else if (!control.test && periodStarted && !inPeriod) {
    issues.push({ kind: 'missing', severity: 4, text: 'No evidence in this period yet.' });
  }

  if (control.test) {
    if (!test) {
      issues.push({
        kind: 'untested',
        severity: 2,
        text: control.lastTest ? 'Tested for a different period. Run the test again for this one.' : 'The sample test has not been run for this period.',
      });
    } else if (testSummary.exceptions > 0) {
      issues.push({ kind: 'exceptions', severity: 3, text: testSummary.conclusion });
    }
  }

  let score;
  if (isPeriodic(control.frequency)) {
    if (coverage === null) score = test ? passRate : null;
    else score = test && passRate !== null ? 0.7 * coverage + 0.3 * passRate : coverage;
  } else if (control.test) {
    score = test ? passRate ?? 1 : periodStarted ? 0 : null;
  } else {
    score = periodStarted ? (inPeriod ? 1 : 0) : null;
  }

  let status;
  const kinds = new Set(issues.map((i) => i.kind));
  if (kinds.has('missing')) status = 'missing';
  else if (kinds.has('exceptions')) status = 'exceptions';
  else if (kinds.has('gap')) status = 'gaps';
  else if (kinds.has('untested')) status = 'untested';
  else if (kinds.has('dueSoon')) status = 'dueSoon';
  else if (score === null) status = 'notDue';
  else status = 'ready';

  issues.sort((a, b) => b.severity - a.severity);
  return { status, score, coverage, slices, issues, evidenceInPeriod: inPeriod, test };
}

function mean(values) {
  const v = values.filter((x) => typeof x === 'number');
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

/**
 * Readiness for the whole register, optionally limited to one framework.
 * `frameworks` are the frameworks the team chose; only those get a score line.
 */
export function overview(controls, period, today, framework = null, frameworks = FRAMEWORK_KEYS) {
  const scoped = framework ? controls.filter((c) => c.mappings?.[framework]?.length) : controls;
  const rows = scoped.map((c) => ({ control: c, ...assessControl(c, period, today) }));
  const applicable = rows.filter((r) => r.status !== 'na');
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, 0]));
  rows.forEach((r) => {
    counts[r.status] += 1;
  });
  const score = mean(applicable.map((r) => r.score));
  const chosen = FRAMEWORK_KEYS.filter((f) => frameworks.includes(f) || f === framework);
  const byFramework = chosen.map((f) => {
    const mine = applicable.filter((r) => r.control.mappings?.[f]?.length);
    if (!mine.length) return null;
    const s = mean(mine.map((r) => r.score));
    return {
      key: f,
      label: FRAMEWORKS[f].label,
      controls: mine.length,
      ready: mine.filter((r) => r.status === 'ready').length,
      score: s === null ? null : Math.round(s * 100),
    };
  }).filter(Boolean);
  const gaps = applicable
    .flatMap((r) => r.issues.map((i) => ({ ...i, controlId: r.control.id, controlName: r.control.name, owner: r.control.owner })))
    .sort((a, b) => b.severity - a.severity || a.controlId.localeCompare(b.controlId));
  return {
    period,
    today,
    framework,
    score: score === null ? null : Math.round(score * 100),
    total: rows.length,
    applicable: applicable.length,
    counts,
    frameworks: byFramework,
    gaps,
    rows: rows.sort((a, b) => STATUS[b.status].rank - STATUS[a.status].rank || a.control.id.localeCompare(b.control.id)),
  };
}
