/** Persistence in the Forge Key-Value Store: one settings document and one document per control. */
import { kvs, WhereConditions } from '@forge/kvs';
import { upgradeControl } from './core/control.js';

const SETTINGS_KEY = 'settings';
const CONTROL_PREFIX = 'control:';
const MAX_CONTROLS = 300;

export async function loadSettings() {
  return (await kvs.get(SETTINGS_KEY)) ?? null;
}

export async function saveSettings(settings) {
  await kvs.set(SETTINGS_KEY, settings);
  return settings;
}

export async function loadControl(id) {
  return upgradeControl(await kvs.get(`${CONTROL_PREFIX}${id}`));
}

export async function saveControl(control) {
  await kvs.set(`${CONTROL_PREFIX}${control.id}`, control);
  return control;
}

export async function deleteControl(id) {
  await kvs.delete(`${CONTROL_PREFIX}${id}`);
}

export async function listControls() {
  const controls = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(CONTROL_PREFIX)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    page.results.forEach((r) => {
      const c = upgradeControl(r.value);
      if (c) controls.push(c);
    });
    cursor = page.nextCursor;
  } while (cursor && controls.length < MAX_CONTROLS);
  return controls.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Read-modify-write with a short retry, so the daily evidence rule and a person
 * linking evidence at the same moment do not drop each other's changes.
 * `mutate(control)` returns { control, changed, ...extra }.
 */
export async function updateControl(id, mutate) {
  let last = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await loadControl(id);
    if (!current) return null;
    const result = mutate(current);
    if (!result?.changed) return { ...result, control: result?.control ?? current, changed: false };
    const latest = await kvs.get(`${CONTROL_PREFIX}${id}`);
    if (latest && latest.updatedAt !== current.updatedAt && attempt < 2) {
      last = result;
      continue; // someone else wrote in between: re-apply on top of their version
    }
    await saveControl(result.control);
    return result;
  }
  await saveControl(last.control);
  return last;
}
