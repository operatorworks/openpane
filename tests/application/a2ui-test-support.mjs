import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { create, update } from '../a2ui/transport-fixture.mjs';

export async function qualifySurfaceUpdate(host, page) {
  const socket = join(host.directory, 'ui.sock'), { requestEpoch } = await requestUi(socket, { op: 'context' });
  const scope = { hostId: host.hostId, conversationId: await page.locator('.conversation-panel:visible .scope-label').textContent() };
  const publish = (expectedRevision, operations) => requestUi(socket, { op: 'display-publish', scope,
    publicationId: `${requestEpoch}:${randomUUID()}`, expectedRevision, operations });
  await publish(0, [create('extension-chat', 'Agent surface')]);
  const region = page.getByRole('region', { name: 'Conversation surfaces' });
  await region.getByText('Agent surface', { exact: true }).waitFor();
  const field = region.getByRole('textbox', { name: 'Name' });
  await field.fill('Draft in the surface');
  const editor = page.locator('.conversation-panel:visible #message'), original = await editor.elementHandle();
  await publish(1, [update('extension-chat', '/title', 'Updated surface')]);
  await region.getByText('Updated surface', { exact: true }).waitFor();
  assert.equal(await region.locator('[data-a2ui-surface]').count(), 1);
  assert.equal(await field.inputValue(), 'Draft in the surface');
  assert.equal(await editor.evaluate((node, previous) => node === previous, original), true);
}
