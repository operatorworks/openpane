import { signedUiFixture } from '../support/signed-ui.mjs';
const signing = signedUiFixture();
import { publication } from '../a2ui/transport-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { windowContext } from './window-context-fixture.mjs';
import { WindowCoordinator } from '@openpane/react/application/window-coordinator';
import { ChildUiConnection, NativeMainUiRelay } from '@openpane/react/application/native-ui-relay';
const scope = { hostId: 'host', conversationId: 'chat' };
const context = { role: 'chat', hostId: 'host', profileId: 'profile', brokerInstance: 'broker', label: 'chat', documentIncarnation: 'child', viewId: 'view', scope };
const native = { ...context, version: 1, liveRelay: true, reservation: { scope } };
const state = (display, generation = 0, revision = 0) => signing.snapshot({ version: 1, change: 1, selection: { revision, deliveryGeneration: generation, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } }, bundle: null, envelope: null, transitions: [], fault: null, display });
const page = (subscription, sequence) => ({ kind: 'page', page: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'snapshot', scope, subscriptionId: subscription.subscriptionId, from: subscription.cursor,
  snapshotId: 'snapshot', highWater: sequence, publications: [], next: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'live', epoch: 1, sequence } } });
async function wait(predicate) { for (let n = 0; n < 100; n++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } throw new Error('Native cache did not settle'); }

async function nativePlacement(t, overrides = {}) {
  const { browserWindowStorage } = await import('@openpane/react/application/window-storage');
  const coordinator = new WindowCoordinator({ context: { role: 'main', label: 'main', liveRelay: true }, async request(command) {
    if (command.kind === 'lookup') return { kind: 'opening', reservation: { scope: command.scope, viewId: 'view', label: 'chat', transitionId: 'transition', creationAgentId: null, phase: 'source-released', bindingRevision: null, writerGeneration: null, ...overrides } };
    if (command.kind === 'launch') return { kind: 'pending', scope: command.scope, reason: `Waiting for ${command.scope.conversationId}` };
    throw new Error(command.kind);
  } }, undefined, { ...browserWindowStorage, locateEditor: async () => ({ binding: null, legacyViewIds: [] }) });
  return { coordinator, pending: () => coordinator.acquire({ scope, creation: false, agentId: 'agent', agentLabel: 'Agent', carryFrom: null, initialDraft: null },
    { storage: { viewId: 'source' }, holds: () => false, async quiesce() {}, async release() {} }) };
}

test('a native close requested before listener installation replays after installation', async () => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  let install; const held = new Promise(resolve => { install = resolve; }), commands = [], runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, started: false, closed: false, cleanups: [], handledCloseAttempts: new Set(), pendingCloseCancellations: new Set(), closeWakePending: false, snapshot: { closing: false }, listeners: new Set(),
    configurePlacementTracking() {}, uiChanged() {}, async drive() {}, recoveryWake: async () => {},
    ui: { subscribe: () => () => {}, start() {}, getSnapshot: () => ({ state: {}, diagnostic: null }) },
    controller: { subscribe: () => () => {}, async start() {}, getSnapshot: () => ({ lastPlacement: null }), async prepareClose() { commands.push('saved'); }, async dispose() { commands.push('disposed'); } },
    port: { async listen(event) { if (event === 'openpane-close-requested') await held; return () => {}; }, async request(command) { if (command.kind === 'read-close') return { pending: true, attemptId: 'fixture-close' }; assert.equal(command.attemptId, 'fixture-close'); commands.push(command.kind); return {}; } } });
  runtime.start(); await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(commands, []);
  install(); await wait(() => commands.includes('close-ready'));
  assert.deepEqual(commands, ['saved', 'disposed', 'close-ready']);
});

