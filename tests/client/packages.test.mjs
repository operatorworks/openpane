import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

test('public client exports have no host or native runtime dependency', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../packages/client/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { '@openpane/core': '0.0.0', '@openpane/contracts': '0.0.0', 'fast-sha256': '1.3.0' });
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.peerDependenciesMeta, undefined);
});
