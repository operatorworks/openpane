import { assertNoServiceDependency } from './library-boundaries.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { generateKeyPairSync, sign } from 'node:crypto';
import { BUILTIN_HOME } from '@openpane/core';
import { revisionSigningBytes, sha256 } from '@openpane/shell';
import { createExperienceBundle } from '@openpane/shell/experience';

export async function verifyReactConsumer({ consumer, root, entryCount }) {
  writeFileSync(join(consumer, 'ssr-consumer.mjs'), `
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConversationView, CONVERSATION_FEATURES } from '@openpane/react';
import { ConversationView as FocusedView } from '@openpane/react/application/ConversationView';
const scope = { hostId: 'fixture', conversationId: 'ssr' };
const snapshot = { draft: '', outbox: [], submitting: [], connection: { kind: 'connected' }, document: { receipts: {}, decisions: {}, domain: { messages: [{ messageId: 'message', revision: 1, role: 'assistant', text: 'SSR &copy; fixture', complete: true }], currentRun: null } } };
const active = { scope, viewId: 'ssr', store: { getSnapshot() { return snapshot; }, subscribe() { return () => {}; } }, agent: { label: 'Fixture', commands: ['send'], availability: { kind: 'ready' }, imageInput: { kind: 'unsupported', reason: 'No images' } } };
const actions = { capabilities: Object.fromEntries(CONVERSATION_FEATURES.map(feature => [feature, { kind: 'available', value: true }])), commands: {}, presentation: { assistant: 'Assistant', placeholder: 'Message', live: false } };
for (const View of [ConversationView, FocusedView]) {
  const html = renderToStaticMarkup(React.createElement(View, { active, actions, enabled: true, storageFailure: '' }));
  assert.match(html, /Your conversation/);
  assert.match(html, /SSR © fixture/);
}
console.log('PASS: packed root and ConversationView server render without DOM globals using a PNG loader.');
`);
  await build({ absWorkingDir: consumer, entryPoints: ['ssr-consumer.mjs'], outfile: 'ssr-bundle.mjs', bundle: true,
    platform: 'node', format: 'esm', packages: 'bundle', external: ['react', 'react-dom', 'react-dom/server'], loader: { '.png': 'file' }, logLevel: 'silent' });
  console.log(execFileSync(process.execPath, ['ssr-bundle.mjs'], { cwd: consumer, encoding: 'utf8' }).trim());
  const selection = generateKeyPairSync('ed25519'), release = generateKeyPairSync('ed25519');
  const publicKey = pair => pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
  const css = '[data-openpane-part="main"] { border-top: 2px solid #000080; }';
  const bundle = createExperienceBundle({ schemaVersion: 2, id: 'packed-theme', label: 'Packed theme', theme: { mode: 'light', light: { colors: { canvas: '#d4d0c8', accent: '#000080' } }, dark: {}, density: 'compact' },
    presentation: { home: BUILTIN_HOME, navigation: 'rail', transcript: 'lines', chats: 'inline', chatWindow: { width: 600, height: 660, titlebar: 'native', title: 'conversation' } }, stylesheet: 'theme.css', assets: [{ name: 'theme.css', mimeType: 'text/css', bytes: Buffer.byteLength(css), sha256: sha256(css) }] }, css, []);
  const unsigned = { version: 1, installationId: 'fixture-host', profileId: 'fixture-profile', recoveryEpoch: 1, sequence: 1, shellArtifactHash: 'a'.repeat(64), experienceHash: bundle.digest,
    contractVersions: { core: 1, shell: 1, bridge: 1 }, signature: '0'.repeat(128) };
  const context = { revision: { ...unsigned, signature: sign(null, revisionSigningBytes(unsigned), selection.privateKey).toString('hex') }, cursor: { position: 1, deliveryGeneration: 1 } };
  writeFileSync(join(consumer, 'signed-fixture.json'), JSON.stringify({ policy: { installationId: unsigned.installationId, profileId: unsigned.profileId, releasePublicKey: publicKey(release), selectionPublicKey: publicKey(selection) }, bundle,
    snapshot: { version: 1, context, requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'packed-fixture', counter: 1 },
      selection: { revision: 1, deliveryGeneration: 1, selected: { kind: 'experience', digest: bundle.digest }, previousHealthy: { kind: 'builtin' } }, bundle: { manifest: bundle.manifest, digest: bundle.digest }, envelope: null, transitions: [], fault: null, display: null } }));
  writeFileSync(join(consumer, 'reference-consumer.jsx'), `import './all-entries.mjs';\n` + readFileSync(join(root, 'tests/library/reference-consumer.jsx'), 'utf8'));
  const built = await build({ absWorkingDir: consumer, entryPoints: ['reference-consumer.jsx'], outfile: 'consumer.js', bundle: true,
    loader: { '.png': 'file' }, platform: 'browser', format: 'esm', jsx: 'automatic', metafile: true, write: false, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' });
  for (const input of Object.keys(built.metafile.inputs)) {
    assertNoServiceDependency(input);
    assert(!/(?:node:|\/apps\/|\/packages\/)/iu.test(input), `Forbidden browser dependency: ${input}`);
  }
  const files = new Map(built.outputFiles.map(file => [file.path.split('/').at(-1), file.contents]));
  files.set('index.html', Buffer.from('<!doctype html><html lang="en"><meta charset="utf-8"><title>Packed reference consumer</title><link rel="stylesheet" href="consumer.css"><div id="root"></div><div id="host-isolation"><div class="composer"><textarea aria-label="Host composer"></textarea><div class="composer-footer"><span>Host hint</span></div></div><div class="outbox"><div class="action-row">Host outbox actions</div></div><p class="message">Host notice</p><div class="empty-state">Host empty</div><div class="application-alert">Host alert</div><p class="composer-note">Host note</p><div class="action-row">Host actions</div></div><script type="module" src="consumer.js"></script></html>'));
  const server = createServer((request, response) => {
    const pathname = request.url.split('?')[0];
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const body = files.get(name);
    response.writeHead(body ? 200 : 404, { 'Content-Type': name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : name.endsWith('.png') ? 'image/png' : 'text/html' }); response.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, colorScheme: 'light', reducedMotion: 'reduce' });
    await page.addInitScript(() => { Object.defineProperty(globalThis, 'crypto', { value: { randomUUID: () => '10000000-0000-4000-8000-' + Math.floor(Math.random() * 2 ** 48).toString(16).padStart(12, '0') } }); Object.defineProperty(navigator, 'serviceWorker', { value: undefined }); });
    const errors = [];
    page.on('console', message => { if (message.type() === 'error') console.log('Consumer console:', message.text()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => globalThis.packedConsumer?.controller.getSnapshot().host.kind === 'ready');
    assert.equal(await page.evaluate(() => globalThis.openpanePublicEntries.length), entryCount);
    await page.waitForFunction(() => document.querySelector('[aria-label="Workspace views"]'));
    await page.evaluate(() => globalThis.packedConsumer.theme());
    await page.waitForFunction(() => document.querySelector('[data-experience-phase="committed"]'));
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Home', exact: true }).click();
    assert.equal(await page.locator('.desktop-shell').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(212, 208, 200)');
    assert.equal(await page.locator('.desktop-shell').getAttribute('data-openpane-density'), 'compact');
    const proof = process.env.OPENPANE_LIBRARY_PROOF_DIR;
    if (proof) { mkdirSync(proof, { recursive: true }); await page.screenshot({ path: join(proof, 'packed-themed-home.png'), fullPage: true }); }
    await page.evaluate(() => globalThis.packedConsumer.open());
    await page.getByText('Packed conversation fixture', { exact: true }).last().waitFor();
    await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.id = 'openpane-isolation-probe';
      probe.setAttribute('data-openpane-part', 'main');
      probe.innerHTML = '<div class="outbox">Own outbox</div><p class="empty-state">Own empty</p><div class="application-alert">Own alert</div><p class="composer-note">Own note</p>';
      document.body.append(probe);
    });
    const isolation = await page.evaluate(() => ({
      hostOutboxPadding: getComputedStyle(document.querySelector('#host-isolation .outbox')).paddingTop,
      hostEmptyLineHeight: getComputedStyle(document.querySelector('#host-isolation .empty-state')).lineHeight,
      hostAlertPadding: getComputedStyle(document.querySelector('#host-isolation .application-alert')).paddingTop,
      hostNoteFont: getComputedStyle(document.querySelector('#host-isolation .composer-note')).fontSize,
      ownOutboxPadding: getComputedStyle(document.querySelector('#openpane-isolation-probe .outbox')).paddingTop,
      ownEmptyLineHeight: getComputedStyle(document.querySelector('#openpane-isolation-probe .empty-state')).lineHeight,
      ownAlertPadding: getComputedStyle(document.querySelector('#openpane-isolation-probe .application-alert')).paddingTop,
      ownNoteFont: getComputedStyle(document.querySelector('#openpane-isolation-probe .composer-note')).fontSize,
      hostComposer: getComputedStyle(document.querySelector('#host-isolation .composer')).display,
      hostTextarea: getComputedStyle(document.querySelector('#host-isolation .composer textarea')).resize,
      hostMessage: getComputedStyle(document.querySelector('#host-isolation .message')).fontSize,
      hostFooter: getComputedStyle(document.querySelector('#host-isolation .composer-footer')).display,
      hostHint: getComputedStyle(document.querySelector('#host-isolation .composer-footer span')).fontSize,
      hostOutboxActionRow: getComputedStyle(document.querySelector('#host-isolation .outbox .action-row')).display,
      openpaneActionRows: [...document.querySelectorAll('[data-openpane-part="action-row"]')].map(node => getComputedStyle(node).display),
      hostActionRow: getComputedStyle(document.querySelector('#host-isolation .action-row')).display,
      openpaneComposer: getComputedStyle(document.querySelector('[data-openpane-part="composer"]')).display,
    }));
    assert(isolation.openpaneActionRows.length > 0);
    assert(isolation.openpaneActionRows.every(display => display === 'flex'));
    delete isolation.openpaneActionRows;
    assert.deepEqual(isolation, { hostOutboxPadding: '0px', hostEmptyLineHeight: 'normal', hostAlertPadding: '0px', hostNoteFont: '16px', ownOutboxPadding: '20px', ownEmptyLineHeight: '25.6px', ownAlertPadding: '16px', ownNoteFont: '12px', hostFooter: 'block', hostHint: '16px', hostOutboxActionRow: 'block', hostComposer: 'block', hostTextarea: 'both', hostMessage: '16px', hostActionRow: 'block', openpaneComposer: 'grid' });
    await page.locator('#openpane-isolation-probe').evaluate(node => node.remove());
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Packed composer submission');
    if (proof) await page.locator('[data-openpane-part="composer"]').screenshot({ path: join(proof, 'packed-composer.png') });
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForFunction(() => globalThis.packedConsumer.submissions === 1);
    await page.getByText('Packed composer submission', { exact: true }).last().waitFor();
    await page.getByText('Packed A2UI surface', { exact: true }).waitFor();
    const image = page.getByRole('img', { name: 'Catalog mark', exact: true });
    await image.waitFor();
    assert.equal(await image.evaluate(async node => { await node.decode(); return node.naturalWidth; }), 32, 'catalog image decodes in the packed consumer');
    if (proof) {
      await page.screenshot({ path: join(proof, 'packed-conversation.png'), fullPage: true });
      await page.locator('.a2ui-surface').screenshot({ path: join(proof, 'packed-a2ui-surface.png') });
    }
    await page.getByRole('button', { name: 'Fixture surface action', exact: true }).click();
    await page.waitForFunction(() => globalThis.packedConsumer.actions === 1);
    await page.evaluate(() => globalThis.packedConsumer.childWindow());
    await page.getByText('Chat customization from packed exports', { exact: true }).waitFor();
    await page.getByText('Injected packed agent control', { exact: true }).waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), 'Draft survives child composition');
    assert.equal(await page.evaluate(() => globalThis.packedConsumer.submissions), 1);
    await page.evaluate(() => globalThis.packedConsumer.draft('a'));
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('A pending write');
    await page.waitForFunction(() => globalThis.packedConsumer.pendingEdit);
    await page.evaluate(() => globalThis.packedConsumer.draft('b'));
    await page.waitForFunction(() => document.querySelector('textarea')?.value === 'B original draft');
    await page.evaluate(async () => { globalThis.packedConsumer.finishDraft(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), 'B original draft');
    await page.evaluate(() => globalThis.packedConsumer.renderSurface('first-surface', 2, 'First surface content'));
    await page.getByText('First surface content', { exact: true }).waitFor();
    await page.evaluate(() => globalThis.packedConsumer.renderSurface('second-surface', 1, 'Second surface content'));
    await page.getByText('Second surface content', { exact: true }).waitFor();
    assert.equal(await page.getByText('First surface content', { exact: true }).count(), 0);
    await page.evaluate(() => globalThis.packedConsumer.picker());
    const picker = page.getByRole('combobox', { name: 'Agent', exact: true });
    await picker.waitFor({ state: 'visible' });
    const pickerLabel = await picker.evaluate(node => { const label = node.closest('label'); return { width: label.clientWidth, clip: getComputedStyle(label).clipPath }; });
    assert(pickerLabel.width > 1 && pickerLabel.clip === 'none', JSON.stringify(pickerLabel));
    await picker.selectOption('second-agent');
    assert.equal(await page.evaluate(() => globalThis.packedConsumer.selectedAgent), 'second-agent');
    await page.evaluate(() => globalThis.packedConsumer.lifecycle('a'));
    await page.waitForFunction(() => globalThis.packedConsumer.lifetimes().a?.starts > 0);
    assert.equal(await page.evaluate(() => globalThis.packedConsumer.lifetimes().a.closes), 0);
    await page.evaluate(() => globalThis.packedConsumer.lifecycle('b'));
    await page.waitForFunction(() => globalThis.packedConsumer.lifetimes().a.closes === 1);
    assert.equal(await page.evaluate(() => globalThis.packedConsumer.lifetimes().b.closes), 0);
    await page.evaluate(() => globalThis.packedConsumer.deniedDisplay());
    assert.equal(await page.getByRole('region', { name: 'Conversation surfaces', exact: true }).count(), 0);
    await page.getByText('Fixture message sending unavailable', { exact: true }).waitFor();
    assert(await page.getByRole('button', { name: 'Send', exact: true }).isDisabled());
    assert.equal(await page.locator('.a2ui-surface').count(), 0);
    await page.evaluate(() => globalThis.packedConsumer.open()); // Probes follow the replacement controller.
    await page.evaluate(() => globalThis.packedConsumer.unmount());
    await page.waitForFunction(() => globalThis.packedConsumer.lifetimes().b.closes === 1);
    assert.deepEqual(errors, []);
    console.log('PASS: packed controller opens a conversation, persists/submits its composer once, renders A2UI and applies the Home theme in Chromium; source denial, store/surface replacement, picker visibility and runtime lifecycle checks pass.');
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
}
