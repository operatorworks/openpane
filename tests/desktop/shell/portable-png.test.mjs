import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync, gzipSync } from 'node:zlib';
import { verifyPng } from '@openpane/shell/experience';
import { png, chunk, replaceChunk, screenshotPng } from '../../host/image-fixtures.mjs';

const valid = png();
test('portable PNG fully decodes screenshot, palette, sub-byte, 16-bit and interlaced formats', () => {
  for (const bytes of [valid, screenshotPng(),
    png({ width: 3, height: 2, color: 0, depth: 1, scanlines: Buffer.alloc(4) }),
    png({ width: 3, height: 2, color: 3, depth: 2, scanlines: Buffer.alloc(4), extra: [chunk('PLTE', Buffer.from([255, 0, 0]))] }),
    png({ width: 3, height: 2, color: 6, depth: 16, scanlines: Buffer.alloc(50) }),
    png({ width: 8, height: 8, interlace: 1, scanlines: Buffer.alloc(271) }),
    png({ width: 3, height: 2, color: 6, depth: 16, interlace: 1, scanlines: Buffer.alloc(52) }),
  ]) assert.ok(verifyPng(bytes).width > 0);
});
test('portable PNG refuses damaged chunks, streams, animation and excessive allocation', () => {
  const ancillary = png({ extra: [chunk('tEXt', Buffer.from('hello'))] }); ancillary[45] ^= 1;
  const bad = [valid.subarray(0, -1), Buffer.concat([valid, Buffer.from([0])]), ancillary,
    png({ extra: [chunk('acTL', Buffer.alloc(8))] }), png({ color: 2, depth: 1 }),
    png({ width: 8193, height: 1, scanlines: Buffer.alloc(1) }),
    png({ scanlines: Buffer.alloc(17) }), png({ scanlines: Buffer.alloc(19) }),
    png({ scanlines: Buffer.from([5, ...Buffer.alloc(17)]) }),
    png({ width: 1, height: 1, scanlines: Buffer.alloc(1024 * 1024) }),
    replaceChunk(valid, 'IDAT', data => chunk('IDAT', data.subarray(0, -4))),
    replaceChunk(valid, 'IDAT', data => chunk('IDAT', Buffer.concat([data, Buffer.from([0])]))),
    replaceChunk(valid, 'IDAT', data => chunk('IDAT', Buffer.concat([data, deflateSync(Buffer.alloc(0))]))),
    replaceChunk(valid, 'IDAT', () => chunk('IDAT', gzipSync(Buffer.alloc(18)))),
    replaceChunk(valid, 'IDAT', data => Buffer.concat([chunk('IDAT', data.subarray(0, 2)), chunk('tEXt'), chunk('IDAT', data.subarray(2))])),
  ];
  for (const [index, bytes] of bad.entries()) assert.throws(() => verifyPng(bytes), `invalid PNG ${index}`);
});

test('portable PNG executes in Chromium without Buffer, process, WebCrypto or Service Worker', async () => {
  const { build } = await import('esbuild');
  const { chromium } = await import('playwright');
  const result = await build({ stdin: { contents: "export { verifyPng } from '@openpane/shell/experience';", resolveDir: process.cwd() }, bundle: true, platform: 'browser', format: 'iife', globalName: 'PortablePng', write: false });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.evaluate(() => {
      Object.defineProperty(globalThis, 'crypto', { value: undefined });
      Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
    });
    await page.addScriptTag({ content: result.outputFiles[0].text });
    const resultInBrowser = await page.evaluate(bytes => {
      if (typeof globalThis.Buffer !== 'undefined' || typeof globalThis.process !== 'undefined') throw new Error('Unexpected Node ambient');
      return PortablePng.verifyPng(new Uint8Array(bytes));
    }, [...valid]);
    assert.deepEqual(resultInBrowser, { width: 2, height: 2 });
  } finally { await browser.close(); }
});
