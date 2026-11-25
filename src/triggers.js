/**
 * Background work (no user present, so it runs as the app):
 *  - daily: run every evidence rule, then refresh the control documents in Teamwork Graph;
 *  - graph:connector lifecycle: remember or forget the connection an admin created.
 */
import { collectEvidence, connectionChanged, getSettings, syncGraph } from './service.js';
import { listControls } from './store.js';

export async function dailyCollect() {
  const result = await collectEvidence({ asApp: true });
  console.log(`Fieldwork daily collection: ${result.added} new evidence item(s) from ${result.rules} rule(s)`);
  const settings = await getSettings();
  if (settings.graphConnection?.id) {
    const pushed = await syncGraph(await listControls(), settings).catch((e) => ({ error: e?.message }));
    console.log(`Fieldwork Teamwork Graph refresh: ${JSON.stringify(pushed)}`);
  }
}

/** The connection has no form to validate: Fieldwork publishes data it already owns. */
export async function onConnectionChange(event) {
  await connectionChanged(event);
}
