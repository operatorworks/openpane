import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fixture, connected, draft, wait } from '../application/browser-support.mjs';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { createTrustedLoader } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { experienceBundle } from '../application/experience-test-support.mjs';

test('real host serves public bootstrap and canonical bundles with signed selection over socket and HTTP', async t => {
  const host = await fixture(t), socket = join(host.directory, 'ui.sock');
  const bootstrap = await fetch(`${host.origin}/ui-bootstrap`);
  assert.equal(bootstrap.status, 200);
  assert.equal(bootstrap.headers.get('cache-control'), 'no-store');
  const loader = createTrustedLoader({ ...await bootstrap.json(), parseExperienceBundle });
  const context = await requestUi(socket, { op: 'context' });
  loader.context(context.context);
  const bundle = experienceBundle({ id: 'public-service', label: 'Public service', css: '[data-openpane-part="composer"] { border: 2px solid #3355aa; }' });
  const applied = await requestUi(socket, { op: 'apply', authority: context.context, requestId: `${context.requestEpoch}:${randomUUID()}`, expectedRevision: context.revision, bundle });
  loader.context(applied.context);
  assert.equal(applied.context.revision.experienceHash, bundle.digest);
  const response = await fetch(`${host.origin}/ui-bundles/${bundle.digest}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(loader.experience(applied.context.revision, await response.json()).bundle, bundle);
  const rejected = await fetch(`${host.origin}/ui-bootstrap`, { headers: { Origin: 'null' } });
  assert.equal(rejected.status, 400);
});

test('real app verifies canonical resources, records actual paint and retains the unsent editor', { timeout: 45000 }, async t => {
  const host = await fixture(t), page = await host.page(), socket = join(host.directory, 'ui.sock');
  await page.getByRole('button', { name: 'New recorded conversation', exact: true }).click(); await connected(page);
  await draft(page, 'Retained draft');
  const editor = page.getByRole('textbox', { name: 'Message', exact: true });
  const original = await editor.elementHandle();
  const context = await requestUi(socket, { op: 'context' });
  const requestId = `${context.requestEpoch}:${randomUUID()}`;
  const applied = await requestUi(socket, { op: 'apply', authority: context.context, requestId, expectedRevision: context.revision,
    bundle: experienceBundle({ id: 'verified-paint', label: 'Verified paint', css: '[data-openpane-part="composer"] { border: 2px solid #3355aa; }' }) });
  await wait(async () => (await requestUi(socket, { op: 'status', authority: applied.context, requestId })).outcome === 'all-rendered', 'verified resource paint receipt');
  assert.equal(await editor.inputValue(), 'Retained draft');
  assert.equal(await editor.evaluate((node, saved) => node === saved, original), true);
  assert.equal(await page.locator('.composer').evaluate(node => getComputedStyle(node).borderTopColor), 'rgb(51, 85, 170)');
  assert.equal((await host.entries()).filter(entry => entry.command?.body?.kind === 'send').length, 0);
});
