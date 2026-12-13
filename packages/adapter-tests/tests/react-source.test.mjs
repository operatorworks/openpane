import { assertNoServiceDependency } from '../../../scripts/lib/library-boundaries.mjs';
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
    async metadata() { return { hostId: scope.hostId, agents: [] }; },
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
  const bundled = await build({ loader: { '.png': 'dataurl' }, stdin: { contents: "import * as kit from '@openpane/react'; console.log(kit);", resolveDir: new URL('../../../', import.meta.url).pathname },
    bundle: true, write: false, platform: 'browser', metafile: true, logLevel: 'silent' });
  for (const path of Object.keys(bundled.metafile.inputs)) {
    assertNoServiceDependency(path);
    assert(!/(?:node:|\/apps\/|@tauri)/iu.test(path), path);
  }
  const manifest = JSON.parse(await readFile(new URL('../../react/package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.peerDependencies.react, '19.3.1');
  assert.equal(manifest.peerDependencies['react-dom'], '19.3.1');
  assert.deepEqual(Object.keys(manifest.dependencies), ['@openpane/core', '@openpane/shell', 'lit']);
});

test('qualified sessions preserve frozen adapter receivers and gate list/status', async () => {
  let catalog = 0, reconcile = 0;
  class Adapter {
    #host = 'host';
    async metadata() { return { hostId: this.#host, agents: [] }; }
    async catalog() { catalog++; return []; }
    async reconcile() { reconcile++; return null; }
  }
  const adapter = new Adapter();
  // Own frozen methods exercise Proxy invariants as well as private-field receivers.
  Object.defineProperty(adapter, 'metadata', { value: Adapter.prototype.metadata, enumerable: true });
  Object.freeze(adapter);
  const caps = { ...capabilities(), list: { kind: 'denied', reason: 'No catalog' }, status: { kind: 'unsupported', reason: 'No receipts' } };
  const source = createConversationSource({ connection: adapter, authority, capabilities: caps, readDisplay: async () => [] });
  const session = source.session(authority);
  assert.equal((await session.metadata()).hostId, 'host');
  await assert.rejects(session.catalog(), error => error.kind === 'unavailable' && error.feature === 'list');
  await assert.rejects(session.reconcile(scope, 'id'), error => error.kind === 'unavailable' && error.feature === 'status');
  assert.deepEqual([catalog, reconcile], [0, 0]);
});

test('source rejects foreign ports, captures target scope and cancels a pending read', async () => {
  const f = fixture();
  const caps = capabilities();
  const foreign = createConversationSource({ connection: { ...f.connection, conversation: () => ({ scope: { ...scope, conversationId: 'foreign' } }) }, authority, capabilities: caps, readDisplay: async () => [] });
  assert.throws(() => foreign.open(target, new AbortController().signal), /port scope mismatch/);
  let finish, started;
  const waiting = new Promise(resolve => { started = resolve; });
  const source = createConversationSource({ connection: { ...f.connection, conversation: () => ({ scope, receipt() { started(); return new Promise(resolve => { finish = resolve; }); } }) }, authority, capabilities: caps,
    async readDisplay(captured) { await Promise.resolve(); assert.equal(captured.conversationId, 'chat'); return []; } });
  const mutable = { ...scope };
  const read = source.displayRead({ scope: mutable, authority }, new AbortController().signal);
  mutable.conversationId = 'changed';
  assert.equal((await read).kind, 'available');
  const abort = new AbortController();
  const status = source.status(target, 'id', abort.signal);
  await waiting; abort.abort();
  await assert.rejects(status, { name: 'AbortError' });
  finish(null);
});

test('capability values are validated and captured from declared getters', async () => {
  const f = fixture();
  assert.throws(() => createConversationSource({ connection: f.connection, authority, capabilities: { ...capabilities(), list: { kind: 'invalid', reason: 'Invalid' } }, readDisplay: async () => [] }), /Invalid capability/);
  const inherited = Object.create(capabilities());
  const source = createConversationSource({ connection: f.connection, authority, capabilities: inherited, readDisplay: async () => [] });
  assert.equal((await source.list({ hostId: scope.hostId, authority }, null, new AbortController().signal)).kind, 'available');
});

test('store admission reports typed unavailability before journaling and keeps revocation independent', async () => {
  const { createConversationStore } = await import('@openpane/react/store');
  const { storage, projection } = await import('../../../tests/client/support.mjs');
  const f = fixture({ send: { kind: 'unsupported', reason: 'Read only' }, decide: { kind: 'unsupported', reason: 'No approvals' } });
  const drafts = storage();
  const opened = f.source.open(target, new AbortController().signal);
  const store = createConversationStore({ scope, port: opened.value, projection, drafts, createCommandId: () => 'admission-test' });
  await store.ready;
  const writes = drafts.writes.length;
  await assert.rejects(store.send('Keep this text'), error => error.kind === 'unavailable' && error.feature === 'send');
  assert.equal(drafts.writes.length, writes);
  assert.equal(f.commands.length, 0);
  const command = { version: 1, scope, clientCommandId: 'revoke', body: { kind: 'revoke-permission', permissionId: 'permission', scope: 'conversation' } };
  await opened.value.submit(command);
  assert.equal(f.commands[0], command);
  await store.dispose();
});

test('window composition derives its identity from the injected port', async () => {
  const { WindowRuntime } = await import('@openpane/react/application/window-runtime');
  const context = { role: 'main', viewId: 'a' };
  const runtime = new WindowRuntime({ port: { context }, reload() {}, storage: { session: { getItem: () => null } },
    recoveryStorage: { getItem: () => null }, createSource() { assert.fail('Source must not open'); }, requestUi() { assert.fail('Transport must not run'); } });
  assert.equal(runtime.context, context);
});

test('window placement uses injected editor storage and retains its draft without IndexedDB', async () => {
  const { WindowCoordinator } = await import('@openpane/react/application/window-coordinator');
  assert.equal(typeof globalThis.indexedDB, 'undefined');
  const calls = [], draft = { text: 'Memory draft survives placement' };
  const binding = { kind: 'editing', scope, viewId: 'saved-memory-view', revision: 1, writerGeneration: 1 };
  const editor = { viewId: binding.viewId, draft, editorBinding: () => binding, reserveHandoff: async () => binding };
  const storage = {
    async locateEditor(selected) { assert.deepEqual(selected, scope); calls.push('locate'); return { binding, legacyViewIds: [] }; },
    async transferClosed(plan) { assert.equal(plan.sourceViewId, binding.viewId); calls.push('transfer'); return binding; },
    async claimEditor(claim) { assert.equal(claim.viewId, binding.viewId); calls.push('claim'); return editor; },
  };
  const coordinator = new WindowCoordinator(null, () => 'browser:memory-fixture', storage);
  const result = await coordinator.acquire({ scope, creation: false, agentId: 'agent', agentLabel: 'Agent', carryFrom: null, initialDraft: null },
    { storage: { viewId: 'catalog' }, holds: () => false, async quiesce() { assert.fail('Catalog must stay owned'); }, async release() { assert.fail('Catalog must stay owned'); } });
  assert.equal(result.kind, 'inline'); assert.equal(result.view.storage, editor);
  assert.deepEqual(calls, ['locate', 'transfer', 'claim']);
  assert.equal(result.view.storage.draft.text, 'Memory draft survives placement');
});

test('window runtime uses the injected appearance recovery storage without localStorage', async () => {
  const { WindowRuntime } = await import('@openpane/react/application/window-runtime');
  let reads = 0;
  const runtime = new WindowRuntime({ reload() {},
    port: null, storage: { session: { getItem: () => null } },
    recoveryStorage: { getItem() { reads++; return null; }, setItem() { assert.fail('No write before start'); }, removeItem() { assert.fail('No removal before start'); } },
    createSource() { assert.fail('No source before start'); }, requestUi() { assert.fail('No request before start'); },
  });
  assert.equal(reads, 1);
  assert.equal(runtime.ui.getSnapshot().localBuiltin, false);
});





test('source authority is its declared id, including inherited getters', async () => {
  const f = fixture();
  const authorityWithGetter = Object.create({ get id() { return authority.id; } });
  authorityWithGetter.diagnostic = 'adapter detail';
  const source = createConversationSource({ connection: f.connection, authority: authorityWithGetter, capabilities: capabilities(), readDisplay: async () => [] });
  assert.deepEqual(source.authority, authority);
  assert.equal((await source.list({ hostId: scope.hostId, authority }, null, new AbortController().signal)).kind, 'available');
});

test('qualified sessions are enumerable and share normalized display dispatch', async () => {
  const f = fixture();
  const copied = { ...f.source.session(authority) };
  assert.equal(typeof copied.conversation, 'function');
  assert.equal((await copied.metadata()).hostId, scope.hostId);
  await assert.rejects(copied.a2uiAction({ scope: { hostId: 'host' } }), /Unexpected or missing field/);
});

test('catalog rejects a foreign host even on empty pages and exposes its cursor', async () => {
  const f = fixture();
  await assert.rejects(f.source.list({ hostId: 'foreign', authority }, null, new AbortController().signal), /host mismatch/);
  const page = await f.source.list({ hostId: scope.hostId, authority }, null, new AbortController().signal);
  assert.deepEqual(page.value, { entries: [{ scope, provider: null, preview: null }], after: null });
});


test('carry settlement advances opaque cursors without IndexedDB ordering', async () => {
  const { WindowRuntime } = await import('@openpane/react/application/window-runtime');
  assert.equal(typeof globalThis.indexedDB, 'undefined');
  const runtime = new WindowRuntime({ port: { context: { role: 'main', viewId: 'main' } }, reload() {},
    storage: { session: { getItem: () => null } }, recoveryStorage: { getItem: () => null }, createSource() { assert.fail('No start'); }, requestUi() { assert.fail('No request'); } });
  let drives = 0;
  runtime.recoveryDirty = false;
  runtime.drive = async () => { drives++; };
  runtime.carrySettlementAfter = 'a';
  runtime.finishProcessing('z');
  await Promise.resolve();
  assert.equal(drives, 1, 'lexically smaller opaque tokens still advance');
  runtime.finishProcessing('a');
  await Promise.resolve();
  assert.equal(drives, 1, 'unchanged tokens do not spin');
});


test('published stylesheet follows new transitive imports without a build-script list', async t => {
  const { mkdtemp, cp, appendFile, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { buildReactStyles } = await import('../../../scripts/lib/react-styles.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'openpane-css-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(new URL('../../react/src', import.meta.url), join(directory, 'src'), { recursive: true });
  await appendFile(join(directory, 'src/styles.css'), "@import './additional.css';\n");
  await writeFile(join(directory, 'src/additional.css'), '.transitive-regression { color: red; }');
  await buildReactStyles(directory);
  assert.match(await readFile(join(directory, 'dist/styles.css'), 'utf8'), /\.transitive-regression/);
});

test('qualification retains permission revocation in metadata and conversation agents', async () => {
  const f = fixture(), agent = { commands: ['send', 'approve', 'cancel', 'revoke-permission'], frontendOffers: 'unsupported' };
  f.connection.metadata = async () => ({ hostId: scope.hostId, agents: [agent] });
  f.connection.conversationAgent = async () => agent;
  assert.deepEqual((await f.source.session(authority).metadata()).agents[0].commands, agent.commands);
  assert.deepEqual((await f.source.session(authority).conversationAgent(scope)).commands, agent.commands);
});

test('capability results capture prototype-backed discriminants and payloads', async () => {
  class Available { get kind() { return 'available'; } get value() { return true; } }
  class Denied { get kind() { return 'denied'; } get reason() { return 'No sending'; } }
  const f = fixture({ list: new Available(), send: new Denied() });
  assert.equal((await f.source.list({ hostId: 'host', authority }, null, new AbortController().signal)).kind, 'available');
  assert.deepEqual(await f.source.send(target, { scope, body: { kind: 'send' } }, new AbortController().signal), { kind: 'denied', reason: 'No sending' });
});

test('explicit commands preserve every opening refusal as a capability result', async () => {
  for (const kind of ['denied', 'unsupported', 'unavailable']) {
    const refusal = { kind, reason: 'Opening refused' }, f = fixture({ open: refusal });
    for (const [method, body] of [['send', { kind: 'send', text: 'x' }], ['decide', { kind: 'approve' }], ['cancel', { kind: 'cancel' }]]) {
      assert.deepEqual(await f.source[method](target, { scope, clientCommandId: 'id', body }, new AbortController().signal), refusal);
    }
    assert.equal(f.commands.length, 0);
  }
});

test('cancellation stops undispatched catalog work and queued observation callbacks', async () => {
  const f = fixture(), abort = new AbortController(); let finish, catalogs = 0;
  f.connection.metadata = () => new Promise(resolve => { finish = resolve; });
  f.connection.catalog = async () => { catalogs++; return []; };
  const listed = f.source.list({ hostId: 'host', authority }, null, abort.signal);
  abort.abort(); await assert.rejects(listed, { name: 'AbortError' });
  finish({ hostId: 'host', agents: [] }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(catalogs, 0);
});

test('observation cancellation suppresses already queued callbacks', async () => {
  const f = fixture(), observation = new AbortController(); let callbacks = 0;
  f.connection.conversation = () => ({ scope, watch(_request, receive) { queueMicrotask(() => receive({ kind: 'snapshot' })); return { close() {}, ended: Promise.resolve({ kind: 'closed' }) }; } });
  f.source.open(target, observation.signal).value.watch({}, async () => { callbacks++; });
  observation.abort(); await Promise.resolve(); assert.equal(callbacks, 0);
});

test('cancelling after command dispatch retains its admission result', async () => {
  const f = fixture(), abort = new AbortController(); let finish;
  const expected = { kind: 'rejected', reason: 'Exact reply' };
  f.connection.conversation = () => ({ scope, submit: () => new Promise(resolve => { finish = resolve; }) });
  const submitted = f.source.send(target, { scope, body: { kind: 'send' } }, abort.signal);
  abort.abort(); finish(expected);
  assert.deepEqual(await submitted, { kind: 'available', value: expected });
});

test('status reads receipts without invoking recovery and validates response identity', async () => {
  const f = fixture(), signal = new AbortController().signal;
  let recovered = 0;
  f.connection.reconcile = async () => { recovered++; return null; };
  await f.source.status(target, 'id', signal); assert.equal(recovered, 0); assert.deepEqual(f.reads, ['id']);
});

test('receipts cannot settle a different command or conversation identity', async () => {
  const f = fixture(), signal = new AbortController().signal;
  const foreign = { scope: { ...scope, conversationId: 'foreign' }, clientCommandId: 'id', state: { kind: 'completed' } };
  f.connection.conversation = () => ({ scope, receipt: async () => foreign, submit: async () => ({ kind: 'receipt', receipt: foreign }) });
  await assert.rejects(f.source.status(target, 'id', signal), /Receipt identity mismatch/);
  await assert.rejects(f.source.send(target, { scope, clientCommandId: 'id', body: { kind: 'send' } }, signal), /Receipt identity mismatch/);
  f.connection.reconcile = async () => ({ ...foreign, scope, clientCommandId: 'other' });
  await assert.rejects(f.source.session(authority).reconcile(scope, 'id'), /Receipt identity mismatch/);
});

test('explicit catalog targets and display publications retain requested identity', async () => {
  const f = fixture(), signal = new AbortController().signal;
  await assert.rejects(f.source.list({ hostId: null, authority }, null, signal), /host identity/);
});

test('display readers cannot return another conversations publications', async () => {
  const f = fixture(), signal = new AbortController().signal;
  const source = createConversationSource({ connection: f.connection, authority, capabilities: capabilities(), readDisplay: async () => [{ scope: { ...scope, conversationId: 'foreign' } }] });
  await assert.rejects(source.displayRead(target, signal), /Display scope mismatch/);
});

test('saved transfer paging accepts an empty opaque cursor', async () => {
  const { WindowRuntime } = await import('@openpane/react/application/window-runtime');
  const runtime = new WindowRuntime({ port: { context: { role: 'main', viewId: 'main' } }, reload() {},
    storage: { session: { getItem: () => null } }, recoveryStorage: { getItem: () => null }, createSource() {}, requestUi() {} });
  let reads = 0;
  runtime.controller = { getSnapshot: () => ({ host: { kind: 'ready', metadata: { hostId: 'host' } } }) };
  runtime.retargetHost = () => {}; runtime.snapshot = { recovery: { kind: 'main', carriesAfter: '' } };
  runtime.refreshRecovery = async () => { reads++; };
  await runtime.moreSavedTransfers(); assert.equal(reads, 1);
});

test('session creation respects unavailable opening', async () => {
  const f = fixture({ open: { kind: 'denied', reason: 'No opening' } }); let creates = 0;
  f.connection.create = async () => { creates++; };
  await assert.rejects(f.source.session(authority).create(scope, 'agent'), /No opening/);
  assert.equal(creates, 0);
});

test('cancellation during port acquisition prevents dispatch', async () => {
  for (const kind of ['send', 'approve', 'cancel']) {
    const f = fixture(), abort = new AbortController(), original = f.connection.conversation;
    f.connection.conversation = requested => { abort.abort(); return original(requested); };
    const operation = kind === 'approve' ? 'decide' : kind;
    await assert.rejects(f.source[operation](target, { scope, body: { kind } }, abort.signal), { name: 'AbortError' });
    assert.deepEqual(f.commands, []);
  }
});
