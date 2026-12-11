import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { A2UI_CATALOG_ID, decodeA2uiBatch } from '@openpane/contracts/a2ui';
import { a2uiCatalog } from '../../apps/desktop/dist/application/a2ui/catalog.js';
import { SurfaceContent } from '../../apps/desktop/dist/application/a2ui/SurfaceContent.js';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { fixture, connected, wait } from './browser-support.mjs';
import { fixtureCheckpoints, fixturePage, fixtures } from '../a2ui/browser-harness.mjs';
import { create, update } from '../a2ui/transport-fixture.mjs';

test('portable and SDK catalog validators agree on Button action payloads', () => {
  const sdk = a2uiCatalog.components.get('Button').schema;
  const submit = { name: 'submit', context: { value: { '@path': '/form/name' } } };
  for (const [event, accepted] of [
    [submit, true],
    [{ ...submit, context: {} }, false],
    [{ ...submit, context: { ...submit.context, extra: 'value' } }, false],
    [{ ...submit, context: { value: { '@path': '/readonly/name' } } }, false],
    [{ name: 'select', context: { itemId: 'x'.repeat(64) } }, true],
    [{ name: 'select', context: { itemId: 'x'.repeat(65) } }, false],
  ]) {
    const props = { label: 'Action', action: { event } };
    const batch = [{ version: '1.0', createSurface: { surfaceId: 'survey', catalogId: A2UI_CATALOG_ID,
      components: [{ id: 'root', component: 'Button', ...props }] } }];
    assert.equal(sdk.safeParse(props).success, accepted, JSON.stringify(event));
    if (accepted) assert.doesNotThrow(() => decodeA2uiBatch(batch));
    else assert.throws(() => decodeA2uiBatch(batch));
  }
});

test('vendor React renderer handles every portable fixture and supports keyboard actions with accessible controls', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const harness = await fixturePage(browser);
  for (const fixture of fixtures) {
    const page = await fixturePage(browser);
    for (const checkpoint of fixtureCheckpoints(fixture)) {
      if (checkpoint.expect.error) continue;
      const region = await page.draw(checkpoint.publication);
      for (const text of checkpoint.expect.visible ?? []) await region.getByText(text, { exact: true }).waitFor();
      if (checkpoint.expect.kind === 'deleted') await region.getByText('Surface removed').waitFor();
      if (checkpoint.expect.kind === 'live' && checkpoint.expect.order.length === 0) await region.getByText('Waiting for surface content…').waitFor();
      for (const { role, name } of checkpoint.expect.accessibility ?? []) {
        await region.getByRole(role, name ? { name, exact: true } : {}).waitFor();
      }
      assert.equal(await region.getByText('Surface unavailable').count(), 0);
    }
    assert.deepEqual(page.requests, []);
    assert.deepEqual(page.errors, []);
    await page.context.close();
  }

  const [initial, update] = fixtureCheckpoints(fixtures[0]);
  const region = await harness.draw(initial.publication);
  const field = region.getByRole('textbox', { name: 'Search' });
  const submit = region.getByRole('button', { name: 'Submit', exact: true });
  const image = region.getByRole('img', { name: 'OpenPane mark' });
  await image.evaluate(node => node.decode());
  await field.fill('"'.repeat(2048));
  await submit.press('Enter');
  await region.getByRole('status').filter({ hasText: 'This interaction is too long' }).waitFor();
  assert.equal(await submit.isEnabled(), true);
  assert.deepEqual(await harness.page.evaluate(() => window.actions), []);
  await field.fill('Example input');
  await field.focus();
  const original = await field.elementHandle();
  await harness.draw(update.publication);
  assert.equal(await field.evaluate((element, old) => element === old && element === document.activeElement, original), true);
  assert.equal(await field.inputValue(), 'Example input');
  assert.ok((await field.boundingBox()).height >= 44);
  assert.ok((await submit.boundingBox()).height >= 44);
  assert.deepEqual(await harness.page.evaluate(() => window.actions), []);
  await submit.press('Enter');
  await wait(async () => (await harness.page.evaluate(() => window.actions)).length === 1, 'keyboard A2UI action');
  const [action] = await harness.page.evaluate(() => window.actions);
  assert.deepEqual({ componentId: action.componentId, revision: action.revision, value: action.value }, { componentId: 'submit', revision: 2, value: 'Example input' });
  assert.equal(await submit.isDisabled(), true);

  const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
  await harness.page.route('http://localhost/axe.js', route => route.fulfill({ contentType: 'text/javascript', path: axe }));
  await harness.page.addScriptTag({ url: 'http://localhost/axe.js' });
  const violations = await harness.page.evaluate(async () => (await window.axe.run()).violations.map(({ id }) => id));
  assert.deepEqual(violations, []);
  const invalid = { ...update.publication, revision: 3, event: { ...update.publication.event, content: { a2ui_operations: [{}] } } };
  await harness.draw(invalid);
  await region.getByText('Surface unavailable').waitFor();
  assert.equal(await submit.count(), 0);
  assert.equal(await region.getByRole('button', { name: 'Retry interaction' }).count(), 0);
  await harness.draw(update.publication);
  await region.getByText('Surface unavailable').waitFor();
  assert.equal(await submit.count(), 0);
  assert.deepEqual(harness.requests, []);
  assert.deepEqual(harness.errors, []);
});

