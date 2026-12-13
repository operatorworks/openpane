import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { A2uiError, applyA2uiBatch, a2uiSnapshot } from '@openpane/core/a2ui';
import { publication } from './transport-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const contentType = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
export const fontPath = join(root, 'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2');
export const fixtures = await Promise.all(['catalog', 'incremental', 'rejections'].map(async id =>
  JSON.parse(await readFile(join(root, 'packages/core/a2ui/fixtures/renderer', id + '.json'), 'utf8'))));

export function fixtureCheckpoints(fixture) {
  let prior, revision = 0;
  return fixture.checkpoints.map(({ id, operations, expect }) => {
    try {
      prior = applyA2uiBatch(operations, prior);
    } catch (error) {
      if (!(error instanceof A2uiError)) throw error;
      if (error.reason !== expect.error) throw new Error(`${fixture.id}/${id} produced ${error.reason}`, { cause: error });
      return { id, expect, publication: null };
    }
    if (expect.error) throw new Error(`${fixture.id}/${id} succeeded, expected ${expect.error}`);
    revision++;
    return { id, expect, publication: publication({
      surfaceId: prior.surfaceId, sequence: revision, position: 1, revision, operation: a2uiSnapshot(prior),
    }) };
  });
}

let assets;
async function files() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: { 'fixture': 'tests/a2ui/browser-entry.tsx' },
    outdir: 'test-results/esbuild',
    bundle: true, write: false, jsx: 'automatic', format: 'esm', loader: { '.png': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' }, external: ['/inter.woff2'],
  });
  return new Map([
    ...result.outputFiles.map(file => ['/' + basename(file.path), file.contents]),
    ['/inter.woff2', await readFile(fontPath)],
    ['/@openpane/core/a2ui/assets/openpane-mark.png', await readFile(fileURLToPath(import.meta.resolve('@openpane/core/a2ui/assets/openpane-mark.png')))],
  ]);
}

export async function fixturePage(browser, colorScheme = 'light') {
  assets ??= files();
  const requests = [], errors = [];
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, timezoneId: 'UTC',
    locale: 'en-US', reducedMotion: 'reduce', colorScheme });
  const page = await context.newPage();
  page.on('pageerror', error => { errors.push(error.message); });
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));
  const origin = 'http://localhost';
  const filesByPath = await assets;
  await context.route('**/*', async route => {
    const request = new URL(route.request().url());
    if (request.origin === origin && request.pathname === '/') {
      return route.fulfill({ contentType: 'text/html', headers: {
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'",
      }, body: '<!doctype html><html lang="en"><meta charset="utf-8"><title>A2UI fixture</title><link rel="stylesheet" href="/fixture.css"><main><h1 class="fixture-heading">A2UI fixture</h1><div id="fixture"></div></main><script type="module" src="/fixture.js"></script></html>' });
    }
    const data = request.origin === origin ? filesByPath.get(request.pathname) : undefined;
    if (data) return route.fulfill({ body: Buffer.from(data), contentType: contentType[request.pathname.slice(request.pathname.lastIndexOf('.'))] });
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto(origin);
  await page.waitForFunction(() => typeof window.draw === 'function');
  return { page, context, requests, errors, async draw(publication, enabled = true) {
    await page.evaluate(({ publication, enabled }) => window.draw(publication, enabled), { publication, enabled });
    return page.locator('[data-a2ui-surface]');
  } };
}