test('main retries failed-placement reporting before settling an assigned native refusal', async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs'), { UiConnection } = await import('./reference-ports.mjs');
  const placement = await nativePlacement(t, { label: 'child', transitionId: 'native', creationAgentId: 'agent' });
  const pending = await placement.pending(), digest = 'a'.repeat(64), transition = { envelope: { requestId: '1:request', deliveryGeneration: 2, selectionRevision: 1, digest }, slot: { transitionId: 'transition', target: { scope } } };
  const ui = Object.create(UiConnection.prototype); let attempts = 0, settled = null;
  ui.getSnapshot = () => ({ state: { context: { revision: { recoveryEpoch: 1, shellArtifactHash: 'a'.repeat(64) } }, selection: { deliveryGeneration: 2, revision: 1 }, bundle: { digest }, transitions: [transition] }, localBuiltin: false, deliveryContext: windowContext('document'), confirmedGeneration: 2,
    validatedVisual: { kind: 'delivery', recoveryEpoch: 1, shellArtifactHash: 'a'.repeat(64), context: windowContext('document'), generation: 2, revision: 1, digest } });
  ui.failPlacement = async () => { attempts++; if (attempts === 1) throw new Error('Lost failure acknowledgement'); };
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, coordinator: placement.coordinator, ui, policyDelivery: JSON.stringify([windowContext('document'), 1, 'a'.repeat(64), 2, 1, digest]), policyScope: scope, snapshot: {}, listeners: new Set(),
    controller: { pendingPlacements: () => [pending], getSnapshot: () => ({ host: { kind: 'ready', metadata: { hostId: 'host' } }, lastPlacement: pending }), settlePlacement(expected, result) { assert.equal(expected, pending); settled = result; return true; } },
    port: { async request(command) { return command.kind === 'reservations' ? [] : { kind: 'opening', reservation: { scope, viewId: 'view', label: 'child', transitionId: 'native', creationAgentId: 'agent', phase: 'failed', bindingRevision: null, writerGeneration: null } }; } } });
  await assert.rejects(runtime.refreshRecovery(), /Lost failure acknowledgement/); assert.equal(settled, null);
  await runtime.refreshRecovery(); assert.equal(attempts, 2); assert.equal(settled.kind, 'refused');
});

test('a hidden child retires reports from superseded appearances', async () => {
  const main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const commands = [];
  const relay = new NativeMainUiRelay({ async request(command) {
    commands.push(command);
    if (command.kind === 'drain-ui') return { children: [{ context, display: null, visible: false, presenceSequence: 1, placement: null }],
      reports: [{ id: 'stale', context, report: { authority: state(null).context, kind: 'rendered', deliveryGeneration: 0, selectionRevision: 0, digest: null, envelope: null, reason: null } }], localBuiltin: false };
    return { ok: true };
  } }, signing.verification);
  const selected = state(null, 1);
  await relay.publish(selected, main, async () => ({ context: selected.context, selection: selected.selection, children: [{ incarnation: 'child', envelope: null, display: null }] }));
  assert.deepEqual(commands.filter(command => command.kind === 'confirm-ui').flatMap(command => command.ids), ['stale']);
});

test('overlapping child presence changes retry the latest subscription after a failed update', async t => {
  const previous = globalThis.document; globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let release, failed = false; const held = new Promise(resolve => { release = resolve; }), attempts = [];
  const child = new ChildUiConnection({ context: native, async request(command) {
    if (command.kind === 'read-ui') return { state: state(null), localBuiltin: false, recoveryFloor: null, context: null };
    if (command.kind === 'presence' && command.display !== null) {
      attempts.push(command.display);
      if (attempts.length === 1) await held;
      else if (!failed) { failed = true; throw new Error('Latest update failed'); }
    }
    return { ok: true };
  } }, signing.verification);
  t.after(() => { release(); child.close(); globalThis.document = previous; });
  child.refresh(); await wait(() => child.getSnapshot().state !== null); await new Promise(resolve => setImmediate(resolve)); attempts.length = 0;
  child.selectScope(scope); child.refreshDisplay();
  assert.equal(attempts.length, 1, 'presence updates are serialized');
  release(); await wait(() => failed);
  child.refresh(); await wait(() => attempts.length === 3);
  assert.notEqual(attempts[0].subscriptionId, attempts[1].subscriptionId);
  assert.deepEqual(attempts[2], attempts[1]);
});


