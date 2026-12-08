import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failureLine } from '../src/core/log.js';

test('failure logs never carry the error message, only its kind, status and code location', () => {
  const error = Object.assign(new Error('Jira could not run this JQL: project = "Acme merger" AND assignee = "Dana Ruiz"'), {
    name: 'JiraError',
    status: 400,
  });
  const line = failureLine('request', error);
  assert.match(line, /^Fieldwork request failed \(JiraError 400\) at log\.test\.mjs:\d+:\d+/);
  assert.ok(!/Acme|Dana|JQL/.test(line));
});

test('failure logs survive values that are not errors', () => {
  assert.equal(failureLine('push', 'Dana Ruiz: nope'), 'Fieldwork push failed (Error)');
  assert.equal(failureLine('push', undefined), 'Fieldwork push failed (Error)');
  assert.equal(failureLine('push', { name: 'secret name, Dana', status: '500 Dana' }), 'Fieldwork push failed (Error)');
});

test('a message that looks like a stack frame is not logged either', () => {
  const error = new Error('boom\nat Dana Ruiz (dana@example.com)');
  assert.ok(!/Dana|example/.test(failureLine('request', error)));
});
