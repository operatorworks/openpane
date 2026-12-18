import assert from 'node:assert/strict';
import test from 'node:test';
import { revisionSigningBytes } from '@openpane/shell';
import { ChildUiConnection, NativeMainUiRelay } from '@openpane/react/application/native-ui-relay';
import { serviceFixture } from '../support/shell-server.mjs';
async function fixture(t) {
  const f = await serviceFixture(); t.after(() => f.close());
  const initial = await f.service.context(f.profile);
  const state = (epoch, generation) => {
    const unsigned = { ...initial.revision, recoveryEpoch: epoch };
    const context = { revision: { ...unsigned, signature: f.options.signer.sign(revisionSigningBytes(unsigned)) }, cursor: { deliveryGeneration: generation, position: 1 } };
    return { version: 1, context, requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'fixture', counter: 0 },
      selection: { revision: 0, deliveryGeneration: generation, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } }, bundle: null, envelope: null, fault: null, transitions: [], display: null };
  };
  const context = { hostId: 'fixture', profileId: 'profile', brokerInstance: 'broker', role: 'chat', label: 'child', documentIncarnation: 'child', viewId: 'view', scope: { hostId: 'fixture', conversationId: 'conversation' } };
  return { ...f, state, context, verification: async () => value => f.loader.context(value) };
}
async function wait(predicate) { for (let n = 0; n < 100; n++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } assert.fail('Native epoch fixture did not settle'); }
test('native child adopts E+1 lower generation and refuses a late E cache without losing current state', async t => {
  const f = await fixture(t), original = globalThis.document;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let cached = f.state(1, 500);
  const connection = new ChildUiConnection({ context: { ...f.context, version: 1, liveRelay: true }, async request(command) {
    if (command.kind === 'read-ui') return { state: cached, context: f.context, localBuiltin: false, recoveryFloor: null };
    return { ok: true };
  } }, f.verification);
  t.after(() => { connection.close(); globalThis.document = original; });
  connection.refresh(); await wait(() => connection.getSnapshot().state?.selection.deliveryGeneration === 500);
  cached = f.state(2, 1); connection.refresh(); await wait(() => connection.getSnapshot().state?.context.revision.recoveryEpoch === 2);
  assert.equal(connection.getSnapshot().state.selection.deliveryGeneration, 1);
  cached = f.state(1, 999); connection.refresh(); await wait(() => connection.getSnapshot().diagnostic === 'Stale native UI authority');
  assert.equal(connection.getSnapshot().state.context.revision.recoveryEpoch, 2);
});
test('native child enforces epoch floor before generation when cached counters are larger', async t => {
  const f = await fixture(t), original = globalThis.document;
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  let cached = f.state(1, 999);
  const connection = new ChildUiConnection({ context: { ...f.context, version: 1, liveRelay: true }, async request(command) {
    if (command.kind === 'read-ui') return { state: cached, context: f.context, localBuiltin: false, recoveryFloor: { recoveryEpoch: 2, deliveryGeneration: 1 } };
    return { ok: true };
  } }, f.verification);
  t.after(() => { connection.close(); globalThis.document = original; });
  connection.refresh(); await wait(() => connection.getSnapshot().diagnostic === 'Stale native UI recovery floor');
  assert.equal(connection.getSnapshot().state, null);
  cached = f.state(2, 1); connection.refresh(); await wait(() => connection.getSnapshot().state !== null);
  assert.equal(connection.getSnapshot().state.context.revision.recoveryEpoch, 2);
});
test('main relay never publishes mismatched authority or counts old-epoch and hidden reports as paint', async t => {
  const f = await fixture(t), selected = f.state(2, 1), old = f.state(1, 1), commands = [], posts = [];
  const main = { ...f.context, role: 'main', label: 'main', documentIncarnation: 'main' }; delete main.scope;
  const relay = new NativeMainUiRelay({ async request(command) {
    commands.push(command);
    if (command.kind === 'drain-ui') return { children: [{ context: f.context, display: null, placement: null, visible: false, presenceSequence: 1 }], localBuiltin: false,
      reports: [{ id: 'old', context: f.context, report: { authority: old.context, kind: 'rendered', deliveryGeneration: 1, selectionRevision: 0, digest: null, envelope: null, reason: null } },
        { id: 'hidden', context: f.context, report: { authority: selected.context, kind: 'rendered', deliveryGeneration: 1, selectionRevision: 0, digest: null, envelope: null, reason: null } }] };
    return { ok: true };
  } }, f.verification);
  const reply = context => ({ context, selection: selected.selection, children: [{ incarnation: 'child', envelope: null, display: null }] });
  assert.equal(await relay.publish(selected, main, async () => reply(old.context)), true);
  assert.equal(commands.some(command => command.kind === 'publish-ui'), false);
  await relay.publish(selected, main, async request => { posts.push(request); return reply(selected.context); });
  assert.equal(commands.filter(command => command.kind === 'publish-ui').length, 1);
  assert.deepEqual(commands.filter(command => command.kind === 'confirm-ui').flatMap(command => command.ids), ['old']);
  assert.equal(posts.some(request => request.op === 'paint' || request.op === 'ack'), false);
});
