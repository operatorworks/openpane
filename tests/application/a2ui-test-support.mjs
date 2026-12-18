import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { create, update } from '../a2ui/transport-fixture.mjs';

export async function surfacePublisher(host, page) {
  const socket = join(host.directory, 'ui.sock'), { requestEpoch, context } = await requestUi(socket, { op: 'context' });
  const scope = { hostId: host.hostId, conversationId: await page.locator('.conversation-panel:visible .scope-label').textContent() };
  const request = fields => requestUi(socket, { authority: context, scope, publicationId: `${requestEpoch}:${randomUUID()}`, ...fields });
  return {
    scope,
    publish: (expectedRevision, operations) => request({ op: 'display-publish', expectedRevision, operations }),
    remove: (surfaceId, expectedRevision) => request({ op: 'display-remove', surfaceId, expectedRevision }),
  };
}

export async function qualifySurfaceUpdate(host, page) {
  const { publish } = await surfacePublisher(host, page);
  await publish(0, [create('extension-chat', 'Agent surface')]);
  const region = page.getByRole('region', { name: 'Conversation surfaces' });
  await region.getByText('Agent surface', { exact: true }).waitFor();
  const field = region.getByRole('textbox', { name: 'Name' });
  await field.fill('Draft in the surface');
  const editor = page.locator('.conversation-panel:visible textarea:is([aria-label=Conversation] textarea)'), original = await editor.elementHandle();
  await publish(1, [update('extension-chat', '/title', 'Updated surface')]);
  await region.getByText('Updated surface', { exact: true }).waitFor();
  assert.equal(await region.locator('[data-a2ui-surface]').count(), 1);
  assert.equal(await field.inputValue(), 'Draft in the surface');
  assert.equal(await editor.evaluate((node, previous) => node === previous, original), true);
}
