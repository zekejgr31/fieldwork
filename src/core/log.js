/**
 * Log lines without end-user content. Error messages can quote JQL, work item text or names, so
 * only the kind of error, its HTTP status and our own code locations reach the Forge logs.
 */
export function failureLine(what, error) {
  const kind = /^[A-Za-z]{1,40}$/.test(String(error?.name ?? '')) ? error.name : 'Error';
  const status = Number.isInteger(error?.status) ? ` ${error.status}` : '';
  const frames = String(error?.stack ?? '')
    .split('\n')
    .map((l) => l.trim().match(/^at .*?([\w.-]+:\d+:\d+)\)?$/)?.[1])
    .filter(Boolean)
    .slice(0, 4);
  return `Fieldwork ${what} failed (${kind}${status})${frames.length ? ` at ${frames.join(' < ')}` : ''}`;
}

export function logFailure(what, error) {
  console.warn(failureLine(what, error));
}
