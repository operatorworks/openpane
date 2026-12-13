import assert from 'node:assert/strict';
import test from 'node:test';
import { requestLocalUi } from '../../apps/desktop/dist/application/ui-request.js';
import { UiServiceError } from '@openpane/react/application/ui-connection';

test('non-JSON HTTP failures preserve typed UI service unavailability', async t => {
  for (const body of ['<html>Unavailable</html>', 'Unavailable', '']) {
    t.mock.method(globalThis, 'fetch', async () => new Response(body, { status: 503 }));
    await assert.rejects(requestLocalUi({ op: 'context' }, new AbortController().signal), error => error instanceof UiServiceError && error.code === 'unavailable');
    t.mock.restoreAll();
  }
});
