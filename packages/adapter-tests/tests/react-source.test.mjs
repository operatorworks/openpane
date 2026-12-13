import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { createConversationSource } from '@openpane/react/source';

const scope = { hostId: 'host', conversationId: 'chat' }, authority = { id: 'executor' };
const target = { scope, authority };
const features = ['list', 'open', 'observe', 'send', 'decide', 'cancel', 'status', 'displayRead', 'displayAction'];
const capabilities = () => Object.fromEntries(features.map(feature => [feature, { kind: 'available', value: true }]));
function fixture(overrides = {}) {
  const commands = [], reads = [], closes = [];
  let ended;
  const feed = { ended: new Promise(resolve => { ended = resolve; }), close() { closes.push('observation'); ended({ kind: 'closed', cursor: null, reason: 'closed' }); } };
  const connection = {
    async catalog() { return [{ scope, provider: null, preview: null }]; },
    conversation(requested) { assert.deepEqual(requested, scope); return { scope,
      submit: async command => { commands.push(command); return { kind: 'rejected', reason: 'fixture' }; },
      async receipt(id) { reads.push(id); return null; }, watch() { return feed; } }; },
    async reconcile(requested, id) { assert.deepEqual(requested, scope); reads.push(id); return null; },
    async a2uiAction(action) { assert.deepEqual(action.scope, scope); return { kind: 'rejected', reason: 'fixture' }; },
  };
  const source = createConversationSource({ connection, authority, capabilities: { ...capabilities(), ...overrides }, readDisplay: async () => [] });
  return { source, commands, reads, closes, connection };
}
test('source preserves exact command identity and requires explicit scope and execution authority', async () => {
  const f = fixture(), signal = new AbortController().signal;
  const command = { version: 1, scope, clientCommandId: 'command', body: { kind: 'send', text: 'fixture' } };
  assert.equal((await f.source.send(target, command, signal)).kind, 'available');
  assert.equal(f.commands[0], command);
  assert.throws(() => f.source.session({ id: 'other' }), /authority mismatch/);
  await assert.rejects(f.source.send({ ...target, scope: { ...scope, conversationId: 'other' } }, command, signal), /scope mismatch/);
  await assert.rejects(f.source.cancel(target, command, signal), /operation mismatch/);
  assert.equal((await f.source.status(target, 'command', signal)).kind, 'available');
  assert.deepEqual(f.reads, ['command']);
  assert.equal((await f.source.list({ hostId: 'host', authority }, null, signal)).kind, 'available');
  assert.equal((await f.source.displayRead(target, signal)).kind, 'available');
});
test('observation abort closes only observation and does not dispatch a cancellation', async () => {
  const f = fixture(), abort = new AbortController(), opened = f.source.open(target, abort.signal);
  assert.equal(opened.kind, 'available');
  opened.value.watch({ after: null, projectionVersion: 4 }, async () => {});
  abort.abort();
  assert.deepEqual(f.closes, ['observation']); assert.deepEqual(f.commands, []);
  // A previously opened store may still reconcile or submit with its retained identity.
  const command = { version: 1, scope, clientCommandId: 'same-command', body: { kind: 'send', text: 'retained' } };
  await opened.value.submit(command);
  assert.equal(f.commands[0], command);
});
test('unsupported operations return typed unavailability without calling transport', async () => {
  const f = fixture({ send: { kind: 'unsupported', reason: 'Historical read-only lane' } });
  const result = await f.source.send(target, { version: 1, scope, clientCommandId: 'never', body: { kind: 'send', text: 'no' } }, new AbortController().signal);
  assert.deepEqual(result, { kind: 'unsupported', reason: 'Historical read-only lane' });
  assert.deepEqual(f.commands, []);
  const denied = fixture({ displayRead: { kind: 'denied', reason: 'Display access denied' } });
  assert.deepEqual(await denied.source.displayRead(target, new AbortController().signal), { kind: 'denied', reason: 'Display access denied' });
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(f.source.status(target, 'command', cancelled.signal), { name: 'AbortError' });
});
test('published browser runtime closes over public packages and excludes native, Node and service-specific inputs', async () => {
  const bundled = await build({ stdin: { contents: "import * as kit from '@openpane/react'; console.log(kit);", resolveDir: new URL('../../../', import.meta.url).pathname },
    bundle: true, write: false, platform: 'browser', metafile: true, logLevel: 'silent' });
  for (const path of Object.keys(bundled.metafile.inputs)) assert(!/(?:node:|\/apps\/|@tauri|crew|birbcrew)/iu.test(path), path);
  const manifest = JSON.parse(await readFile(new URL('../../react/package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.peerDependencies.react, '19.3.1');
  assert.equal(manifest.peerDependencies['react-dom'], '19.3.1');
  assert.deepEqual(Object.keys(manifest.dependencies), ['@openpane/core', '@openpane/shell', 'lit']);
});
