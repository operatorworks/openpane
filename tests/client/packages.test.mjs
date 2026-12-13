import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createConversationStore } from '@openpane/react/store';
import { useConversation } from '@openpane/react/store-react';

test('public client exports have no host or native runtime dependency', async () => {
  assert.equal(typeof createConversationStore, 'function');
  assert.equal(typeof useConversation, 'function');
  await assert.rejects(import('@openpane/client/src/store.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  const pkg = JSON.parse(await readFile(new URL('../../packages/client/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(pkg.dependencies, { '@openpane/core': '0.0.0', '@openpane/contracts': '0.0.0', '@openpane/react': '0.0.0', 'fast-sha256': '1.3.0' });
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.peerDependenciesMeta, undefined);
});
