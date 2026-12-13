import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

export async function verifyReactConsumer({ consumer, root }) {
  writeFileSync(join(consumer, 'reference-consumer.jsx'), `import './all-entries.mjs';\n` + readFileSync(join(root, 'tests/library/reference-consumer.jsx'), 'utf8'));
  const built = await build({ absWorkingDir: consumer, entryPoints: ['reference-consumer.jsx'], outfile: 'consumer.js', bundle: true,
    platform: 'browser', format: 'esm', jsx: 'automatic', metafile: true, write: false, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' });
  for (const input of Object.keys(built.metafile.inputs)) {
    assert(!/(?:node:|\/apps\/|\/packages\/|crew|birbcrew)/iu.test(input), `Forbidden browser dependency: ${input}`);
  }
  const files = new Map(built.outputFiles.map(file => [file.path.split('/').at(-1), file.contents]));
  files.set('index.html', Buffer.from('<!doctype html><html lang="en"><meta charset="utf-8"><title>Packed reference consumer</title><link rel="stylesheet" href="consumer.css"><div id="root"></div><script type="module" src="consumer.js"></script></html>'));
  const server = createServer((request, response) => {
    const name = request.url === '/' ? 'index.html' : request.url.slice(1);
    const body = files.get(name);
    response.writeHead(body ? 200 : 404, { 'Content-Type': name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : 'text/html' }); response.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, colorScheme: 'light', reducedMotion: 'reduce' });
    const errors = [];
    page.on('console', message => { if (message.type() === 'error') console.log('Consumer console:', message.text()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => globalThis.packedConsumer?.controller.getSnapshot().host.kind === 'ready');
    await page.waitForFunction(() => document.querySelector('[aria-label="Workspace views"]'));
    await page.evaluate(() => globalThis.packedConsumer.theme());
    await page.waitForFunction(() => document.querySelector('[data-experience-phase="committed"]'));
    await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Home', exact: true }).click();
    const proof = process.env.OPENPANE_LIBRARY_PROOF_DIR;
    if (proof) { mkdirSync(proof, { recursive: true }); await page.screenshot({ path: join(proof, 'packed-themed-home.png'), fullPage: true }); }
    await page.evaluate(() => globalThis.packedConsumer.open());
    await page.getByText('Packed conversation fixture', { exact: true }).last().waitFor();
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Packed composer submission');
    if (proof) await page.locator('.composer').screenshot({ path: join(proof, 'packed-composer.png') });
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForFunction(() => globalThis.packedConsumer.submissions === 1);
    await page.getByText('Packed composer submission', { exact: true }).last().waitFor();
    await page.getByText('Packed A2UI surface', { exact: true }).waitFor();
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
    assert.deepEqual(errors, []);
    console.log('PASS: packed controller opens a conversation, persists/submits its composer once, renders A2UI and applies the Home theme in Chromium.');
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
}
