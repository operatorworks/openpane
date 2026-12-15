import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { test } from 'node:test';
import { readExperienceDirectory } from '../../apps/host/build/tsc/experience-bundle.js';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { connected, draft, fixture, root, wait } from './browser-support.mjs';
import { surfacePublisher } from './a2ui-test-support.mjs';
import { create, update } from '../a2ui/transport-fixture.mjs';
import { waitExperience } from './experience-test-support.mjs';

test('AIM and Messenger restyle Home and CSS while a live A2UI card and action revision survive', { timeout: 90000 }, async t => {
  const host = await fixture(t), page = await host.page(), socket = join(host.directory, 'ui.sock');
  await page.getByRole('button', { name: 'New recorded conversation', exact: true }).click();
  await connected(page); await draft(page, 'Keep this existing draft');
  const editor = page.getByRole('textbox', { name: 'Message', exact: true });
  let original = await editor.elementHandle();
  const { publish, scope } = await surfacePublisher(host, page);
  await publish(0, [create('coexist', 'Existing A2UI card')]);
  const region = page.getByRole('region', { name: 'Conversation surfaces' });
  await region.getByText('Existing A2UI card', { exact: true }).waitFor();
  await region.getByRole('textbox', { name: 'Name', exact: true }).fill('Keep this card input');
  await region.getByRole('button', { name: 'Submit', exact: true }).press('Enter');
  const actions = async () => (await host.entries()).filter(entry => JSON.stringify(entry).includes('Keep this card input')).length;
  await wait(async () => await actions() === 1, 'one surface action admitted before restyle');
  const context = await requestUi(socket, { op: 'context' }), id = () => `${context.requestEpoch}:${randomUUID()}`;
  const selected = async () => requestUi(socket, { op: 'context' });
  const completed = requestId => waitExperience(socket, requestId, 'all-rendered', context.context);
  const card = async () => {
    await region.getByText('Existing A2UI card', { exact: true }).waitFor();
    assert.equal(await region.getByRole('textbox', { name: 'Name', exact: true }).inputValue(), 'Keep this card input');
    assert.equal(await editor.inputValue(), 'Keep this existing draft');
    assert.equal(await editor.evaluate((node, prior) => node === prior, original), true);
    const observed = await requestUi(socket, { op: 'context' });
    const result = await requestUi(socket, { op: 'display-list', authority: observed.context, subscription: { identity: { installationId: observed.hostId, profileId: observed.profileId, recoveryEpoch: observed.context.revision.recoveryEpoch }, scope, subscriptionId: randomUUID(), cursor: null } });
    assert.equal(result.publications[0].revision, 1);
    assert.equal(await actions(), 1, 'restyling preserves the admitted action fence');
  };
  const baseline = await page.locator('.desktop-shell').evaluate(node => getComputedStyle(node).fontFamily);
  const appearances = [];
  for (const example of ['aim-classic', 'messenger-2002']) {
    const bundle = await readExperienceDirectory(join(root, 'examples/experiences', example)); appearances.push(bundle);
    const request = { op: 'apply', authority: context.context, requestId: id(), expectedRevision: (await selected()).revision, bundle };
    await requestUi(socket, request); await completed(request.requestId);
    await wait(() => page.locator('.experience-content').getAttribute('data-openpane-experience').then(value => value === bundle.digest), example);
    assert.notEqual(await page.locator('.desktop-shell').evaluate(node => getComputedStyle(node).fontFamily), baseline);
    await card();
    assert.equal(await page.locator('[data-openpane-part="page-rail"]').evaluate(node => getComputedStyle(node).borderRightWidth), '2px', 'authored stylesheet changes the builtin one-pixel rail');
    const nav = page.getByRole('navigation', { name: 'Workspace views' });
    await nav.getByRole('button', { name: 'Home', exact: true }).click();
    await page.locator('[data-home-destination="home"]').waitFor();
    assert.deepEqual(await page.locator('[data-home-destination="home"] [data-home-pane]:not([hidden])').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-home-pane'))), bundle.manifest.presentation.home.kind === 'stack' ? bundle.manifest.presentation.home.panes : [...bundle.manifest.presentation.home.primary, ...bundle.manifest.presentation.home.secondary]);
    await nav.getByRole('button', { name: 'Chats', exact: true }).click();
    await card();
    const refreshed = { op: 'refresh', authority: context.context, requestId: id(), expectedRevision: (await selected()).revision };
    await requestUi(socket, refreshed); await completed(refreshed.requestId); await card();
  }
  // Hostile surface properties cannot enter the experience domain, even under an authored appearance.
  for (const fields of [{ style: 'body { color:red }' }, { presentation: { chats: 'separate' } }, { theme: { mode: 'dark' } }, { shell: 'alert(1)' }]) {
    const operation = create('hostile'); Object.assign(operation.createSurface, fields);
    await assert.rejects(publish(0, [operation]));
    assert.equal((await selected()).selection.selected.digest, appearances[1].digest);
  }
  await host.stop(); await host.start(Number(new URL(host.origin).port));
  await page.reload(); await connected(page);
  original = await editor.elementHandle();
  await region.getByText('Existing A2UI card', { exact: true }).waitFor();
  assert.equal(await region.getByRole('textbox', { name: 'Name', exact: true }).inputValue(), 'Original', 'reload restores the published data model');
  await region.getByRole('textbox', { name: 'Name', exact: true }).fill('Keep this card input');
  await card();
  const retried = page.waitForResponse(response => response.url().endsWith('/api/v1') && response.request().postDataJSON()?.op === 'a2ui-action');
  await region.getByRole('button', { name: 'Submit', exact: true }).press('Enter'); await retried;
  assert.equal(await actions(), 1, 'replaying the pre-restyle action after restart cannot execute twice');
  assert.equal((await selected()).selection.selected.digest, appearances[1].digest);
  const recovery = await selected(), restore = { op: 'restore', authority: context.context, requestId: `recovery:${recovery.recoveryGeneration}:${randomUUID()}`, expectedRevision: recovery.revision, expectedRecoveryGeneration: recovery.recoveryGeneration };
  await requestUi(socket, restore); await completed(restore.requestId); await card();
  assert.equal(await page.locator('.experience-content').getAttribute('data-openpane-experience'), null);
  assert.equal(await page.locator('.desktop-shell').evaluate(node => getComputedStyle(node).fontFamily), baseline);
  const prune = { op: 'prune', authority: context.context, requestId: id(), keep: 0 };
  const reclaimed = await requestUi(socket, prune);
  assert.ok(reclaimed.removed.includes(appearances[0].digest), 'unreferenced AIM bytes are reclaimed');
  assert.ok(!reclaimed.removed.includes(appearances[1].digest), 'the previous healthy Messenger appearance stays available');
  assert.deepEqual(await requestUi(socket, prune), reclaimed); await card();
  // The same card remains revisable by its independent revision after every appearance operation.
  assert.equal((await publish(1, [update('coexist', '/title', 'Revised after restyle')])).revision, 2);
  await region.getByText('Revised after restyle', { exact: true }).waitFor();
});
