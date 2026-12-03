import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFacts } from '../src/core/facts.js';
import { evaluate } from '../src/core/attributes.js';
import { addEvidence, controlFromTemplate, makeActor, recordTest, validateControl } from '../src/core/control.js';
import { applyAccountUpdates, collectAccounts, FORMER_USER } from '../src/core/privacy.js';

const T1 = new Date('2026-11-20T10:00:00Z');
const T2 = new Date('2026-11-25T10:00:00Z');
const T = (day) => `${day}T10:00:00.000+0000`;
const NAMES = { dana: 'Dana Ruiz', omar: 'Omar Haddad', priya: 'Priya Shah' };
const user = (id) => ({ accountId: id, displayName: NAMES[id] });

function selfApprovedChange() {
  const issue = {
    id: '10007',
    key: 'CHG-7',
    fields: {
      summary: 'Rotate payment API keys',
      status: { name: 'Done', statusCategory: { key: 'done' } },
      created: T('2026-03-01'),
      resolutiondate: T('2026-03-05'),
      assignee: user('dana'),
      reporter: user('omar'),
      attachment: [],
    },
  };
  const histories = [{ created: T('2026-03-02'), author: user('dana'), items: [{ field: 'status', fromString: 'To Do', toString: 'Approved' }] }];
  return evaluate(buildFacts(issue, { histories }), ['approvedBeforeDone', 'segregationOfDuties']);
}

function sample() {
  const base = controlFromTemplate({ id: 'CHG-01', name: 'Changes are approved', frequency: 'continuous' }, T1);
  let c = validateControl({ owner: { accountId: 'acc-max', name: 'Max Taylor' } }, base).control;
  c = addEvidence(c, { issueKey: 'SEC-3', evidenceDate: '2026-09-29' }, makeActor({ accountId: 'acc-jacob', name: 'Jacob', source: 'panel' }), T1).control;
  const item = selfApprovedChange();
  c = recordTest(c, { items: [item], summary: { conclusion: '1 exception noted in 1 sampled item' } }, makeActor({ accountId: 'acc-jacob', name: 'Jacob' }), T2);
  return c;
}

test('sample results remember only the people their reasons name', () => {
  const item = selfApprovedChange();
  assert.match(item.outcomes[1].reason, /Dana Ruiz, who also implemented it/);
  assert.deepEqual(item.people, [{ accountId: 'dana', name: 'Dana Ruiz' }]);
});

test('collects owners, evidence, activity, testers and people named in tests', () => {
  const byId = Object.fromEntries(collectAccounts([sample()]).map((a) => [a.accountId, a.updatedAt]));
  assert.deepEqual(Object.keys(byId).sort(), ['acc-jacob', 'acc-max', 'dana']);
  assert.equal(byId['acc-jacob'], T1.toISOString());
  assert.equal(byId.dana, T2.toISOString());
});

test('a closed account is erased everywhere, including inside test reasons', () => {
  const { control, changed } = applyAccountUpdates(sample(), [
    { accountId: 'dana', status: 'closed' },
    { accountId: 'acc-max', status: 'closed' },
  ]);
  assert.equal(changed, true);
  assert.equal(control.owner, null);
  const item = control.lastTest.items[0];
  assert.deepEqual(item.people, []);
  assert.ok(item.outcomes.every((o) => !o.reason.includes('Dana Ruiz')));
  assert.match(item.outcomes[1].reason, new RegExp(`${FORMER_USER}, who also implemented it`));
  assert.deepEqual(collectAccounts([control]).map((a) => a.accountId).sort(), ['acc-jacob']);
});

test('a renamed account is refreshed in owners, links and reasons', () => {
  const now = new Date('2026-12-02T00:00:00Z');
  const names = new Map([
    ['acc-jacob', 'Jacob M.'],
    ['dana', 'Dana Ruiz-Lopez'],
  ]);
  const { control } = applyAccountUpdates(
    sample(),
    [
      { accountId: 'acc-jacob', status: 'updated' },
      { accountId: 'dana', status: 'updated' },
    ],
    names,
    now,
  );
  assert.equal(control.evidence[0].by.name, 'Jacob M.');
  assert.equal(control.lastTest.by.name, 'Jacob M.');
  assert.match(control.lastTest.items[0].outcomes[1].reason, /Dana Ruiz-Lopez, who also implemented it/);
  const jacob = collectAccounts([control]).find((a) => a.accountId === 'acc-jacob');
  assert.equal(jacob.updatedAt, now.toISOString());
});
