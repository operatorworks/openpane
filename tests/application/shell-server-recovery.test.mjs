import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { startBrowserHost } from '../../apps/host/build/tsc/server.js';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { connected, draft, wait, root } from './browser-support.mjs';
import { surfacePublisher } from './a2ui-test-support.mjs';
import { create } from '../a2ui/transport-fixture.mjs';
import { png } from '../host/image-fixtures.mjs';
import { experienceBundle, waitExperience } from './experience-test-support.mjs';

// This is a real local listener. A private overlay listener requires separate
// provisioning; accepting an arbitrary origin here would weaken host admission.
test('integrated H5 retains two-context drafts, attachment, IME and action ownership across older SQL restore', { timeout: 120000 }, async t => {
  if (process.env.OPENPANE_TEST_ORIGIN) throw new Error('Overlay origin requires a separately provisioned listener; local integration cannot qualify it');
  const directory = await mkdtemp(join(tmpdir(), 'shell-live-recovery-'));
  let host, browser;
  t.after(async () => { await browser?.close(); await host?.close(); await rm(directory, { recursive: true, force: true }); });
  const implementation = join(directory, 'fixture.mjs'), executable = join(directory, 'fixture-agent'), log = join(directory, 'commands.jsonl');
  const code = (await readFile(join(root, 'tests/host/fixtures/codex-agent.mjs'), 'utf8'))
    .replace("displayName: 'GPT-9.2-Sol', hidden: false, isDefault: false", "displayName: 'GPT-9.2-Sol', hidden: false, isDefault: true")
    .replace("displayName: 'GPT-9.1-Astra', hidden: false, isDefault: true", "displayName: 'GPT-9.1-Astra', hidden: false, isDefault: false");
  await writeFile(implementation, code);
  await writeFile(executable, `#!${process.execPath}\nif (process.argv[2] === '--version') console.log('codex-cli 0.167.2'); else { process.argv = [process.execPath, 'fixture', ${JSON.stringify(log)}, 'images']; await import(${JSON.stringify(implementation)}); }\n`, { mode: 0o700 });
  const start = async (port = 0) => host = await startBrowserHost({ directory, port, hostArtifactDirectory: join(root, 'apps/host/dist'),
    assetsDirectory: join(root, 'apps/desktop/web-dist-browser'), agentStartup: { kind: 'provider', provider: { kind: 'codex', cwd: directory, executable } } });
  await start();
  const origin = host.origin, port = Number(new URL(origin).port), socket = join(directory, 'ui.sock');
  const cli = async (...args) => JSON.parse((await promisify(execFile)(process.execPath, [join(root, 'apps/host/dist/main.js'), 'ui', '--data-dir', directory, ...args])).stdout);
  const initial = await cli('context');
  assert.equal((await cli('experience', 'schema')).manifest.properties.schemaVersion.const, 2);
  assert.equal((await cli('display', 'schema')).version, '1.0');
  browser = await chromium.launch();
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  for (const context of contexts) await context.addInitScript(() => {
    Object.defineProperty(crypto, 'subtle', { value: undefined });
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
  });
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  const operations = [], mainStates = [];
  for (const page of pages) {
    page.setDefaultTimeout(15000);
    page.on('request', request => { if (page === pages[0] && request.url().endsWith('/api/ui/v1') && request.method() === 'POST') { const value = request.postDataJSON(); if (value.op === 'state') mainStates.push(value); } });
    page.on('request', request => { if (request.url().endsWith('/api/v1') && request.method() === 'POST') operations.push(request.postDataJSON()); });
    await page.goto(origin + '/browser.html');
    await page.getByRole('button', { name: 'New conversation', exact: true }).click(); await connected(page);
  }
  const [page, other, hidden] = pages;
  await draft(page, 'Retained main draft'); await draft(other, 'Retained independent draft');
  const editor = page.getByRole('textbox', { name: 'Message', exact: true }); let original = await editor.elementHandle();
  const publisher = await surfacePublisher({ ...host, directory }, page); await publisher.publish(0, [create('retained-control', 'Retained control')]);
  const region = page.getByRole('region', { name: 'Conversation surfaces' });
  await region.getByText('Retained control', { exact: true }).waitFor();
  // Capture UI SQL before the action. Conversation receipts and the external
  // admission journal will remain newer than this snapshot after restore.
  await host.close(); const snapshot = join(directory, 'older-ui.sqlite'); await copyFile(join(directory, 'ui.sqlite'), snapshot); await start(port);
  for (const current of pages) { await current.reload(); await connected(current); }
  original = await editor.elementHandle();
  const surfaceField = region.getByRole('textbox', { name: 'Name', exact: true });
  await surfaceField.fill('One retained action'); await region.getByRole('button', { name: 'Submit', exact: true }).click();
  const actionCount = () => operations.filter(value => value.op === 'a2ui-action').length;
  await wait(() => actionCount() === 1, 'one action transport request');
  await page.getByLabel('Image file').setInputFiles({ name: 'retained.png', mimeType: 'image/png', buffer: png() });
  await page.getByLabel('Attached image').getByRole('status').filter({ hasText: 'Ready' }).waitFor();

  await hidden.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await new Promise(resolve => setTimeout(resolve, 500));
  let authority = await requestUi(socket, { op: 'context' });
  const first = experienceBundle({ id: 'integration-one', css: '[data-openpane-part="composer"] { border-width: 3px; }' });
  const apply = async bundle => {
    authority = await requestUi(socket, { op: 'context' }); const requestId = `${authority.requestEpoch}:${randomUUID()}`;
    return { authority: authority.context, requestId, result: await requestUi(socket, { op: 'apply', authority: authority.context, requestId, expectedRevision: authority.revision, bundle }) };
  };
  await editor.focus(); await editor.evaluate(node => node.setSelectionRange(4, 4)); await editor.dispatchEvent('compositionstart', { data: 'あ' });
  const selected = await apply(first);
  assert.equal(selected.result.receipt.participants.length, 3);
  const successor = await apply(experienceBundle({ id: 'integration-two', css: '[data-openpane-part="composer"] { border-width: 4px; }' }));
  await editor.dispatchEvent('compositionend', { data: 'あ' });
  await wait(async () => (await requestUi(socket, { op: 'status', authority: successor.authority, requestId: successor.requestId })).receipt.participants.filter(item => item.visual.kind === 'rendered').length === 2, 'visible contexts paint, hidden context remains pending');
  assert.equal((await requestUi(socket, { op: 'status', authority: successor.authority, requestId: successor.requestId })).outcome, 'pending');
  await hidden.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await waitExperience(socket, successor.requestId, 'all-rendered', successor.authority);
  assert.equal(await editor.evaluate((node, before) => node === before, original), true);
  assert.equal(await editor.inputValue(), 'Retained main draft');
  await page.getByLabel('Attached image').getByRole('status').filter({ hasText: 'Ready' }).waitFor();
  const old = await requestUi(socket, { op: 'context' });
  await host.close();
  await cli('maintenance', 'restore', '--snapshot', snapshot, '--restore-id', randomUUID());
  await start(port);
  const restored = await requestUi(socket, { op: 'context' });
  assert.equal(restored.profileId, initial.profileId);
  assert.equal(restored.context.revision.recoveryEpoch, old.context.revision.recoveryEpoch + 1);
  assert.ok(restored.revision < old.revision);
  await assert.rejects(requestUi(socket, { op: 'status', authority: successor.authority, requestId: successor.requestId }));
  await wait(() => page.locator('.experience-content').getAttribute('data-openpane-experience').then(value => value === null), 'authoritative E+1 builtin snapshot');
  assert.equal(await editor.inputValue(), 'Retained main draft');
  assert.equal(await other.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), 'Retained independent draft');
  assert.equal(await editor.evaluate((node, before) => node === before, original), true);
  await page.getByLabel('Attached image').getByRole('status').filter({ hasText: 'Ready' }).waitFor();
  await region.getByText('Retained control', { exact: true }).waitFor();
  assert.equal(operations.filter(value => value.op === 'submit').length, 0, 'draft and attachment never submit during recovery');
  assert.equal(actionCount(), 1, 'restore never redispatches the action transport');
  const originalAction = operations.find(value => value.op === 'a2ui-action');
  const sendAction = action => page.evaluate(async action => (await fetch('/api/v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) })).json(), action);
  assert.equal((await sendAction(originalAction)).ok, false, 'old epoch action cannot regain admission');
  await wait(() => mainStates.some(value => value.display?.identity.recoveryEpoch === restored.context.revision.recoveryEpoch), 'new epoch display subscription');
  const currentState = mainStates.findLast(value => value.display?.identity.recoveryEpoch === restored.context.revision.recoveryEpoch);
  const requestId = randomUUID();
  const replay = await sendAction({ ...originalAction, requestId, windowId: currentState.context.documentIncarnation, subscriptionId: currentState.display.subscriptionId,
    identity: { ...originalAction.identity, recoveryEpoch: restored.context.revision.recoveryEpoch, operationId: `${restored.requestEpoch}:${requestId}`, actionId: requestId } });
  assert.equal(replay.ok, true, JSON.stringify(replay));
  assert.equal(replay.value.kind, 'prior', 'fresh transport identity reconciles the original retained control');
  const providerCalls = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(providerCalls.filter(value => value.direction === 'in' && value.method === 'turn/start').length, 1, 'one original command dispatch across older UI SQL restore');
});