test('a native child advances only its scoped cache cursor, reports presence and ignores an old cached page', async t => {
  const originalDocument = globalThis.document, originalFetch = globalThis.fetch;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  globalThis.fetch = () => { throw new Error('Children must not poll the host UI service'); };
  let child;
  t.after(() => { child?.close(); globalThis.document = originalDocument; globalThis.fetch = originalFetch; });
  const requests = []; let cached = state(null), subscription = null, wake;
  const port = { context: native, async listen(_name, handler) { wake = handler; return () => {}; }, async request(command) {
    requests.push(command);
    if (command.kind === 'read-ui') return { state: cached, localBuiltin: false, recoveryFloor: null, context };
    if (command.kind === 'presence') subscription = command.display;
    return { ok: true };
  } };
  child = new ChildUiConnection(port, signing.verification);
  child.selectScope(scope); child.start(); await wait(() => subscription !== null && requests.some(request => request.kind === 'read-ui'));
  cached = state(page(subscription, 8)); wake(); await wait(() => subscription.cursor?.sequence === 8);
  assert.equal(child.getSnapshot().displayView.kind, 'ready');
  const presenceCount = requests.filter(request => request.kind === 'presence').length;
  wake(); await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(requests.filter(request => request.kind === 'presence').length, presenceCount, 'old native cache does not advance or create a wake loop');
  assert.throws(() => child.selectScope({ ...scope, conversationId: 'foreign' }), /assigned surfaces/);
  const oldId = subscription.subscriptionId; child.refreshDisplay(); await wait(() => subscription.subscriptionId !== oldId);
  assert.equal(subscription.cursor, null); assert.equal(child.getSnapshot().displayView.kind, 'loading');
});

test('native appearance report failure preserves successfully delivered surfaces', async t => {
  const originalDocument = globalThis.document;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let subscription, cached = state(null), reportAttempts = 0;
  const child = new ChildUiConnection({ context: native, async request(command) {
    if (command.kind === 'presence') subscription = command.display;
    if (command.kind === 'read-ui') return { state: cached, localBuiltin: false, recoveryFloor: null, context };
    if (command.kind === 'report-ui') { reportAttempts++; throw new Error('Appearance report refused'); }
    return { ok: true };
  } }, signing.verification);
  t.after(() => { child.close(); globalThis.document = originalDocument; });
  child.selectScope(scope);
  await wait(() => child.getSnapshot().deliveryContext !== null);
  const batch = page(subscription, 1);
  batch.page.publications.push(publication({ target: scope }));
  const envelope = { requestId: 'initial', deliveryGeneration: 0, selectionRevision: 0, digest: null };
  cached = signing.snapshot({ ...state(batch), envelope });
  child.refresh();
  await wait(() => child.getSnapshot().displayView.kind === 'ready');
  await assert.rejects(child.failed(child.getSnapshot().state, 'Fixture appearance failure'), /Appearance report refused/);
  child.refresh();
  await wait(() => reportAttempts === 2 && child.getSnapshot().diagnostic === 'Appearance report refused');
  assert.equal(child.getSnapshot().displayView.kind, 'ready');
  assert.deepEqual(child.getSnapshot().displayView.publications, batch.page.publications);
  cached = { ...cached, envelope: { ...cached.envelope, requestId: 'replacement' } };
  child.refresh();
  await wait(() => child.getSnapshot().state?.envelope?.requestId === 'replacement');
  assert.equal(reportAttempts, 2);
});

test('the native main relay forwards exact child subscriptions and refuses a cross-scope display cache', async () => {
  const main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const subscription = { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null }, commands = [];
  const port = { async request(command) { commands.push(command); if (command.kind === 'drain-ui') return { children: [{ context, display: subscription, visible: true, presenceSequence: 1, placement: null }], reports: [], localBuiltin: false }; return { ok: true }; } };
  const relay = new NativeMainUiRelay(port, signing.verification);
  const response = page(subscription, 8);
  assert.equal(await relay.publish(state(null), main, async request => {
    assert.deepEqual(request.children[0].display, subscription);
    return { context: state(null).context, selection: state(null).selection, children: [{ incarnation: 'child', envelope: null, display: response }] };
  }), false);
  assert.deepEqual(commands.find(command => command.kind === 'publish-ui').children[0].display, response);
  await assert.rejects(relay.publish(state(null), main, async () => ({ context: state(null).context, selection: state(null).selection, children: [{ incarnation: 'child', envelope: null, display: { ...response, page: { ...response.page, scope: { ...scope, conversationId: 'other' } } } }] })), /Foreign native display/);
});


test('child placement notices retain the exact durable request ID and pending result for later settlement', async () => {
  let request, noticed;
  const coordinator = new WindowCoordinator({ context: native, async request(command) { if (command.kind === 'intent-context') return { epoch: 1, pendingCarryRequests: [] }; request = command; return { sourceScope: scope, requestId: command.requestId, action: command.action, result: null, target: null }; } });
  coordinator.observeIntent((result, requestId) => { noticed = { result, requestId }; });
  const result = await coordinator.delegateCreate('agent', false);
  assert.equal(result.kind, 'pending'); assert.equal(noticed.result, result);
  assert.equal(noticed.requestId, request.requestId); assert.equal(request.kind, 'placement-intent');
  assert.deepEqual(request.action, { kind: 'create', agentId: 'agent', carry: false });
});


