/**
 * Populations and samples, the way auditors test event-driven controls:
 * define the population (every change, every offboarding in the period), draw a
 * random sample, test each sampled item. Samples are reproducible from a seed, so
 * anyone (including the auditor) can re-perform the selection and get the same items.
 */

/** Default sample sizes by population size. Agree on the final numbers with your auditor. */
export const SAMPLE_TABLE = [
  { upTo: 10, size: 'all' },
  { upTo: 50, size: 10 },
  { upTo: 250, size: 25 },
  { upTo: Infinity, size: 40 },
];

export const MAX_SAMPLE = 60;

export function recommendedSampleSize(populationSize) {
  const n = Math.max(0, Math.floor(Number(populationSize) || 0));
  if (!n) return 0;
  const row = SAMPLE_TABLE.find((r) => n <= r.upTo);
  return row.size === 'all' ? n : Math.min(row.size, n);
}

/** Final sample size: the requested size if valid, otherwise the recommendation; never above the population. */
export function sampleSizeFor(populationSize, requested) {
  const n = Math.max(0, Math.floor(Number(populationSize) || 0));
  const wanted = Math.floor(Number(requested));
  if (Number.isFinite(wanted) && wanted > 0) return Math.min(wanted, n, MAX_SAMPLE);
  return Math.min(recommendedSampleSize(n), MAX_SAMPLE);
}

/** 32-bit FNV-1a hash of a string. */
export function hashSeed(seed) {
  let h = 0x811c9dc5;
  const s = String(seed ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, well-distributed PRNG. Returns a function producing [0, 1). */
export function prng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Orders work item keys as people expect: by project, then by number (KAN-2 before KAN-10). */
export function compareKeys(a, b) {
  const [pa, na] = String(a).split('-');
  const [pb, nb] = String(b).split('-');
  if (pa !== pb) return pa < pb ? -1 : 1;
  return Number(na) - Number(nb);
}

/**
 * Draws `size` distinct keys from the population with a seeded partial
 * Fisher-Yates shuffle. The population is sorted first, so the result depends
 * only on the set of keys and the seed, never on the order Jira returned them.
 */
export function drawSample(population, size, seed) {
  const keys = [...new Set(population)].sort(compareKeys);
  const k = Math.max(0, Math.min(Math.floor(size) || 0, keys.length));
  const random = prng(seed);
  for (let i = 0; i < k; i += 1) {
    const j = i + Math.floor(random() * (keys.length - i));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  return keys.slice(0, k).sort(compareKeys);
}

/** A short, readable seed such as "FW-3K9X2A". */
export function newSeed(now = Date.now(), salt = Math.random()) {
  const n = (Math.floor(now / 1000) ^ Math.floor(salt * 0xffffffff)) >>> 0;
  return `FW-${n.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}
