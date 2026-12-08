/** Backend for the Fieldwork page (jira:globalPage) and the work item panel (jira:issueContext). */
import Resolver from '@forge/resolver';
import { evidenceIndexCsv, renderPacket } from './core/render.js';
import { todayIso } from './core/dates.js';
import { normalizeFramework } from './core/match.js';
import { logFailure } from './core/log.js';
import { getBaseUrl } from './jira.js';
import {
  FieldworkError,
  canEdit,
  collectEvidence,
  findEvidenceCandidates,
  getRegister,
  getSettings,
  linkEvidence,
  mcpUrl,
  rememberCloudId,
  removeControl,
  resolveActor,
  runControlTest,
  saveControlInput,
  seedLibrary,
  syncGraph,
  unlinkEvidence,
  updateSettings,
  workItemEvidence,
} from './service.js';
import { listControls } from './store.js';

const resolver = new Resolver();

function guard(handler) {
  return async ({ payload = {}, context }) => {
    try {
      return { ok: true, data: await handler(payload, context) };
    } catch (error) {
      if (!(error instanceof FieldworkError)) logFailure('request', error);
      return { ok: false, error: error instanceof FieldworkError ? error.message : 'Something went wrong. Please retry.' };
    }
  };
}

// The work item panel has an issue in its extension context; the global page does not.
const sourceOf = (context) => (context?.extension?.issue?.key ? 'panel' : 'home');
const actorOf = (context) => resolveActor({ source: sourceOf(context), accountId: context?.accountId });

/** Everything the Fieldwork page shows. */
async function home(payload, context) {
  const settings = await rememberCloudId(await getSettings(), context?.cloudId);
  const framework = normalizeFramework(payload.framework);
  const [{ view }, editor, baseUrl] = await Promise.all([getRegister({ framework }), canEdit(settings), getBaseUrl()]);
  return {
    settings: {
      period: settings.period,
      frameworks: settings.frameworks,
      editPolicy: settings.editPolicy,
      lastCollect: settings.lastCollect,
      graphConnected: Boolean(settings.graphConnection?.id),
      seededAt: settings.seededAt,
    },
    view,
    canEdit: editor,
    baseUrl: baseUrl ?? '',
    mcpUrl: mcpUrl(),
  };
}

resolver.define('home', guard(home));

resolver.define(
  'saveSettings',
  guard(async (payload, context) => {
    await updateSettings({ period: payload.period, frameworks: payload.frameworks, editPolicy: payload.editPolicy });
    return home({}, context);
  }),
);

resolver.define(
  'seed',
  guard(async (payload, context) => {
    const result = await seedLibrary({ frameworks: payload.frameworks, period: payload.period, actor: await actorOf(context) });
    return { ...(await home({}, context)), seeded: result };
  }),
);

resolver.define(
  'saveControl',
  guard(async (payload, context) => {
    const control = await saveControlInput(payload.control, { actor: await actorOf(context), create: Boolean(payload.create) });
    return { ...(await home({}, context)), savedId: control.id };
  }),
);

resolver.define(
  'deleteControl',
  guard(async (payload, context) => {
    await removeControl(payload.id);
    return home({}, context);
  }),
);

resolver.define(
  'linkEvidence',
  guard(async (payload, context) => {
    const issueKey = payload.issueKey ?? (sourceOf(context) === 'panel' ? context?.extension?.issue?.key : undefined);
    const result = await linkEvidence({
      control: payload.controlId,
      issueKey,
      url: payload.url,
      title: payload.title,
      evidenceDate: payload.evidenceDate,
      note: payload.note,
      actor: await actorOf(context),
    });
    if (sourceOf(context) === 'panel') return { ...(await workItemEvidence({ issueKey })), added: result.added };
    return { ...(await home({}, context)), added: result.added };
  }),
);

resolver.define(
  'unlinkEvidence',
  guard(async (payload, context) => {
    await unlinkEvidence({ controlId: payload.controlId, evidenceId: payload.evidenceId, actor: await actorOf(context) });
    if (sourceOf(context) === 'panel') return workItemEvidence({ issueKey: context?.extension?.issue?.key });
    return home({}, context);
  }),
);

resolver.define(
  'runTest',
  guard(async (payload, context) => {
    await runControlTest({
      control: payload.controlId,
      sampleSize: payload.sampleSize,
      seed: payload.seed,
      actor: await actorOf(context),
      cloudId: context?.cloudId,
    });
    return home({}, context);
  }),
);

resolver.define(
  'collect',
  guard(async (payload, context) => {
    const result = await collectEvidence({ asApp: false, only: payload.controlId ?? null });
    return { ...(await home({}, context)), collected: result };
  }),
);

resolver.define(
  'candidates',
  guard(async (payload) => {
    const { candidates, jql } = await findEvidenceCandidates({ control: payload.controlId });
    return { candidates, jql };
  }),
);

/** Auditor packet: Markdown for one control, or the CSV evidence index for the register. */
resolver.define(
  'packet',
  guard(async (payload) => {
    const framework = normalizeFramework(payload.framework);
    const { view, settings } = await getRegister({ framework });
    const baseUrl = (await getBaseUrl()) ?? '';
    if (payload.controlId) {
      const row = view.rows.find((r) => r.control.id === payload.controlId);
      if (!row) throw new FieldworkError('That control no longer exists.');
      return { markdown: renderPacket({ control: row.control, assessment: row, period: settings.period, settings }, { baseUrl }) };
    }
    return { csv: evidenceIndexCsv(view.rows, settings.period, baseUrl) };
  }),
);

resolver.define(
  'syncGraph',
  guard(async (_payload, context) => {
    const settings = await getSettings();
    if (!(await canEdit(settings))) throw new FieldworkError('Only Jira administrators can sync to Teamwork Graph.');
    if (!settings.graphConnection?.id) {
      throw new FieldworkError('Teamwork Graph is not connected yet. A site admin creates the connection in Atlassian Administration: Apps, Connected apps, Fieldwork, Connections.');
    }
    const result = await syncGraph(await listControls(), settings);
    return { ...(await home({}, context)), synced: result };
  }),
);

/** The work item panel. */
resolver.define(
  'issue',
  guard(async (_payload, context) => {
    const data = await workItemEvidence({ issueKey: context?.extension?.issue?.key });
    const settings = await getSettings();
    return { ...data, canEdit: await canEdit(settings), today: todayIso() };
  }),
);

export const handler = resolver.getDefinitions();