test('cleanup failure after successful save reopens the saved editor after cancelling native close', async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  const commands = [], originalWindow = globalThis.window; let reloaded = 0;
  globalThis.window = { location: { reload() { reloaded++; } } }; t.after(() => { globalThis.window = originalWindow; });
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { closed: false, controller: { async prepareClose() {}, async dispose() { throw new Error('Cleanup failed after save'); } },
    port: { async request(command) { assert.equal(command.attemptId, 'fixture-close'); commands.push(command.kind); } }, handledCloseAttempts: new Set(), pendingCloseCancellations: new Set(), closeWakePending: false, snapshot: { closing: false, placementNotice: null }, listeners: new Set() });
  await runtime.closeWindow('fixture-close'); assert.deepEqual(commands, ['close-cancelled']); assert.equal(reloaded, 1); assert.match(runtime.snapshot.placementNotice, /saved editor is reopening/);
});

test('a native child retries an unconfirmed card cursor when the cached page is unchanged', async t => {
  const originalDocument = globalThis.document;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let child; t.after(() => { child?.close(); globalThis.document = originalDocument; });
  let wake, cached = state(null), subscription = null, rejected = false; const attempts = [];
  const port = { context: native, async listen(_name, handler) { wake = handler; return () => {}; }, async request(command) {
    if (command.kind === 'read-ui') return { state: cached, localBuiltin: false, recoveryFloor: null, context };
    if (command.kind === 'presence') {
      attempts.push(command.display);
      if (command.display?.cursor?.kind === 'snapshot' && !rejected) { rejected = true; throw new Error('Presence reply lost'); }
      subscription = command.display;
    }
    return { ok: true };
  } };
  child = new ChildUiConnection(port, signing.verification); child.selectScope(scope); child.start(); await wait(() => subscription !== null && wake && attempts.length >= 2);
  const first = page(subscription, 8); first.page.next = { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'snapshot', snapshotId: 'snapshot', highWater: 8, after: 1 };
  first.page.publications = [publication()];
  cached = state(first); wake(); await wait(() => rejected);
  assert.equal(subscription.cursor, null); wake(); await wait(() => subscription.cursor?.kind === 'snapshot');
  assert.equal(attempts.filter(item => item?.cursor?.kind === 'snapshot').length, 2);
});

test('a malformed child report is retired without blocking a healthy sibling receipt', async () => {
  const main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const commands = [], posted = [], valid = { authority: state(null).context, kind: 'rendered', deliveryGeneration: 0, selectionRevision: 0, digest: null, envelope: null, reason: null };
  let reports = [{ id: 'bad', context, report: { ...valid, kind: 'failed', reason: '' } }, { id: 'good', context, report: valid }];
  const port = { async request(command) {
    commands.push(command);
    if (command.kind === 'drain-ui') return { children: [{ context, display: null, visible: true, presenceSequence: 1, placement: null }], reports, localBuiltin: false };
    if (command.kind === 'confirm-ui') reports = reports.filter(report => !command.ids.includes(report.id));
    return { ok: true };
  } };
  const relay = new NativeMainUiRelay(port, signing.verification), post = async request => { posted.push(request); return request.op === 'relay' ? { context: state(null).context, selection: state(null).selection, children: [{ incarnation: 'child', envelope: null, display: null }] } : {}; };
  await relay.publish(state(null), main, post); await relay.publish(state(null), main, post);
  assert.deepEqual(reports, []); assert.equal(posted.filter(request => request.op === 'paint').length, 1);
  assert.deepEqual(commands.filter(command => command.kind === 'confirm-ui').flatMap(command => command.ids), ['bad', 'good']);
});

