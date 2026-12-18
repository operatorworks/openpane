import assert from 'node:assert/strict';
import test from 'node:test';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { uiServiceFixture } from '../support/ui-service.mjs';
import { startUiControl, requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { runDisplayCli } from '../../apps/host/build/tsc/ui-display-cli.js';
import { UiFrames, uiFrame, uiResponse } from '../../apps/host/build/tsc/ui-frames.js';
import { create, scope } from '../a2ui/transport-fixture.mjs';

async function fixture(t) {
  const f = await uiServiceFixture(t, { installationId: scope.hostId });
  const socket = join(f.directory, 'ui.sock'), store = f.facade, context = await store.context();
  const server = await startUiControl(socket, request => store.execute(request));
  t.after(() => server.close());
  const id = () => `${context.requestEpoch}:${randomUUID()}`;
  return { socket, store, id, authority: context.context };

}

test('local socket rejects partial and legacy publications before any display write', async t => {
  const { socket, id, authority } = await fixture(t);
  const publicationId = id();
  await assert.rejects(requestUi(socket, { op: 'display-query-reserve', scope, publicationId, input: {} }), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-publish', authority, scope, publicationId, expectedRevision: 0,
    operations: [create(), { ...create(), extra: 'REDACTED_TEST_VALUE' }] }), error => error.code === 'invalid-input' && !error.message.includes('REDACTED_TEST_VALUE'));
  const malicious = create();
  malicious.createSurface.components[0] = { id: 'root', component: 'McpApp', resourceUri: 'ui://fixture/resource' };
  await assert.rejects(requestUi(socket, { op: 'display-publish', authority, scope, publicationId, expectedRevision: 0,
    operations: [malicious] }), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-status', authority, scope, publicationId }), { code: 'not-found' });
});

test('multiple frames on the same socket are refused without committing the batch', async t => {
  const { socket, id, authority } = await fixture(t);
  const publicationId = id(), connection = createConnection(socket), reader = new UiFrames(connection);
  t.after(() => reader.close());
  connection.once('connect', () => connection.write(Buffer.concat([
    Buffer.from(uiFrame({ op: 'display-publish', authority, scope, publicationId, expectedRevision: 0, operations: [create()] })),
    Buffer.from(uiFrame({ op: 'context' })),
  ])));
  const response = await reader.next();
  assert.throws(() => uiResponse(response), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-status', authority, scope, publicationId }), { code: 'not-found' });
});

test('display CLI returns an empty snapshot with a usable cursor', async t => {
  const { socket, authority } = await fixture(t);
  const values = { 'ui-context-json': JSON.stringify(authority), 'scope-json': JSON.stringify(scope), 'subscription-id': 'idle-cli' };
  const full = await runDisplayCli('list', socket, values, async () => null);
  assert.deepEqual(full.publications, []);
  const delta = await runDisplayCli('list', socket, { ...values, 'cursor-json': JSON.stringify(full.next) }, async () => null);
  assert.deepEqual(delta.changes, []);
});
