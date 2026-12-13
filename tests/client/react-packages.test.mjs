import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createConversationStore } from '@openpane/react/store';
import { useConversation } from '@openpane/react/store-react';

test('public React store entries resolve while source paths stay private', async () => {
  assert.equal(typeof createConversationStore, 'function');
  assert.equal(typeof useConversation, 'function');
  await assert.rejects(import('@openpane/react/src/store/store.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});

test('theme-only consumers and provider-only extensions do not require DOM peers', async () => {
  const react = JSON.parse(await readFile(new URL('../../packages/react/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(react.peerDependenciesMeta['react-dom'], { optional: true });
  for (const name of ['crew', 'coworkers']) {
    const extension = JSON.parse(await readFile(new URL(`../../extensions/${name}/package.json`, import.meta.url), 'utf8'));
    assert.equal(extension.dependencies['@openpane/react'], undefined);
    assert.equal(extension.peerDependencies['@openpane/react'], react.version);
    assert.deepEqual(extension.peerDependenciesMeta['@openpane/react'], { optional: true });
  }
});