test('a visible child omitted by a relay byte budget requests another page even when earlier children are caught up', async () => {
  const main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const children = Array.from({ length: 9 }, (_, index) => {
    const scoped = { ...scope, conversationId: `chat-${index}` }, child = { ...context, scope: scoped, label: `chat-${index}`, viewId: `view-${index}`, documentIncarnation: `child-${index}` };
    return { context: child, visible: true, presenceSequence: index + 1, placement: null, display: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope: scoped, subscriptionId: `sub-${index}`, cursor: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'live', epoch: 1, sequence: 0 } } };
  });
  const relay = new NativeMainUiRelay({ async request(command) { return command.kind === 'drain-ui' ? { children, reports: [], localBuiltin: false } : { ok: true }; } }, signing.verification);
  let pass = 0;
  const post = async () => ({ context: state(null).context, selection: state(null).selection, children: children.map((child, index) => ({ incarnation: child.context.documentIncarnation, envelope: null,
    display: pass === 0 && index === 8 ? null : { kind: 'page', page: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'changes', scope: child.display.scope, subscriptionId: child.display.subscriptionId, from: child.display.cursor, highWater: 0, changes: [], next: child.display.cursor } } })) });
  assert.equal(await relay.publish(state(null), main, post), true); pass++;
  assert.equal(await relay.publish(state(null), main, post), false);
});

test('a second explicit native restore arriving during the first save is processed after it settles', async () => {
  const { WindowRuntime, MainUiConnection } = await import('./reference-ports.mjs');
  let sequence = 1, pending = true, release; const first = new Promise(resolve => { release = resolve; }), calls = [];
  const ui = Object.create(MainUiConnection.prototype);
  ui.getSnapshot = () => ({ deliveryContext: null });
  ui.restoreNative = async current => { calls.push(current); if (current === 1) await first; if (current === sequence) pending = false; return true; };
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, ui, port: { async request() { return { initiator: null, pending, sequence, hostId: 'host', profileId: 'profile' }; } }, nativeRecoverySeen: null, nativeRecoveryTask: null, snapshot: {}, listeners: new Set() });
  const firstWake = runtime.recoveryWake(); await wait(() => calls.length === 1);
  sequence = 2; const secondWake = runtime.recoveryWake(); release(); await Promise.all([firstWake, secondWake]);
  assert.deepEqual(calls, [1, 2]); assert.equal(pending, false);
});

test('a wake that first sees a newer native sequence queues behind a manual restore already saving', async t => {
  const { WindowRuntime, MainUiConnection } = await import('./reference-ports.mjs');
  const { UiConnection } = await import('@openpane/react/application/ui-connection');
  const original = UiConnection.prototype.requestRecovery; let sequence = 0, pending = false, release; const gate = new Promise(resolve => { release = resolve; }), calls = [];
  UiConnection.prototype.requestRecovery = async function(originator) { calls.push(originator.sequence); if (calls.length === 1) await gate; await this.recovered(originator, 1, { hostId: 'host', profileId: 'profile' }); return { recorded: true, host: { hostId: 'host', profileId: 'profile' }, basis: 'receipt' }; };
  t.after(() => { release(); UiConnection.prototype.requestRecovery = original; });
  const port = { context: { liveRelay: true, role: 'main', brokerInstance: 'broker' }, async request(command) {
    if (command.kind === 'restore-builtin') { pending = true; return { sequence: ++sequence, hostId: 'host', profileId: 'profile' }; }
    if (command.kind === 'read-recovery') return { initiator: null, pending, sequence, hostId: 'host', profileId: 'profile' };
    if (command.kind === 'scope-recovery') return { admission: 'accepted' };
    if (command.kind === 'confirm-recovery') { if (sequence === command.sequence) pending = false; return {}; }
    throw new Error(command.kind);
  } };
  const ui = new MainUiConnection(port), manual = ui.restore(); await wait(() => calls.length === 1);
  sequence++; pending = true;
  const runtime = Object.create(WindowRuntime.prototype); Object.assign(runtime, { context: port.context, port, ui, nativeRecoverySeen: null, nativeRecoveryTask: null, snapshot: {}, listeners: new Set() });
  const waking = runtime.recoveryWake(); await new Promise(resolve => setImmediate(resolve)); release(); await Promise.all([manual, waking]);
  assert.deepEqual(calls, [1, 2]); assert.equal(pending, false);
});

