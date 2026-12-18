import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sha256 } from '@openpane/shell';
import { createExperienceBundle } from '@openpane/shell/experience';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { wait } from './browser-support.mjs';

export function experienceBundle({ id = 'test-experience', label = id, css = null, home = { kind: 'stack', panes: ['conversations', 'conversation'] }, theme = {}, presentation = {} } = {}) {
  return createExperienceBundle({ schemaVersion: 2, id, label,
    theme: { density: 'comfortable', mode: 'system', light: {}, dark: {}, ...theme },
    presentation: { home, transcript: 'bubbles', navigation: 'rail', chats: 'inline', chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' }, ...presentation },
    stylesheet: css === null ? null : 'style.css', assets: css === null ? [] : [{ name: 'style.css', mimeType: 'text/css', bytes: Buffer.byteLength(css), sha256: sha256(css) }] }, css, []);
}
const originatingContexts = new Map();
export async function applyExperience(socket, bundle) {
  const context = await requestUi(socket, { op: 'context' });
  const requestId = `${context.requestEpoch}:${randomUUID()}`;
  const result = await requestUi(socket, { op: 'apply', authority: context.context, requestId, expectedRevision: context.revision, bundle });
  originatingContexts.set(requestId, context.context);
  return result;
}
export async function waitExperience(socket, requestId, expected, authority = originatingContexts.get(requestId)) {
  let status;
  await wait(async () => { status = await requestUi(socket, { op: 'status', authority, requestId }); return status.outcome !== 'pending'; }, `experience ${requestId}`);
  if (expected !== undefined) assert.equal(status.outcome, expected, JSON.stringify(status));
  return status;
}
