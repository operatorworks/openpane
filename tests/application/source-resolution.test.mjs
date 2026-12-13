import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from './browser-build.mjs';

test('instrumented source and public fixture imports share one implementation', async () => {
  const result = await build({ stdin: { resolveDir: fileURLToPath(new URL('../../', import.meta.url)), contents: `
    import { BrowserViewStorage as publicStorage } from '@openpane/react/application/browser-storage';
    import { BrowserViewStorage as sourceStorage } from './packages/react/src/application/browser-storage.ts';
    console.log(publicStorage === sourceStorage);
  ` }, bundle: true, metafile: true, write: false });
  assert.equal(Object.keys(result.metafile.inputs).filter(path => path.endsWith('/browser-storage.ts')).length, 1);
  assert.equal(Object.keys(result.metafile.inputs).filter(path => path.startsWith('packages/react/dist/')).length, 0);
});