for (const opening of [false, true]) test(`main settles a catalog placement only after the current child is ready (opening ${opening})`, async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  const { fixture } = await import('./controller-fixture.mjs');
  const { coordinator } = await nativePlacement(t);
  const f = fixture({ placement: coordinator }); t.after(() => f.app.dispose());
  await f.app.start(); await f.app.open(scope);
  const pending = f.app.getSnapshot().lastPlacement;
  const reservation = { scope, viewId: 'view', label: 'chat', transitionId: 'transition', creationAgentId: null, phase: 'target-ready', bindingRevision: 1, writerGeneration: 1 };
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, controller: f.app, coordinator, port: { async request(command) { return command.kind === 'reservations' ? [] : { kind: opening ? 'opening' : 'ready', reservation }; } },
    snapshot: { recovery: { kind: 'none' }, placementNotice: pending.reason }, listeners: new Set(), policyScope: scope });
  await runtime.refreshRecovery();
  assert.deepEqual(f.app.getSnapshot().lastPlacement, opening ? pending : { kind: 'detached', scope, label: 'chat' });
  assert.equal(runtime.snapshot.placementNotice, opening ? pending.reason : null);
  assert.equal(runtime.policyScope, opening ? scope : null);
});

test('a late ready lookup cannot clear a newer main placement or its notice', async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  const { fixture } = await import('./controller-fixture.mjs');
  const { coordinator } = await nativePlacement(t);
  const f = fixture({ placement: coordinator }); t.after(() => f.app.dispose());
  await f.app.start(); await f.app.open(scope);
  let release, entered; const gate = new Promise(resolve => { release = resolve; }), reading = new Promise(resolve => { entered = resolve; });
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, controller: f.app, coordinator, port: { async request(command) {
    if (command.kind === 'reservations') return [];
    entered(); await gate; return { kind: 'ready', reservation: { scope, viewId: 'view', label: 'chat', transitionId: 'transition', creationAgentId: null, phase: 'target-ready', bindingRevision: 1, writerGeneration: 1 } };
  } }, snapshot: { recovery: { kind: 'none' }, placementNotice: 'Waiting for chat' }, listeners: new Set() });
  const refreshing = runtime.refreshRecovery(); await reading;
  const newer = { ...scope, conversationId: 'newer' }; await f.app.open(newer); runtime.snapshot.placementNotice = 'Waiting for newer';
  const expected = f.app.getSnapshot().lastPlacement; release(); await refreshing;
  assert.equal(f.app.getSnapshot().lastPlacement, expected); assert.equal(runtime.snapshot.placementNotice, 'Waiting for newer');
});

test('main reconciles a native restore already pending before its wake listener is installed', async () => {
  const { WindowRuntime, MainUiConnection } = await import('./reference-ports.mjs');
  let install, reads = 0, pending = true; const installed = new Promise(resolve => { install = resolve; }), restored = [];
  const ui = Object.create(MainUiConnection.prototype);
  Object.assign(ui, { subscribe() { return () => {}; }, start() {}, getSnapshot: () => ({ state: {}, diagnostic: null, deliveryContext: null }), async restoreNative(sequence) { restored.push(sequence); pending = false; return true; } });
  const runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { context: { role: 'main' }, started: false, closed: false, cleanups: [], recoveryDirty: false, nativeRecoverySeen: null, nativeRecoveryTask: null,
    configurePlacementTracking() {}, uiChanged() {}, async drive() {}, ui, controller: { subscribe() { return () => {}; }, async start() {}, getSnapshot: () => ({ lastPlacement: null }) },
    port: { async listen(event) { if (event === 'openpane-ui-wakeup') await installed; return () => {}; }, async request(command) { if (command.kind === 'read-close') return { pending: false, attemptId: null }; assert.equal(command.kind, 'read-recovery'); reads++; return { initiator: null, pending, sequence: 3, hostId: 'host', profileId: 'profile' }; } } });
  runtime.start(); await new Promise(resolve => setImmediate(resolve)); assert.equal(reads, 0);
  install(); await wait(() => restored.length === 1);
  assert.deepEqual(restored, [3]); assert.equal(pending, false); assert.equal(reads, 2);
});

