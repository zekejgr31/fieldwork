/**
 * Personal data in Fieldwork controls, for Atlassian's personal data reporting API.
 * Fieldwork stores control owners, who linked or tested what (account ID and display name),
 * and the people named in sample test reasons. Pure functions; the Forge side is src/privacy.js.
 */
export const FORMER_USER = 'Former user';

const usable = (id) => typeof id === 'string' && id.length > 0 && id !== 'unknown';

/** Yields [holder, at]: objects with { accountId, name } and when that data was retrieved. */
function* holders(control) {
  if (control?.owner) yield [control.owner, control.owner.seenAt ?? control.createdAt ?? control.updatedAt];
  for (const e of control?.evidence ?? []) if (e?.by) yield [e.by, e.by.seenAt ?? e.addedAt];
  for (const a of control?.activity ?? []) if (a?.by) yield [a.by, a.by.seenAt ?? a.at];
  const test = control?.lastTest;
  if (test?.by) yield [test.by, test.by.seenAt ?? test.at];
  for (const item of test?.items ?? []) for (const p of item?.people ?? []) yield [p, p.seenAt ?? test.at];
}

/** Account IDs stored across controls, each with the oldest time its data was retrieved. */
export function collectAccounts(controls, now = new Date()) {
  const oldest = new Map();
  for (const control of controls ?? []) {
    for (const [holder, at] of holders(control)) {
      if (!usable(holder.accountId)) continue;
      const time = at ?? now.toISOString();
      if (!oldest.has(holder.accountId) || time < oldest.get(holder.accountId)) oldest.set(holder.accountId, time);
    }
  }
  return [...oldest].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
}

const swapName = (text, from, to) => (from && text ? String(text).split(from).join(to) : text);

/**
 * Applies the API's answer to one control: closed accounts are erased (the record stays,
 * credited to "Former user"; a closed owner leaves the control without owner), updated accounts get
 * their current display name, also inside sample test reasons.
 * `names` maps accountId -> current display name; a missing name leaves it for the next cycle.
 * Returns { control, changed }.
 */
export function applyAccountUpdates(control, updates, names = new Map(), now = new Date()) {
  const status = new Map((updates ?? []).map((u) => [u.accountId, u.status]));
  const c = JSON.parse(JSON.stringify(control));
  const at = now.toISOString();
  let changed = false;

  const ownerStatus = c.owner ? status.get(c.owner.accountId) : undefined;
  if (ownerStatus === 'closed') {
    c.owner = null;
    changed = true;
  }

  for (const [holder] of holders(c)) {
    if (holder === c.owner) continue; // handled below so a closed owner is dropped, not renamed
    const s = status.get(holder.accountId);
    if (s === 'closed') {
      holder.accountId = null;
      holder.name = FORMER_USER;
      delete holder.seenAt;
      changed = true;
    } else if (s === 'updated' && names.get(holder.accountId)) {
      holder.name = String(names.get(holder.accountId)).slice(0, 80);
      holder.seenAt = at;
      changed = true;
    }
  }
  if (c.owner && ownerStatus === 'updated' && names.get(c.owner.accountId)) {
    c.owner.name = String(names.get(c.owner.accountId)).slice(0, 80);
    c.owner.seenAt = at;
    changed = true;
  }

  // Sample test reasons quote people by name: rewrite them, then drop erased people.
  for (const item of c.lastTest?.items ?? []) {
    const original = control.lastTest.items.find((i) => i.key === item.key);
    for (const [index, person] of (item.people ?? []).entries()) {
      const before = original?.people?.[index]?.name;
      if (before && before !== person.name) {
        item.outcomes = (item.outcomes ?? []).map((o) => ({ ...o, reason: swapName(o.reason, before, person.name) }));
      }
    }
    if (item.people) item.people = item.people.filter((p) => p.accountId);
  }
  return { control: c, changed };
}