test('renderer allows a corrected action after pre-admission refusal and keeps tombstones inert', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const harness = await fixturePage(browser);
  const checkpoints = fixtureCheckpoints(fixtures[0]);
  const { publication } = checkpoints[0];
  const deleted = checkpoints.find(checkpoint => checkpoint.expect.kind === 'deleted');
  const region = await harness.draw(publication);
  const field = region.getByRole('textbox', { name: 'Search' });
  const submit = region.getByRole('button', { name: 'Submit', exact: true });
  await harness.page.evaluate(() => window.refuseNextAction());
  await submit.press('Enter');
  await region.getByText('Action value refused.').waitFor();
  assert.equal(await submit.isEnabled(), true);
  await field.fill('Corrected');
  await submit.press('Enter');
  await region.getByRole('button', { name: 'Retry interaction' }).waitFor();
  const [first, second] = await harness.page.evaluate(() => window.actions);
  assert.notEqual(first.requestId, second.requestId);
  assert.equal(second.value, 'Corrected');
  await harness.draw(deleted.publication);
  await region.getByText('Surface removed').waitFor();
  assert.equal(await region.getByRole('button', { name: 'Retry interaction' }).count(), 0);
  await harness.draw(publication);
  await region.getByText('Surface removed').waitFor();
  assert.equal(await submit.count(), 0);
  assert.deepEqual(harness.errors, []);
});

test('host-owned MCP Apps boundary preserves tool output without execution or resource fetching', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage(), external = [];
  const html = renderToStaticMarkup(createElement(SurfaceContent, {
    entry: { kind: 'mcp-app-unavailable', reference: { serverId: 'fixture', toolName: 'read', resourceUri: 'ui://fixture/resource' },
      output: '<iframe src="https://example.invalid/resource"></iframe>' },
  }));
  await page.route('**/*', route => {
    if (route.request().url() === 'http://localhost/') return route.fulfill({
      contentType: 'text/html', headers: { 'Content-Security-Policy': "default-src 'none'; frame-src 'none'" }, body: html,
    });
    external.push(route.request().url()); return route.abort();
  });
  await page.goto('http://localhost');
  const boundary = page.getByRole('region', { name: 'MCP App', exact: true });
  await boundary.getByText('MCP App unavailable', { exact: true }).waitFor();
  assert.equal(await boundary.locator('iframe').count(), 0);
  assert.match(await boundary.textContent(), /<iframe src=/);
  assert.deepEqual(external, []);
});

test('real host and browser deliver revisions, continue from a keyboard action and replay with no side effects', async t => {
  const host = await fixture(t), page = await host.page();
  await page.getByRole('button', { name: 'New recorded conversation' }).click();
  await connected(page);
  const scope = { hostId: host.hostId, conversationId: await page.locator('.scope-label').textContent() };
  const socket = join(host.directory, 'ui.sock'), { requestEpoch } = await requestUi(socket, { op: 'context' });
  const id = () => `${requestEpoch}:${randomUUID()}`;
  const publish = (expectedRevision, operations) => requestUi(socket, { op: 'display-publish', scope, publicationId: id(), expectedRevision, operations });
  await publish(0, [create()]);
  const region = page.getByRole('region', { name: 'Conversation surfaces' });
  await region.getByText('First').waitFor();
  const field = region.getByRole('textbox', { name: 'Name' });
  await field.fill('Edited in browser');
  await publish(1, [update()]);
  await region.getByText('Updated').waitFor();
  assert.equal(await field.inputValue(), 'Edited in browser');
  await region.getByRole('button', { name: 'Submit' }).press('Enter');
  await wait(async () => (await host.entries()).filter(entry => JSON.stringify(entry).includes('Edited in browser')).length === 1, 'one recorded action');
  await page.reload();
  await region.getByText('Updated').waitFor();
  assert.equal(await field.inputValue(), 'Original');
  assert.equal((await host.entries()).filter(entry => JSON.stringify(entry).includes('Edited in browser')).length, 1);
  await requestUi(socket, { op: 'display-remove', scope, publicationId: id(), surfaceId: 'survey', expectedRevision: 2 });
  await region.getByText('Surface removed').waitFor();
  assert.equal(await field.count(), 0);
  await page.getByRole('button', { name: 'New recorded conversation' }).click();
  await wait(async () => await page.locator('.scope-label').textContent() !== scope.conversationId, 'second conversation');
  await connected(page);
  assert.equal(await region.count(), 0);
});