for (const fails of [false, true]) test(`native close drains the latest draft before disposal (write fails ${fails})`, async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  const { fixture } = await import('./controller-fixture.mjs');
  const f = fixture(); t.after(() => f.app.dispose());
  f.views.set('original-view/host', { version: 2, route: scope, pendingCreation: null }); await f.app.start();
  const active = f.app.getSnapshot().active; await active.store.setDraft('Earlier saved text');
  let release, entered; const gate = new Promise(resolve => { release = resolve; }), saving = new Promise(resolve => { entered = resolve; });
  f.behavior.write = async () => { entered(); await gate; if (fails) throw new Error('Latest draft could not be saved'); };
  const writing = active.store.setDraft('Latest unsent edit').catch(error => error.message); await saving;
  const commands = [], runtime = Object.create(WindowRuntime.prototype);
  Object.assign(runtime, { closed: false, controller: f.app, port: { async request(command) { assert.equal(command.attemptId, 'fixture-close'); commands.push(command.kind); } }, handledCloseAttempts: new Set(), pendingCloseCancellations: new Set(), closeWakePending: false, snapshot: { closing: false, placementNotice: null }, listeners: new Set() });
  const closing = runtime.closeWindow('fixture-close'); await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(commands, []);
  release(); await Promise.all([writing, closing]);
  assert.deepEqual(commands, [fails ? 'close-cancelled' : 'close-ready']);
  assert.equal(f.app.getSnapshot().active?.store ?? null, fails ? active.store : null);
  assert.equal(f.drafts.get('original-view/host/chat').draft, fails ? 'Earlier saved text' : 'Latest unsent edit');
  if (fails) assert.match(runtime.snapshot.placementNotice, /Copy any unsaved text/);
});

test('main does not publish mismatched child envelopes and omits its already-consumed display page', async () => {
  const main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const commands = [], subscription = { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null };
  const relay = new NativeMainUiRelay({ async request(command) {
    commands.push(command);
    if (command.kind === 'drain-ui') return { children: [{ context, display: subscription, visible: true, presenceSequence: 1, placement: null }], reports: [], localBuiltin: false };
    return { ok: true };
  } }, signing.verification);
  const envelope = { identity: { installationId: 'host', profileId: 'profile', recoveryEpoch: 1, sequence: 1, deliveryGeneration: 1, shellArtifactHash: 'a'.repeat(64), experienceHash: 'a'.repeat(64) }, requestId: '1:changed', deliveryGeneration: 1, selectionRevision: 1, digest: 'a'.repeat(64) };
  assert.equal(await relay.publish(state(page(subscription, 1)), main, async () => ({ context: state(null).context, selection: state(null).selection, children: [{ incarnation: 'child', envelope, display: page(subscription, 1) }] })), true);
  assert.equal(commands.some(command => command.kind === 'publish-ui'), false);
  await relay.publish(state(page(subscription, 1)), main, async () => ({ context: state(null).context, selection: state(null).selection, children: [{ incarnation: 'child', envelope: null, display: page(subscription, 1) }] }));
  const published = commands.find(command => command.kind === 'publish-ui');
  assert.equal(published.snapshot.display, null); assert.deepEqual(published.children[0].display, page(subscription, 1));
});

test('a definitive assigned creation refusal settles main and exposes same-scope retry in its child', async t => {
  const { WindowRuntime } = await import('./reference-ports.mjs');
  const commands = [], reservation = { scope, viewId: 'view', label: 'chat', transitionId: 'transition', creationAgentId: 'agent', phase: 'failed', bindingRevision: 1, writerGeneration: 1 };
  const runtime = Object.create(WindowRuntime.prototype);
  let current = { busy: false, host: { kind: 'ready', metadata: { hostId: 'host' } }, storageFailure: '', active: null, saved: { pendingCreation: { scope, agentId: 'agent' } }, error: '' };
  const retries = [];
  Object.assign(runtime, { context: { role: 'chat', reservation }, closed: false, processing: false, childReady: false, childRefusalReported: false, recoveryDirty: false,
    controller: { getSnapshot: () => current, async recoverCreation() { current = { ...current, saved: { pendingCreation: null }, error: 'Provider refused creation' }; }, async createReserved(scope, agent) { retries.push({ scope, agent }); } },
    port: { async request(command) { commands.push(command); } }, snapshot: { canRetryCreation: false }, listeners: new Set(), async syncDraftCarries() {} });
  await runtime.drive(); assert.equal(commands[0].kind, 'creation-refused'); assert.equal(commands.some(command => command.kind === 'ready'), false);
  assert.equal(runtime.snapshot.canRetryCreation, true); runtime.drive = async () => {};
  await runtime.retryAssignedCreation(); assert.deepEqual(retries, [{ scope, agent: 'agent' }]);
  const placement = await nativePlacement(t, { creationAgentId: 'agent' });
  const pending = await placement.pending(); let settled;
  const main = Object.create(WindowRuntime.prototype);
  Object.assign(main, { context: { role: 'main' }, coordinator: placement.coordinator, ui: { getSnapshot: () => ({ state: null }) }, controller: { pendingPlacements: () => [pending], getSnapshot: () => ({ host: { kind: 'ready', metadata: { hostId: 'host' } }, lastPlacement: pending }), settlePlacement(expected, result) { assert.equal(expected, pending); settled = result; return true; } },
    port: { async request(command) { return command.kind === 'reservations' ? [] : { kind: 'opening', reservation }; } }, snapshot: { recovery: { kind: 'none' } }, listeners: new Set() });
  await main.refreshRecovery(); assert.equal(settled.kind, 'refused'); assert.match(settled.reason, /unsent draft is preserved/);
});


