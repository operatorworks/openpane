import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { startBrowserHost } from './extensions/fixtures.mjs';
import { requestUi } from '../../apps/host/build/tsc/ui-control.js';
import { create, update } from '../a2ui/transport-fixture.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const entry = join(root, 'apps/host/dist/main.js');

test('packaged CLI publishes scoped A2UI through SQLite to browser and native service', { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'openpane-a2ui-cli-'));
  const options = { directory, port: 0, assetsDirectory: join(root, 'apps/desktop/web-dist-browser'), agentStartup: { kind: 'recorded' } };
  let host = await startBrowserHost(options);
  t.after(async () => { await host.close(); await rm(directory, { recursive: true, force: true }); });
  const post = async (path, request) => {
    const headers = { 'Content-Type': 'application/json', ...(path.startsWith('/api/') ? { Origin: host.origin } : {}) };
    const response = await fetch(host.origin + path, { method: 'POST', headers, body: JSON.stringify(request) });
    return response.json();
  };
  const api = async (request, path = '/api/v1') => {
    const body = await post(path, request);
    assert.equal(body.ok, true, JSON.stringify(body)); return body.value;
  };
  const metadata = await api({ op: 'metadata' }), scope = { hostId: host.hostId, conversationId: randomUUID() };
  await api({ op: 'create', scope, agentId: metadata.defaultAgentId });
  const socket = join(directory, 'ui.sock'), context = await requestUi(socket, { op: 'context' });
  const id = () => `${context.requestEpoch}:${randomUUID()}`;
  async function cli(args, input = '') {
    const child = spawn(process.execPath, [entry, 'ui', '--data-dir', directory, 'display', ...args, '--ui-context-json', JSON.stringify(context.context)], { stdio: 'pipe' });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.stdin.end(input);
    const code = await new Promise((resolve, reject) => { child.once('close', resolve); child.once('error', reject); });
    return { code, value: JSON.parse(code === 0 ? stdout : stderr) };
  }
  const publish = (publicationId, expectedRevision, operations, target = scope) => cli(['publish',
    '--scope-json', JSON.stringify(target), '--publication-id', publicationId, '--expected-revision', String(expectedRevision), '--stdin'], JSON.stringify(operations));
  const schema = await cli(['schema']);
  assert.equal(schema.value.version, '1.0');
  assert.equal(schema.value.catalog.catalogId, schema.value.catalogId);
  const publicationId = id(), initial = await publish(publicationId, 0, [create()]);
  assert.equal(initial.code, 0);
  assert.deepEqual(await publish(publicationId, 0, [create()]), initial);
  assert.equal((await publish(publicationId, 0, [create('different')])).value.code, 'conflict');
  assert.equal((await publish(id(), 0, [create()], { ...scope, hostId: 'other' })).value.code, 'forbidden-scope');
  const subscription = { identity: { installationId: context.context.revision.installationId, profileId: context.context.revision.profileId, recoveryEpoch: context.context.revision.recoveryEpoch }, scope, subscriptionId: randomUUID(), cursor: null };
  const page = await api({ op: 'display-list', authority: context.context, subscription }, '/api/ui/v1');
  assert.equal(page.publications[0].digest, initial.value.digest);
  const window = { hostId: host.hostId, profileId: context.profileId, brokerInstance: 'browser', documentIncarnation: 'doc', label: 'main', viewId: 'view', role: 'main' };
  await api({ op: 'state', authority: context.context, context: window, presenceSequence: 1, visible: true, display: subscription, afterContext: null, wakeToken: null, waitMs: 0 }, '/api/ui/v1');
  const action = { op: 'a2ui-action', scope, windowId: 'doc', subscriptionId: subscription.subscriptionId, surfaceId: 'survey', componentId: 'submit', revision: 1, requestId: randomUUID(), value: 'Edited' };
  action.identity = { ...context.context.revision, operationId: `${context.requestEpoch}:${randomUUID()}`, scope, surfaceId: action.surfaceId, surfaceRevision: action.revision, actionId: action.requestId };
  for (const key of ['version', 'contractVersions', 'signature', 'sequence', 'shellArtifactHash', 'experienceHash']) delete action.identity[key];
  assert.equal((await post('/native/v1', { ...action, subscriptionId: 'wrong' })).error.kind, 'forbidden');
  const result = await api(action, '/native/v1');
  assert.equal(result.kind, 'receipt');
  assert.deepEqual(await api(action), result);
  assert.equal((await publish(id(), 1, [update()])).code, 0);
  const changes = await api({ op: 'display-list', authority: context.context, subscription: { ...subscription, cursor: page.next } }, '/api/ui/v1');
  assert.equal(changes.changes[0].publication.revision, 2);
  await host.close();
  host = await startBrowserHost(options);
  assert.deepEqual((await api({ op: 'display-list', authority: context.context, subscription }, '/api/ui/v1')).publications, [changes.changes[0].publication]);
  const receipt = await api({ op: 'receipt', scope, id: 'a2ui:' + action.requestId });
  assert.equal(receipt.hostOperationId, result.receipt.hostOperationId);
});
