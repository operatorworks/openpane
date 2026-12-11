import assert from 'node:assert/strict';
import test from 'node:test';
import { createConnection } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { UiStore } from '../../apps/host/build/tsc/ui-store.js';
import { startUiControl, requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { runDisplayCli } from '../../apps/host/build/tsc/ui-display-cli.js';
import { UiFrames, uiFrame, uiResponse } from '../../apps/host/build/tsc/ui-frames.js';
import { create, scope } from '../a2ui/transport-fixture.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'openpane-a2ui-socket-'));
  const socket = join(directory, 'ui.sock'), store = new UiStore(join(directory, 'ui.sqlite'), scope.hostId,
    () => ({ items: [], after: null }), target => target.conversationId === scope.conversationId);
  const server = await startUiControl(socket, request => store.execute(request));
  t.after(async () => { await server.close(); store.close(); await rm(directory, { recursive: true, force: true }); });
  const id = () => `${store.context().requestEpoch}:${randomUUID()}`;
  return { socket, store, id };
}

test('local socket rejects partial and legacy publications before any display write', async t => {
  const { socket, id } = await fixture(t);
  const publicationId = id();
  await assert.rejects(requestUi(socket, { op: 'display-query-reserve', scope, publicationId, input: {} }), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-publish', scope, publicationId, expectedRevision: 0,
    operations: [create(), { ...create(), extra: 'REDACTED_TEST_VALUE' }] }), error => error.code === 'invalid-input' && !error.message.includes('REDACTED_TEST_VALUE'));
  const malicious = create();
  malicious.createSurface.components[0] = { id: 'root', component: 'McpApp', resourceUri: 'ui://fixture/resource' };
  await assert.rejects(requestUi(socket, { op: 'display-publish', scope, publicationId, expectedRevision: 0,
    operations: [malicious] }), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-status', scope, publicationId }), { code: 'not-found' });
});

test('multiple frames on the same socket are refused without committing the batch', async t => {
  const { socket, id } = await fixture(t);
  const publicationId = id(), connection = createConnection(socket), reader = new UiFrames(connection);
  t.after(() => reader.close());
  connection.once('connect', () => connection.write(Buffer.concat([
    Buffer.from(uiFrame({ op: 'display-publish', scope, publicationId, expectedRevision: 0, operations: [create()] })),
    Buffer.from(uiFrame({ op: 'context' })),
  ])));
  const response = await reader.next();
  assert.throws(() => uiResponse(response), { code: 'invalid-input' });
  await assert.rejects(requestUi(socket, { op: 'display-status', scope, publicationId }), { code: 'not-found' });
});

test('display CLI returns an empty snapshot with a usable cursor', async t => {
  const { socket } = await fixture(t);
  const values = { 'scope-json': JSON.stringify(scope), 'subscription-id': 'idle-cli' };
  const full = await runDisplayCli('list', socket, values, async () => null);
  assert.deepEqual(full.publications, []);
  const delta = await runDisplayCli('list', socket, { ...values, 'cursor-json': JSON.stringify(full.next) }, async () => null);
  assert.deepEqual(delta.changes, []);
});
