import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { canonicalJson } from '@openpane/contracts';
import { createExperienceBundle, sha256 } from '../../apps/host/build/tsc/experience-bundle.js';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { connected, draft, fixture } from './browser-support.mjs';

test('archived declarative selection opens the builtin workspace and retains the original bytes and draft', async t => {
  const host = await fixture(t), page = await host.page();
  await page.getByRole('button', { name: 'New recorded conversation' }).click();
  await connected(page);
  await draft(page, 'Keep this existing draft');
  const css = '[data-openpane-part="composer"] { color: #123456; }';
  const archived = createExperienceBundle({
    schemaVersion: 2, id: 'archived', label: 'Archived appearance',
    theme: { density: 'compact', mode: 'dark', light: {}, dark: {} },
    presentation: { home: { kind: 'stack', panes: ['agents'] }, transcript: 'lines', navigation: 'pages',
      chats: 'inline', chatWindow: { width: 720, height: 640, titlebar: 'native', title: 'conversation' } },
    stylesheet: 'style.css', assets: [{ name: 'style.css', mimeType: 'text/css', bytes: Buffer.byteLength(css), sha256: sha256(css) }],
  }, css, []);
  const encoded = canonicalJson(archived);
  const socket = join(host.directory, 'ui.sock');
  const previous = await requestUi(socket, { op: 'context' });
  await host.stop();
  const file = join(host.directory, 'ui.sqlite');
  const db = new DatabaseSync(file);
  try {
    const { value } = db.prepare('SELECT value FROM ui_state WHERE id=1').get();
    const state = JSON.parse(value);
    const selected = { kind: 'experience', digest: archived.digest };
    state.selection.selected = selected;
    state.selection.previousHealthy = selected;
    state.healthy = selected;
    db.prepare('UPDATE ui_state SET value=? WHERE id=1').run(canonicalJson(state));
    db.prepare('INSERT INTO ui_bundles VALUES (?,?,?,?)').run(archived.digest, encoded, Buffer.byteLength(encoded), Date.now());
  } finally { db.close(); }
  const requests = [];
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/ui-assets/')) requests.push(request.url()); });
  await host.start(Number(new URL(host.origin).port));
  await page.reload();
  await connected(page);
  assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), 'Keep this existing draft');
  assert.equal(await page.locator('.experience-content').getAttribute('data-openpane-experience'), null);
  const composer = page.locator('[data-openpane-part="composer"]');
  assert.notEqual(await composer.evaluate(element => getComputedStyle(element).color), 'rgb(18, 52, 86)');
  assert.deepEqual(requests, []);
  const restored = await requestUi(socket, { op: 'context' });
  assert.equal(restored.selection.selected.kind, 'builtin');
  assert.equal(restored.selection.previousHealthy.kind, 'builtin');
  assert.equal(restored.revision, previous.revision + 1);
  assert.match(restored.fault, /retired declarative experience/);
  const retained = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(retained.prepare('SELECT value FROM ui_bundles WHERE digest=?').get(archived.digest).value, encoded);
    const state = JSON.parse(retained.prepare('SELECT value FROM ui_state WHERE id=1').get().value);
    assert.equal(state.healthy.kind, 'builtin');
  } finally { retained.close(); }
  await page.locator('[data-home-destination="chats"]').waitFor();
});