test('the last first-message check reads current native policy synchronously', () => {
  const coordinator = new WindowCoordinator({ context: { role: 'main', liveRelay: true } });
  assert.equal(coordinator.canAutomaticallySend(), true);
  coordinator.setPresentation({ navigation: 'rail', chats: 'separate', chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } });
  assert.equal(coordinator.canAutomaticallySend(), false);
  coordinator.setPresentation(null); assert.equal(coordinator.canAutomaticallySend(), true);
});

test('a delayed child report cannot replace confirmation of a newer delivery', async t => {
  const previous = globalThis.document; globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let release, entered; const held = new Promise(resolve => { release = resolve; }), reporting = new Promise(resolve => { entered = resolve; });
  let cached = state(null), reports = 0;
  const child = new ChildUiConnection({ context: native, async request(command) {
    if (command.kind === 'read-ui') return { state: cached, localBuiltin: false, recoveryFloor: null, context };
    if (command.kind === 'report-ui' && reports++ === 0) { entered(); await held; }
    return { ok: true };
  } }, signing.verification);
  t.after(() => { release(); child.close(); globalThis.document = previous; });
  child.refresh(); await wait(() => child.getSnapshot().state !== null);
  const old = child.rendered(child.getSnapshot().state); await reporting;
  cached = state(null, 1, 1);
  child.refresh(); await wait(() => child.getSnapshot().state?.selection.deliveryGeneration === 1);
  await child.rendered(child.getSnapshot().state); assert.equal(child.getSnapshot().confirmedGeneration, 1);
  release(); await old; assert.equal(child.getSnapshot().confirmedGeneration, 1);
});


test('a relay response binds even a late child without an envelope to the host-staged appearance', async t => {
  const { uiServiceFixture } = await import('../support/ui-service.mjs');
  const { experienceBundle } = await import('./experience-test-support.mjs');
  const { randomUUID } = await import('node:crypto');
  const f = await uiServiceFixture(t), store = f.facade;
  const meta = await store.context(), main = { ...context, role: 'main', label: 'main', documentIncarnation: 'main', profileId: meta.profileId }; delete main.scope;
  const child = { ...context, profileId: meta.profileId }, commands = []; let sequence = 0;
  const read = async presenceSequence => store.execute({ op: 'state', authority: (await store.context()).context, context: main, visible: true, nativePlacement: true, presenceSequence, afterContext: null, wakeToken: null, waitMs: 0 });
  const apply = async (bundle, expectedRevision) => store.execute({ op: 'apply', authority: (await store.context()).context, requestId: `${meta.requestEpoch}:${randomUUID()}`, expectedRevision, bundle });
  await read(1); await apply(experienceBundle({ id: 'old-relay' }), 0); const old = await read(2);
  const latest = experienceBundle({ id: 'new-relay' }); await apply(latest, 1);
  const relay = new NativeMainUiRelay({ async request(command) {
    commands.push(command); return command.kind === 'drain-ui' ? { children: [{ context: child, display: null, visible: true, presenceSequence: ++sequence, placement: null }], reports: [], localBuiltin: false } : {};
  } }, async () => f.verify);
  assert.equal(await relay.publish(old, main, request => store.execute(request)), true);
  assert.equal(commands.filter(command => command.kind === 'publish-ui').length, 0, 'B must not be delivered when host pinned C');
  const current = await read(3); await relay.publish(current, main, request => store.execute(request));
  const published = commands.find(command => command.kind === 'publish-ui');
  assert.equal(published.snapshot.bundle.digest, latest.digest); assert.equal(published.children[0].envelope, null);
});
