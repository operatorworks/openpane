import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConversationStore } from '@openpane/react/store';
import { useConversation } from '@openpane/react/store-react';

test('public React store entries resolve while source paths stay private', async () => {
  assert.equal(typeof createConversationStore, 'function');
  assert.equal(typeof useConversation, 'function');
  await assert.rejects(import('@openpane/react/src/store/store.js'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});
