import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { fixtureCheckpoints, fixturePage, fixtures, fontPath } from './browser-harness.mjs';
import { publication } from './transport-fixture.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const output = join(here, '../../test-results/a2ui');
const baselines = join(here, 'baselines/linux-arm64');
const pinnedImage = 'sha256:56be08aca06bf736a928da2e3235a3b63ef71ee97313beb18c6019fea791aba4';
const update = process.argv.includes('--update');
const selected = new Set((process.env.A2UI_SCREENSHOT_FIXTURES ?? '').split(',').map(id => id.trim()).filter(Boolean));
assert.equal(process.platform + '-' + process.arch, 'linux-arm64', 'A2UI screenshots require the pinned Linux arm64 Playwright runtime.');
assert.equal(process.version, 'v24.22.3');
const require = createRequire(import.meta.url);
const playwrightVersion = require('playwright/package.json').version;
assert.equal(playwrightVersion, '1.65.1');
const browsers = JSON.parse(await readFile(join(dirname(require.resolve('playwright-core/package.json')), 'browsers.json'), 'utf8')).browsers;
const chromiumBuild = browsers.find(browser => browser.name === 'chromium');
const fontSha256 = createHash('sha256').update(await readFile(fontPath)).digest('hex');
const approvedFixtures = new Set(fixtures.map(fixture => fixture.id));
for (const id of selected) assert.ok(approvedFixtures.has(id), 'Unknown screenshot fixture: ' + id);
assert.ok(!selected.size || update, 'Comparison always qualifies the full fixture set.');

// Use the CPU rasterizer consistently across hosted ARM runner instances.
const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-skia-runtime-opts'] });
const missing = [], changed = [], captures = [];
async function outputFile(location, name, value) {
  const directory = join(output, location);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, name), value);
}
try {
  assert.equal(browser.version(), chromiumBuild.browserVersion);
  for (const scheme of ['light', 'dark']) {
    for (const fixture of fixtures.filter(fixture => !selected.size || selected.has(fixture.id))) {
      const harness = await fixturePage(browser, scheme);
      try {
        const passing = fixtureCheckpoints(fixture).filter(checkpoint => checkpoint.publication !== null);
        if (fixture.id === 'rejections') {
          const checkpoint = passing.find(entry => entry.id === 'last-good');
          assert.ok(checkpoint, 'Invalid fallback must follow the last-good fixture');
          const { surfaceId, position, sequence, revision } = checkpoint.publication;
          passing.push({ id: 'invalid-fallback', expect: {}, publication: publication({
            surfaceId, position, sequence: sequence + 1, revision: revision + 1, operation: {},
          }) });
        }
        for (const checkpoint of passing) {
          const locator = await harness.draw(checkpoint.publication);
          await locator.evaluate(async element => {
            await document.fonts.ready;
            await Promise.all([...document.images].map(image => image.decode()));
            const frame = () => new Promise(resolve => requestAnimationFrame(() => {
              const { x, y, width, height } = element.getBoundingClientRect();
              resolve(JSON.stringify([x, y, width, height]));
            }));
            let previous = await frame();
            for (let attempt = 0; attempt < 8; attempt++) {
              const current = await frame();
              if (current === previous) return;
              previous = current;
            }
            throw new Error('Surface geometry did not stabilize');
          });
          const name = `${fixture.id}-${checkpoint.id}-${scheme}.png`;
          const actual = await locator.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
          assert.deepEqual(harness.requests, []);
          assert.deepEqual(harness.errors, []);
          const observed = PNG.sync.read(actual);
          captures.push({ name, width: observed.width, height: observed.height, sha256: createHash('sha256').update(actual).digest('hex') });
          if (update) { await outputFile('candidate', name, actual); continue; }
          const saved = await readFile(join(baselines, name)).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error));
          if (!saved) {
            await outputFile('candidate', name, actual);
            missing.push(name);
            continue;
          }
          const expected = PNG.sync.read(saved);
          if (observed.width !== expected.width || observed.height !== expected.height) {
            await outputFile('actual', name, actual);
            changed.push(name + ' (dimensions)');
            continue;
          }
          const diff = new PNG({ width: observed.width, height: observed.height });
          const mismatched = pixelmatch(expected.data, observed.data, diff.data, diff.width, diff.height, { threshold: 0, includeAA: true });
          if (mismatched) {
            await outputFile('actual', name, actual);
            await outputFile('diff', name, PNG.sync.write(diff));
            changed.push(name + ' (' + mismatched + ' pixels)');
          }
        }
      } finally { await harness.context.close(); }
    }
  }
  const metadata = { expectedImage: pinnedImage, platform: process.platform, arch: process.arch, node: process.version,
    playwright: playwrightVersion, chromium: chromiumBuild, fontSha256, captures };
  await outputFile(update || missing.length ? 'candidate' : '.', 'metadata.json', JSON.stringify(metadata, null, 2) + '\n');
  if (missing.length) throw new Error('missing-baseline: ' + missing.join(', '));
  if (changed.length) throw new Error('Screenshot comparison failed: ' + changed.join(', '));
  console.log(`${captures.length} A2UI screenshots ${update ? 'captured' : 'matched'} on ${metadata.arch} Chromium ${browser.version()}.`);
} finally { await browser.close(); }
