import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { A2uiSurface, Catalog, createComponentImplementation, DataModel, MessageProcessor } from '../../apps/desktop/tests/sdk-exports.mjs';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';

const desktop = new URL('../../apps/desktop/', import.meta.url);
const renderer = new URL('../../packages/react/', import.meta.url);
const rendererRequire = createRequire(new URL('package.json', renderer));

test('A2UI SDK exposes strict NodeNext types and shares renderer dependencies', () => {
  execFileSync(process.execPath, [
    fileURLToPath(new URL('./bin/tsc', pathToFileURL(rendererRequire.resolve('typescript/package.json')))), '--noEmit', '--strict', '--skipLibCheck', 'false',
    '--exactOptionalPropertyTypes', '--module', 'NodeNext', '--target', 'ES2023',
    fileURLToPath(new URL('tests/sdk-exports.mts', desktop)),
  ], { stdio: 'inherit' });

  for (const symbol of [A2uiSurface, createComponentImplementation, Catalog, DataModel, MessageProcessor]) {
    assert.equal(typeof symbol, 'function');
  }
  const fromCore = createRequire(rendererRequire.resolve('@a2ui/web_core'));
  const fromRenderer = createRequire(rendererRequire.resolve('@a2ui/react'));
  const fromSchemaConverter = createRequire(fromCore.resolve('zod-to-json-schema'));
  assert.equal(fromRenderer.resolve('@a2ui/web_core'), rendererRequire.resolve('@a2ui/web_core'));
  assert.equal(fromSchemaConverter('zod/package.json').version, '3.25.76');
  for (const resolve of [fromCore, fromRenderer]) {
    assert.equal(resolve('zod/package.json').version, '3.25.76');
    for (const dependency of ['react', 'react-dom']) {
      assert.equal(resolve.resolve(dependency), rendererRequire.resolve(dependency));
    }
  }
});

test('A2UI data model preserves empty pointer segments in reads, writes and signals', () => {
  const model = new DataModel();
  model.set('/', { empty: { '': { label: 'RFC pointer' }, label: 'Different key' } });
  assert.equal(model.get('/empty//label'), 'RFC pointer');
  const nested = model.getSignal('/empty//label');
  const sibling = model.getSignal('/empty/label');
  model.set('/empty//label', 'Updated');
  assert.equal(nested.value, 'Updated');
  assert.equal(sibling.value, 'Different key');
  model.set('/empty/', { label: 'Parent replaced' });
  assert.equal(nested.value, 'Parent replaced');
  model.delete('/empty//label');
  assert.equal(nested.value, undefined);
  assert.equal(sibling.value, 'Different key');
});

test('A2UI React renders a custom catalog under CSP, updates a binding and dispatches a user action', async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: readFileSync(new URL('../a2ui/sdk-browser.tsx', import.meta.url), 'utf8'),
      loader: 'tsx',
      resolveDir: fileURLToPath(renderer),
    },
    jsx: 'automatic', bundle: true, write: false, format: 'esm',
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const origin = 'http://localhost';
    await page.route(origin + '/', route => route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': "default-src 'none'; script-src 'self'" },
      body: '<!doctype html><main></main><script type="module" src="/probe.js"></script>',
    }));
    await page.route(origin + '/probe.js', route => route.fulfill({
      contentType: 'text/javascript', body: outputFiles[0].text,
    }));
    await page.goto(origin);
    await page.getByText('RFC pointer', { exact: true }).waitFor();
    assert.equal(await page.getByText('Different key', { exact: true }).count(), 0);
    const field = page.getByRole('textbox', { name: 'Name' });
    assert.equal(await field.inputValue(), 'Original');
    await page.evaluate(() => window.updateBinding());
    await page.getByText('Binding updated', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.actions), []);
    await field.fill('Edited');
    await page.getByRole('button', { name: 'Submit' }).press('Enter');
    const actions = await page.evaluate(() => window.actions);
    assert.equal(actions.length, 1);
    const { name, surfaceId, sourceComponentId, context } = actions[0];
    assert.deepEqual({ name, surfaceId, sourceComponentId, context }, {
      name: 'submit', surfaceId: 'smoke', sourceComponentId: 'submit', context: { value: 'Edited' },
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
