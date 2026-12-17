import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, symlink, link, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { serviceFixture } from '../support/shell-server.mjs';
import { uiServiceFixture } from '../support/ui-service.mjs';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { parseUiRequest } from '../../apps/host/build/tsc/ui-protocol.js';
import { uiFailure } from '../../apps/host/build/tsc/ui-control.js';
import { createExperienceBundle } from '@openpane/shell/experience';
const bundle = id => createExperienceBundle({ schemaVersion: 2, id, label: id, theme: { density: 'comfortable', mode: 'system', light: {}, dark: {} },
  presentation: { home: { kind: 'stack', panes: ['conversations', 'conversation'] }, transcript: 'bubbles', navigation: 'rail', chats: 'inline', chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } }, stylesheet: null, assets: [] }, null, []);
async function fixture(t, { checkScope } = {}) {
  const owner = await uiServiceFixture(t, { installationId: 'host', async authorize(_identity, _operation, scope) {
    if (scope && checkScope && !checkScope(scope)) throw new Error('Scope unavailable');
  } });
  const initial = await owner.facade.context(), operations = new Map(), deliveries = new Map();
  return { path: owner.path, get store() { return owner.facade; },
    async id() { return `${(await owner.facade.context()).requestEpoch}:${randomUUID()}`; },
    window(name = 'main') { return { hostId: 'host', profileId: owner.shell.profile.profileId, role: 'main', brokerInstance: 'browser', label: name, documentIncarnation: randomUUID(), viewId: name }; },
    restart: () => owner.restart(),
    operationContext(id) { return operations.get(id) ?? initial.context; },
    authorityFor(envelope) { const context = deliveries.get(envelope.requestId); if (!context) throw new Error('Missing originating delivery'); return context; },
    async execute(request) {
      if (request.requestId && request.authority && !operations.has(request.requestId)) operations.set(request.requestId, request.authority);
      try {
        const result = await owner.facade.execute(parseUiRequest(request));
        if (result?.receipt && result.context) deliveries.set(result.receipt.requestId, result.context);
        return result;
      } catch (error) { const failure = uiFailure(error); throw Object.assign(new Error(failure.error), { code: failure.code }); }
    },
    state(context, visible = true, presenceSequence = 1, nativePlacement = false) { return owner.facade.execute({ op: 'state', authority: initial.context, context, visible, presenceSequence, nativePlacement, afterContext: null, wakeToken: null, waitMs: 0 }); },
    readDisplay(subscription, limits) { return owner.facade.readDisplay(initial.context, subscription, limits); },
  };
}
const envelope = receipt => Object.fromEntries(['identity', 'requestId', 'deliveryGeneration', 'selectionRevision', 'digest'].map(key => [key, receipt[key]]));
const paint = (f, window, receipt) => f.execute({ op: 'paint', authority: f.authorityFor(receipt), session: window.documentIncarnation, deliveryGeneration: receipt.deliveryGeneration, selectionRevision: receipt.selectionRevision, digest: receipt.digest });
test('reapplying verified bytes repairs a damaged bundle with the same digest', async t => {
  const f = await fixture(t), valid = bundle('repairable');
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: valid });
  const corrupt = new DatabaseSync(f.path);
  try { corrupt.prepare('UPDATE shell_content SET value=? WHERE id=?').run('{broken', valid.digest); } finally { corrupt.close(); }
  (await f.restart());
  assert.equal((await f.store.context()).selection.selected.kind, 'builtin');
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: (await f.store.context()).revision, bundle: valid });
  assert.deepEqual((await f.store.bundle(valid.digest)), valid);
  (await f.restart()); assert.equal((await f.store.context()).selection.selected.digest, valid.digest);
});
test('a resumed native main renews its live children before expiring the receipt cohort', async t => {
  const f = await fixture(t), main = f.window(), child = { ...main, role: 'chat', label: 'child', documentIncarnation: 'child', viewId: 'child', scope: { hostId: 'host', conversationId: 'chat' } };
  let now = Date.now(); t.mock.method(Date, 'now', () => now);
  const state = async sequence => ({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: sequence, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true, liveChildren: ['child'] });
  const relay = async sequence => ({ authority: (await f.store.context()).context, op: 'relay', main, children: [{ context: child, visible: true, presenceSequence: sequence }], departed: [] });
  await f.execute(await state(1)); await f.execute(await relay(1));
  const receipt = (await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 0 })).receipt;
  now += 16000;
  await f.execute(await state(2));
  const resumed = await f.execute(await relay(2));
  assert.deepEqual(resumed.children[0].envelope, envelope(receipt));
  for (const window of [main, child]) {
    await paint(f, window, receipt);
    await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(receipt), result: { kind: 'rendered' } });
  }
  assert.equal((await f.execute({ authority: f.operationContext(receipt.requestId), op: 'status', requestId: receipt.requestId })).outcome, 'all-rendered');
});
test('an existing child paint also settles a later placement resolution in the same receipt', async t => {
  const f = await fixture(t), main = f.window(), scope = { hostId: 'host', conversationId: 'existing' };
  const child = { ...main, role: 'chat', label: 'child', documentIncarnation: 'child', viewId: 'child', scope };
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  await f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [{ context: child, visible: true, presenceSequence: 1 }], departed: [] });
  const base = bundle('existing-child'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const receipt = (await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate })).receipt;
  for (const window of [main, child]) {
    await paint(f, window, receipt);
    await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(receipt), result: { kind: 'rendered' } });
  }
  const transition = receipt.participants.find(participant => participant.slot.kind === 'transition').slot;
  const target = { scope, viewId: 'child', label: 'child', nativeTransitionId: 'native', bindingRevision: 2 };
  await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'placement-reserve', session: main.documentIncarnation, envelope: envelope(receipt), transitionId: transition.transitionId, target });
  await f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [{ context: child, visible: true, presenceSequence: 2, placement: { nativeTransitionId: 'native', bindingRevision: 2 } }], departed: [] });
  assert.equal((await f.execute({ authority: f.operationContext(receipt.requestId), op: 'status', requestId: receipt.requestId })).outcome, 'all-rendered');
});
test('selection and idempotency commit together; stale or conflicting writes preserve the current selection', async t => {
  const f = await fixture(t);
  assert.equal((await f.store.context()).selection.selected.kind, 'builtin');
  const request = { authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('first') };
  const selected = await f.execute(request);
  assert.equal(selected.outcome, 'selected-with-no-clients');
  assert.deepEqual(await f.execute(request), selected);
  await assert.rejects(f.execute({ ...request, bundle: bundle('other') }), /different input/);
  await assert.rejects(f.execute({ ...request, requestId: (await f.id()) }), /Current UI revision is 1/);
  (await f.restart());
  assert.deepEqual(await f.execute(request), selected);
  assert.equal((await f.store.context()).selection.selected.digest, request.bundle.digest);
});
test('paint and placement are independent; refresh captures fixed incarnations and never counts zero clients as rendered', async t => {
  const f = await fixture(t), one = f.window(), hidden = f.window('hidden');
  await f.state(one); await f.state(hidden, false);
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('paint') });
  assert.equal(receipt.participants.length, 2);
  const ack = { authority: f.authorityFor(envelope(receipt)), op: 'ack', session: one.documentIncarnation, envelope: envelope(receipt), result: { kind: 'rendered' } };
  await paint(f, one, receipt);
  assert.equal((await f.execute(ack)).outcome, 'pending');
  assert.deepEqual(await f.execute(ack), await f.execute(ack));
  await assert.rejects(f.execute({ ...ack, session: hidden.documentIncarnation }), /visible/);
  const unrelated = f.window('late'); await f.state(unrelated);
  await assert.rejects(f.execute({ ...ack, session: unrelated.documentIncarnation }), /participant/);
  await f.state(hidden, true, 2); await paint(f, hidden, receipt);
  assert.equal((await f.execute({ ...ack, session: hidden.documentIncarnation })).outcome, 'all-rendered');
  const next = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  assert.equal(next.receipt.selectionRevision, 1); assert.equal(next.receipt.deliveryGeneration, receipt.deliveryGeneration + 1);
  const replacement = { ...one, documentIncarnation: randomUUID() }; await f.state(replacement, true, 3);
  await assert.rejects(f.execute(ack), /Unknown|superseded/);
  const status = await f.execute({ authority: f.operationContext(next.receipt.requestId), op: 'status', requestId: next.receipt.requestId });
  assert.equal(status.receipt.participants[0].visual.kind, 'departed');
});
test('capacity refusal is atomic; reserved builtin recovery and compaction remain available at full normal capacity', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 16; index++) await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: index, bundle: bundle(`bundle-${index}`) });
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 16, bundle: bundle('overflow') }), /capacity/);
  assert.equal((await f.store.context()).revision, 16);
  for (let index = 16; index < 4096; index++) await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 16 });
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 16 }), /capacity/);
  const recovery = { authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:1:${randomUUID()}`, expectedRevision: 16, expectedRecoveryGeneration: 1 };
  const restored = await f.execute(recovery); assert.equal(restored.receipt.digest, null);
  assert.deepEqual(await f.execute(recovery), restored);
  const nextRecovery = { authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:2:${randomUUID()}`, expectedRevision: 17, expectedRecoveryGeneration: 2 };
  await f.execute(nextRecovery); await assert.rejects(f.execute(recovery), /expired/);
  await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 1 });
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: `1:${randomUUID()}`, expectedRevision: 18 }), /expired/);
  const { removed } = await f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 2 }); assert.equal(removed.length, 14);
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 18, bundle: bundle('after-prune') });
});
test('cohort over 32 windows refuses before selection instead of truncating rendering claims', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 33; index++) await f.state(f.window(String(index)));
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('too-many') }), /33 compatible windows/);
  assert.equal((await f.store.context()).revision, 0);
});

test('metadata capacity reserves late failure bytes and never prevents builtin recovery', async t => {
  // Saturating capacity must not expire the receipt's live document cohort.
  const now = Date.now(); t.mock.method(Date, 'now', () => now);
  const f = await fixture(t);
  const windows = Array.from({ length: 32 }, (_, index) => ({ ...f.window(String(index)), viewId: 'view-' + 'x'.repeat(190) }));
  for (const window of windows) await f.state(window);
  let latest = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('metadata') });
  let refused = false;
  for (let index = 0; index < 4096; index++) {
    try { latest = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 }); }
    catch (error) { assert.match(error.message, /capacity/); refused = true; break; }
  }
  assert.equal(refused, true);
  for (const window of windows) await f.execute({ authority: f.authorityFor(envelope(latest.receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(latest.receipt), result: { kind: 'failed', reason: '\u0000'.repeat(500) } });
  const db = new DatabaseSync(f.path, { readOnly: true });
  try { assert.ok(db.prepare('SELECT sum(length(CAST(value AS BLOB))) AS bytes FROM shell_operations').get().bytes <= 32 * 1024 * 1024); }
  finally { db.close(); }
  assert.equal((await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:1:${randomUUID()}`, expectedRecoveryGeneration: 1, expectedRevision: 1 })).receipt.digest, null);
});

test('one main relay registers children, preserves fixed paint cohorts and filters receipt envelopes', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const child = name => ({ ...main, role: 'chat', label: name, documentIncarnation: randomUUID(), viewId: name, scope: { hostId: 'host', conversationId: name } });
  const one = child('one'), hidden = child('hidden');
  const relay = async (children, departed = []) => f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children, departed });
  const present = (context, sequence, visible = true) => ({ context, presenceSequence: sequence, visible });
  await relay([present(one, 1), present(hidden, 1, false)]);
  const context = (await f.store.context());
  const selected = await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${context.recoveryGeneration}:${randomUUID()}`,
    expectedRevision: context.revision, expectedRecoveryGeneration: context.recoveryGeneration });
  assert.equal(selected.receipt.participants.length, 3);
  const late = child('late'), delivered = await relay([present(one, 2), present(hidden, 2, false), present(late, 1)]);
  assert.deepEqual(delivered.children.map(child => child.envelope?.requestId ?? null), [selected.receipt.requestId, selected.receipt.requestId, null]);
  await assert.rejects(f.execute({ authority: f.authorityFor(envelope(selected.receipt)), op: 'ack', session: hidden.documentIncarnation, envelope: envelope(selected.receipt), result: { kind: 'rendered' } }), /visible/);
  await relay([present(one, 3), present(late, 2)], [hidden.documentIncarnation]);
  const status = await f.execute({ authority: f.operationContext(selected.receipt.requestId), op: 'status', requestId: selected.receipt.requestId });
  assert.equal(status.receipt.participants.find(participant => participant.slot.context.label === 'hidden').visual.kind, 'departed');
  await assert.rejects(relay([present(one, 3)]), /Stale/);
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'relay', main: { ...main, documentIncarnation: randomUUID() }, children: [], departed: [] }), /Unregistered/);
});

test('a native transition stays pending after main paints and resolves once to the reserved child incarnation', async t => {
  const f = await fixture(t), main = f.window();
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  const base = bundle('separate'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate });
  assert.equal(receipt.participants.length, 2);
  const transition = receipt.participants.find(item => item.slot.kind === 'transition').slot;
  const env = envelope(receipt), paint = async context => f.execute({ authority: (await f.store.context()).context, op: 'paint', session: context.documentIncarnation, ...Object.fromEntries(Object.entries(env).filter(([key]) => key !== 'requestId' && key !== 'identity')) });
  await paint(main);
  assert.equal((await f.execute({ authority: f.authorityFor(env), op: 'ack', session: main.documentIncarnation, envelope: env, result: { kind: 'rendered' } })).outcome, 'pending');
  const target = { scope: { hostId: 'host', conversationId: 'assigned' }, viewId: 'dedicated', label: 'assigned-child', nativeTransitionId: 'native-transition', bindingRevision: 3 };
  const reserve = { authority: f.authorityFor(env), op: 'placement-reserve', session: main.documentIncarnation, envelope: env, transitionId: transition.transitionId, target };
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: false, presenceSequence: 2, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  await f.execute(reserve); await f.execute(reserve);
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 3, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  await assert.rejects(f.execute({ ...reserve, target: { ...target, viewId: 'replacement' } }), /already fixed/);
  const child = { ...main, role: 'chat', scope: target.scope, viewId: target.viewId, label: target.label, documentIncarnation: randomUUID() };
  const ready = async (context, sequence, revision = 3, visible = false) => f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [{ context, visible, presenceSequence: sequence,
    placement: { nativeTransitionId: target.nativeTransitionId, bindingRevision: revision } }], departed: [] });
  const ignored = await ready(child, 1, 4); assert.equal(ignored.children[0].envelope, null);
  const delivered = await ready(child, 2);
  assert.equal(delivered.children[0].envelope.requestId, receipt.requestId);
  let status = await f.execute({ authority: f.operationContext(receipt.requestId), op: 'status', requestId: receipt.requestId });
  const resolved = status.receipt.participants.find(item => item.slot.kind === 'transition');
  assert.equal(resolved.placement.kind, 'ready'); assert.equal(resolved.slot.resolved.documentIncarnation, child.documentIncarnation); assert.equal(status.outcome, 'pending');
  await assert.rejects(paint(child), /visible/);
  await ready(child, 3, 3, true); await paint(child);
  assert.equal((await f.execute({ authority: f.authorityFor(env), op: 'ack', session: child.documentIncarnation, envelope: env, result: { kind: 'rendered' } })).outcome, 'all-rendered');
  const reloaded = { ...child, documentIncarnation: randomUUID() };
  const late = await ready(reloaded, 4, 3, true); assert.equal(late.children[0].envelope, null);
  await assert.rejects(f.execute({ authority: f.authorityFor(env), op: 'ack', session: reloaded.documentIncarnation, envelope: env, result: { kind: 'rendered' } }), /participant/);
});

test('an empty native catalog must paint before confirming unchanged placement; restart terminates unfinished transitions', async t => {
  const f = await fixture(t), main = f.window();
  const present = async () => f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  await present(); const base = bundle('catalog'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate }), env = envelope(receipt);
  const slot = receipt.participants.find(item => item.slot.kind === 'transition').slot;
  const idle = { authority: f.authorityFor(env), op: 'placement-idle', session: main.documentIncarnation, envelope: env, transitionId: slot.transitionId };
  await assert.rejects(f.execute(idle), /source to paint/);
  await f.execute({ authority: (await f.store.context()).context, op: 'paint', session: main.documentIncarnation, deliveryGeneration: env.deliveryGeneration, selectionRevision: env.selectionRevision, digest: env.digest });
  assert.equal((await f.execute({ authority: f.authorityFor(env), op: 'ack', session: main.documentIncarnation, envelope: env, result: { kind: 'rendered' } })).outcome, 'pending');
  assert.equal((await f.execute(idle)).outcome, 'all-rendered');
  const next = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  assert.deepEqual((await f.store.context()).selection.previousHealthy, { kind: 'experience', digest: separate.digest });
  (await f.restart()); const stopped = await f.execute({ authority: f.operationContext(next.receipt.requestId), op: 'status', requestId: next.receipt.requestId });
  assert.equal(stopped.receipt.participants.find(item => item.slot.kind === 'transition').placement.kind, 'failed'); assert.notEqual(stopped.outcome, 'all-rendered'); assert.notEqual(stopped.outcome, 'pending');
});

test('reserved builtin recovery still commits with all 64 admitted documents present', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 64; i++) await f.state(f.window(`window-${i}`));
  const context = (await f.store.context()), requestId = `recovery:${context.recoveryGeneration}:${randomUUID()}`;
  const result = await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId, expectedRevision: context.revision, expectedRecoveryGeneration: context.recoveryGeneration });
  assert.equal((await f.store.context()).selection.selected.kind, 'builtin');
  assert.equal(result.receipt.participants.length, 64);
  assert.equal((await f.execute({ authority: f.operationContext(requestId), op: 'status', requestId })).receipt.participants.length, 64);
  (await f.restart()); assert.equal((await f.execute({ authority: f.operationContext(requestId), op: 'status', requestId })).receipt.participants.length, 64);
});

test('builtin recovery does not depend on the selected artwork still being readable', async t => {
  const f = await fixture(t), selected = bundle('removed-artwork');
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: selected });
  const database = new DatabaseSync(f.path); database.prepare('DELETE FROM shell_content WHERE id=?').run(selected.digest); database.close();
  const context = (await f.store.context());
  await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${context.recoveryGeneration}:${randomUUID()}`, expectedRevision: context.revision, expectedRecoveryGeneration: context.recoveryGeneration });
  assert.equal((await f.store.context()).selection.selected.kind, 'builtin');
});

test('superseded appearance deliveries terminalize their unfinished native placement', async t => {
  const f = await fixture(t), main = f.window();
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  const base = bundle('superseded-placement'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const first = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate });
  await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  const previous = await f.execute({ authority: f.operationContext(first.receipt.requestId), op: 'status', requestId: first.receipt.requestId });
  assert.equal(previous.outcome, 'superseded');
  assert.equal(previous.receipt.participants.find(p => p.slot.kind === 'transition').placement.kind, 'failed');
});

test('unchanged state and relay polls reuse the validated immutable manifest', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main, true, 1, true);
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('cached-manifest') });
  const readBundle = f.store.shell.service.readExperienceBundle.bind(f.store.shell.service); let reads = 0;
  t.mock.method(f.store.shell.service, 'readExperienceBundle', async (...args) => { reads++; return readBundle(...args); });
  await f.state(main, true, 2); await f.state(main, true, 3);
  const child = { ...f.window('child'), role: 'chat', scope: { hostId: 'host', conversationId: 'child' } };
  await f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [{ context: child, visible: true, presenceSequence: 1 }], departed: [] });
  assert.equal(reads, 0, 'polling already validated immutable data must not re-read and decode its artwork');
});

test('an older native document report cannot replace a reloaded window, even if its first report was delayed', async t => {
  const f = await fixture(t), old = f.window(), current = { ...old, documentIncarnation: randomUUID() };
  await f.state(current, true, 4);
  await assert.rejects(f.state(old, true, 3), /Stale/);
  const receipt = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 0 });
  assert.deepEqual(receipt.receipt.participants.map(item => item.slot.context.documentIncarnation), [current.documentIncarnation]);
  await f.state(current, true, 5);
  await assert.rejects(f.state(old, true, 2), /Stale/);
});

test('late nonparticipant paint does not bless an appearance that the fixed cohort failed', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const selected = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('unconfirmed') });
  const late = f.window('late'); await f.state(late);
  await f.execute({ authority: (await f.store.context()).context, op: 'paint', session: late.documentIncarnation, ...Object.fromEntries(Object.entries(envelope(selected.receipt)).filter(([key]) => key !== 'requestId' && key !== 'identity')) });
  await f.execute({ authority: f.authorityFor(envelope(selected.receipt)), op: 'ack', session: main.documentIncarnation, envelope: envelope(selected.receipt), result: { kind: 'failed', reason: 'Could not paint' } });
  await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  assert.deepEqual((await f.store.context()).selection.previousHealthy, { kind: 'builtin' });
});

test('a valid returning heartbeat preserves its own pending receipt after a delayed poll', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const selected = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 0 });
  const now = Date.now; Date.now = () => now() + 16000;
  try {
    await f.state(main, true, 2); await paint(f, main, selected.receipt);
    assert.equal((await f.execute({ authority: f.authorityFor(envelope(selected.receipt)), op: 'ack', session: main.documentIncarnation, envelope: envelope(selected.receipt), result: { kind: 'rendered' } })).outcome, 'all-rendered');
  } finally { Date.now = now; }
});


test('a failed new appearance keeps the previous painted bundle pinned while another window is pending', async t => {
  const f=await fixture(t), one=f.window('one'),two=f.window('two');await f.state(one);await f.state(two);
  const a=bundle('painted-a'),first=await f.execute({ authority: (await f.store.context()).context,op:'apply',requestId:(await f.id()),expectedRevision:0,bundle:a});
  const env=envelope(first.receipt);await f.execute({ authority: (await f.store.context()).context,op:'paint',session:one.documentIncarnation,deliveryGeneration:env.deliveryGeneration,selectionRevision:env.selectionRevision,digest:env.digest});
  await f.execute({ authority: f.authorityFor(env),op:'ack',session:one.documentIncarnation,envelope:env,result:{kind:'rendered'}});
  const second=await f.execute({ authority: (await f.store.context()).context,op:'apply',requestId:(await f.id()),expectedRevision:1,bundle:bundle('failed-b')});
  await f.execute({ authority: f.authorityFor(envelope(second.receipt)),op:'ack',session:one.documentIncarnation,envelope:envelope(second.receipt),result:{kind:'failed',reason:'Could not paint'}});
  const pruned=await f.execute({ authority: (await f.store.context()).context,op:'prune',requestId:(await f.id()),keep:0});assert.ok(!pruned.removed.includes(a.digest));assert.equal((await f.store.bundle(a.digest)).digest,a.digest);
});

test('an expired replacement lease still fences older document presence', async t => {
  const f=await fixture(t),old=f.window(),current={...old,documentIncarnation:randomUUID()};await f.state(current,true,4);
  const now=Date.now;Date.now=()=>now()+16000;
  try {await assert.rejects(f.state(old,true,3),/Stale/);const result=await f.execute({ authority: (await f.store.context()).context,op:'refresh',requestId:(await f.id()),expectedRevision:0});assert.deepEqual(result.receipt.participants,[]);}finally{Date.now=now;}
});

for(const kind of ['symlink','hardlink','directory'])test(`UI database refuses a ${kind} before touching the conversation database`,async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ui-db-isolation-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const path=join(directory,'ui.sqlite'),hostPath=join(directory,'host.sqlite'),original=new DatabaseSync(hostPath);
  original.exec("PRAGMA journal_mode=WAL;CREATE TABLE sentinel(value TEXT);INSERT INTO sentinel VALUES ('preserve')");original.close();
  if(kind==='symlink')await symlink(hostPath,path);else if(kind==='hardlink')await link(hostPath,path);else await mkdir(path);
  assert.throws(()=>createSqliteShellStore(path, () => {}),/independent.*regular file|separate/);
  const check=new DatabaseSync(hostPath);try{assert.equal(check.prepare('PRAGMA journal_mode').get().journal_mode,'wal');assert.equal(check.prepare('SELECT value FROM sentinel').get().value,'preserve');assert.deepEqual(check.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'ui_%'").all(),[]);}finally{check.close();}
});

test('a valid apply clears the old startup recovery diagnostic',async t=>{
  const f=await fixture(t),bad=bundle('missing-startup');await f.execute({ authority: (await f.store.context()).context,op:'apply',requestId:(await f.id()),expectedRevision:0,bundle:bad});
  const corrupt=new DatabaseSync(f.path);corrupt.prepare('DELETE FROM shell_content WHERE id=?').run(bad.digest);corrupt.close();(await f.restart());
  assert.match((await f.store.context()).fault,/missing or invalid/);await f.execute({ authority: (await f.store.context()).context,op:'apply',requestId:(await f.id()),expectedRevision:(await f.store.context()).revision,bundle:bundle('repaired')});assert.equal((await f.store.context()).fault,null);
});


test('a mismatched child placement hint leaves sibling delivery and presence intact',async t=>{
  const f=await fixture(t),main=f.window(),one={...f.window('one'),role:'chat',scope:{hostId:'host',conversationId:'one'}};
  await f.execute({ authority: (await f.store.context()).context,op:'state',context:main,visible:true,presenceSequence:1,afterContext:null,wakeToken:null,waitMs:0,nativePlacement:true});await f.state(one);
  const base=bundle('isolated-hints'),separate=createExperienceBundle({...base.manifest,presentation:{...base.manifest.presentation,chats:'separate'}},null,[]);
  const selected=await f.execute({ authority: (await f.store.context()).context,op:'apply',requestId:(await f.id()),expectedRevision:0,bundle:separate}),env=envelope(selected.receipt),slot=selected.receipt.participants.find(row=>row.slot.kind==='transition').slot;
  const target={scope:{hostId:'host',conversationId:'two'},viewId:'two',label:'two',nativeTransitionId:'transition',bindingRevision:3};
  const reserve={ authority: f.authorityFor(env),op:'placement-reserve',session:main.documentIncarnation,envelope:env,transitionId:slot.transitionId,target};
  await assert.rejects(f.execute(reserve), /paint/);
  await paint(f,main,selected.receipt); await f.execute(reserve);
  const two={...main,role:'chat',scope:target.scope,viewId:'two',label:'two',documentIncarnation:randomUUID()};
  const relay=async sequence=>f.execute({ authority: (await f.store.context()).context,op:'relay',main,children:[{context:one,visible:true,presenceSequence:sequence+1},{context:two,visible:true,presenceSequence:sequence,placement:{nativeTransitionId:'transition',bindingRevision:4}}],departed:[]});
  await relay(1);const now=Date.now;Date.now=()=>now()+16000;
  try{const reply=await relay(2);assert.equal(reply.children.find(row=>row.incarnation===one.documentIncarnation).envelope.requestId,env.requestId);await paint(f,one,selected.receipt);const status=await f.execute({ authority: f.authorityFor(env),op:'ack',session:one.documentIncarnation,envelope:env,result:{kind:'rendered'}});assert.equal(status.receipt.participants.find(row=>row.slot.kind==='transition').placement.kind,'pending');}finally{Date.now=now;}
});

test('compaction requires explicit abandonment of pending waits and replays its exact latest CAS result after restart', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const applied = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('compact-pending') });
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 1 }), /abandon-waits/);
  assert.equal((await f.store.context()).requestEpoch, 1);
  assert.equal((await f.execute({ authority: f.operationContext(applied.receipt.requestId), op: 'status', requestId: applied.receipt.requestId })).outcome, 'pending');
  const request = { authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 1, abandonWaits: true }, result = await f.execute(request);
  assert.equal(result.epoch, 2); assert.equal(result.previousEpoch, 1); assert.equal(result.abandonedWaits, true);
  (await f.restart()); assert.deepEqual(await f.execute(request), result);
  await assert.rejects(f.execute({ ...request, abandonWaits: false }), /changed abandon-waits/);
  await assert.rejects(f.execute({ authority: f.operationContext(applied.receipt.requestId), op: 'status', requestId: applied.receipt.requestId }), /expired/);
  const next = await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 2 }); assert.equal(next.epoch, 3);
  await assert.rejects(f.execute(request), /already advanced/);
});

test('compaction preserves reserved recovery replay and explicit abandonment never marks its participants rendered', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const request = { authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:1:${randomUUID()}`, expectedRevision: 0, expectedRecoveryGeneration: 1 };
  const pending = await f.execute(request); assert.equal(pending.outcome, 'pending');
  await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 1 });
  assert.deepEqual(await f.execute(request), pending);
  await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 2, abandonWaits: true });
  const retained = await f.execute(request);
  assert.equal(retained.outcome, 'partial'); assert.equal(retained.receipt.participants[0].visual.kind, 'departed');
  (await f.restart()); assert.deepEqual(await f.execute(request), retained);
});

test('a rendered acknowledgement cannot confirm a delivery before that document reports its matching paint', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const applied = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('paint-required') });
  const ack = { authority: f.authorityFor(envelope(applied.receipt)), op: 'ack', session: main.documentIncarnation, envelope: envelope(applied.receipt), result: { kind: 'rendered' } };
  await assert.rejects(f.execute(ack), /paint/i); assert.equal((await f.execute({ authority: f.operationContext(applied.receipt.requestId), op: 'status', requestId: applied.receipt.requestId })).outcome, 'pending');
  await f.execute({ authority: (await f.store.context()).context, op: 'paint', session: main.documentIncarnation, deliveryGeneration: applied.receipt.deliveryGeneration, selectionRevision: applied.receipt.selectionRevision, digest: applied.receipt.digest });
  assert.equal((await f.execute(ack)).outcome, 'all-rendered');
});

test('a child refused at presence capacity does not block already admitted relay participants', async t => {
  const f = await fixture(t), main = f.window(); await f.state(main);
  const child = name => ({ ...main, role: 'chat', label: name, documentIncarnation: randomUUID(), viewId: name, scope: { hostId: 'host', conversationId: name } });
  const existing = child('existing'), extra = child('extra');
  const present = (context, presenceSequence) => ({ context, presenceSequence, visible: true });
  await f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [present(existing, 1)], departed: [] });
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('admission-capacity') });
  for (let index = 0; index < 62; index++) await f.state(f.window(`other-${index}`));
  const delivered = await f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [present(existing, 2), present(extra, 1)], departed: [] });
  assert.deepEqual(delivered.children.map(row => row.envelope?.requestId ?? null), [receipt.requestId, null]);
  await paint(f, main, receipt); await paint(f, existing, receipt);
  for (const context of [main, existing]) await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'ack', session: context.documentIncarnation, envelope: envelope(receipt), result: { kind: 'rendered' } });
  assert.equal((await f.execute({ authority: f.operationContext(receipt.requestId), op: 'status', requestId: receipt.requestId })).outcome, 'all-rendered');
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'relay', main, children: [present(existing, 2)], departed: [] }), /Stale/);
});

for (const table of ['shell_operations', 'shell_profiles']) test(`automatic SQLite rollback of ${table} also restores the live selection`, async t => {
  const f = await fixture(t), database = new DatabaseSync(f.path), selected = bundle(`automatic-rollback-${table.replaceAll('_', '-')}`);
  t.after(() => database.close());
  database.exec(`CREATE TRIGGER reject_apply BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ROLLBACK,'injected automatic rollback'); END`);
  const request = { authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: selected };
  await assert.rejects(f.execute(request));
  assert.equal((await f.store.context()).revision, 0); assert.equal((await f.store.context()).selection.selected.kind, 'builtin');
  database.exec('DROP TRIGGER reject_apply');
  await assert.rejects(f.execute({ authority: f.operationContext(request.requestId), op: 'status', requestId: request.requestId }), /not found/i);
  await assert.rejects(f.store.bundle(selected.digest), /missing|unavailable/i);
  (await f.restart()); assert.equal((await f.store.context()).revision, 0);
  const retried = await f.execute(request); assert.equal(retried.receipt.selectionRevision, 1);
});

test('a failed idle catalog appearance does not leave an unreserved placement pending', async t => {
  const f = await fixture(t), main = f.window();
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  const base = bundle('failed-idle'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate });
  const result = await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'ack', session: main.documentIncarnation, envelope: envelope(receipt), result: { kind: 'failed', reason: 'Stylesheet did not load' } });
  assert.notEqual(result.outcome, 'pending'); assert.ok(result.receipt.participants.every(participant => participant.visual.kind === 'failed'));
  await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: 1 });
});

test('an expired main presence cannot complete an idle placement as rendered', async t => {
  const f = await fixture(t), main = f.window();
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  const base = bundle('expired-idle'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const { receipt } = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate });
  await paint(f, main, receipt); await f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'ack', session: main.documentIncarnation, envelope: envelope(receipt), result: { kind: 'rendered' } });
  const transitionId = receipt.participants.find(participant => participant.slot.kind === 'transition').slot.transitionId, now = Date.now;
  Date.now = () => now() + 16000;
  try { await assert.rejects(f.execute({ authority: f.authorityFor(envelope(receipt)), op: 'placement-idle', session: main.documentIncarnation, envelope: envelope(receipt), transitionId }), /placement/i); }
  finally { Date.now = now; }
});

test('unsupported selected and healthy bundles recover once and allow a fresh v2 write without resetting UI data', async t => {
  const { canonicalJson } = await import('@openpane/core');
  const { sha256 } = await import('@openpane/shell');
  for (const mode of ['selected', 'healthy', 'builtin']) {
    const f = await fixture(t), valid = bundle(`valid-${mode}`);
    await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: valid });
    const seeded = await f.store.context();
    if (mode === 'builtin') await f.execute({ authority: seeded.context, op: 'restore', requestId: `recovery:${seeded.recoveryGeneration}:${randomUUID()}`, expectedRevision: seeded.revision, expectedRecoveryGeneration: seeded.recoveryGeneration });
    const before = await f.store.context();
    await f.store.close();
    const db = new DatabaseSync(f.path);
    const old = structuredClone(valid); old.manifest.schemaVersion = 1;
    delete old.manifest.theme.density; delete old.manifest.presentation.home; delete old.manifest.presentation.transcript;
    old.digest = sha256(canonicalJson({ manifest: old.manifest, stylesheet: old.stylesheet, assets: old.assets }));
    const stored = JSON.parse(db.prepare('SELECT value FROM shell_content WHERE id=?').get(valid.digest).value);
    const oldRow = { ...stored, hash: old.digest, bytes: { shellBytes: Buffer.from(JSON.stringify(old)).toString('base64') } };
    db.prepare('INSERT INTO shell_content VALUES (?,?,?,?)').run(db.prepare('SELECT profile FROM shell_profiles').get().profile, old.digest, JSON.stringify(oldRow), Buffer.byteLength(JSON.stringify(oldRow)));
    const state = JSON.parse(db.prepare("SELECT value FROM shell_profiles WHERE id='head'").get().value);
    state.healthy = { shellArtifactHash: state.context.revision.shellArtifactHash, experienceHash: old.digest }; state.previousHealthy = state.healthy;
    if (mode === 'selected') db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(JSON.stringify({ ...oldRow, hash: valid.digest }), valid.digest);
    db.prepare("UPDATE shell_profiles SET value=? WHERE id='head'").run(JSON.stringify(state));
    db.exec('CREATE TABLE retained_ui_data (value TEXT); INSERT INTO retained_ui_data VALUES (\'kept\')'); db.close();
    (await f.restart());
    const context = (await f.store.context());
    assert.equal(context.revision, before.revision + (mode === 'selected' ? 1 : 0));
    assert.equal(context.selection.selected.kind, mode === 'healthy' ? 'experience' : 'builtin');
    if (mode === 'healthy') {
      assert.equal(context.selection.selected.digest, valid.digest);
      assert.match(context.fault, /selected appearance is unchanged/);
      assert.doesNotMatch(context.fault, /was restored to builtin/);
    }
    assert.equal(context.selection.previousHealthy.kind, 'builtin'); assert.match(context.fault, /unsupported|unavailable/);
    await assert.rejects(f.store.bundle(old.digest), /unsupported|unavailable/i);
    assert.equal((await f.store.context()).revision, context.revision); (await f.restart()); assert.equal((await f.store.context()).revision, context.revision);
    assert.equal((await f.store.context()).fault, context.fault, 'recovery remains visible until an explicit valid selection');
    await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: context.revision });
    assert.equal((await f.store.context()).fault, context.fault);
    (await f.restart()); assert.equal((await f.store.context()).fault, context.fault, 'refresh does not acknowledge an unsupported saved bundle');
    const next = bundle(`next-${mode}`), requestId = (await f.id());
    await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId, expectedRevision: context.revision, bundle: next });
    assert.equal((await f.execute({ authority: f.operationContext(requestId), op: 'status', requestId })).receipt.digest, next.digest);
    (await f.restart()); assert.equal((await f.store.context()).selection.selected.digest, next.digest);
    assert.equal((await f.store.context()).fault, null);
    const inspect = new DatabaseSync(f.path); assert.equal(inspect.prepare('SELECT value FROM retained_ui_data').get().value, 'kept');
    assert.equal(inspect.prepare('SELECT count(*) AS count FROM shell_content WHERE id=?').get(old.digest).count, 1); inspect.close();
  }
});

test('a superseded reservation is an authoritative no-op so an already transferred editor can finish its old handoff', async t => {
  const f = await fixture(t), main = f.window();
  await f.execute({ authority: (await f.store.context()).context, op: 'state', context: main, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0, nativePlacement: true });
  const base = bundle('superseded-handoff'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const a = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: separate });
  await paint(f, main, a.receipt);
  const slot = a.receipt.participants.find(row => row.slot.kind === 'transition').slot;
  const b = await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  const target = { scope: { hostId: 'host', conversationId: 'one' }, viewId: 'one', label: 'one', nativeTransitionId: 'native-A', bindingRevision: 3 };
  const reply = await f.execute({ authority: f.authorityFor(envelope(a.receipt)), op: 'placement-reserve', session: main.documentIncarnation, envelope: envelope(a.receipt), transitionId: slot.transitionId, target });
  assert.equal(reply.outcome, 'superseded');
  const current = await f.execute({ authority: f.operationContext(b.receipt.requestId), op: 'status', requestId: b.receipt.requestId });
  assert.equal(current.receipt.participants.find(row => row.slot.kind === 'transition').slot.target, null);
  assert.equal(current.outcome, 'pending');
});

test('restore context guards host and profile before replay of the same durable operation', async t => {
  const f = await fixture(t), context = (await f.store.context()), request = { authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${context.recoveryGeneration}:${randomUUID()}`, expectedRevision: context.revision, expectedRecoveryGeneration: context.recoveryGeneration };
  const { parseUiRequest } = await import('../../apps/host/build/tsc/ui-protocol.js');
  const expectedContext = { hostId: 'host', profileId: context.profileId };
  const original = await f.execute(request);
  assert.deepEqual(await f.execute(parseUiRequest({ ...request, expectedContext })), original, 'adding transport correlation must replay the original durable operation');
  for (const foreign of [{ ...expectedContext, hostId: 'other-host' }, { ...expectedContext, profileId: 'other-profile' }]) {
    await assert.rejects(f.execute(parseUiRequest({ ...request, expectedContext: foreign })), error => error.code === 'wrong-host');
  }
  assert.equal((await f.store.context()).revision, original.receipt.selectionRevision);
  for (const invalid of [null, {}, { hostId: 'host' }, { profileId: context.profileId }, { ...expectedContext, extra: true }]) assert.throws(() => parseUiRequest({ ...request, expectedContext: invalid }));
  const next = (await f.store.context()), guarded = { authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${next.recoveryGeneration}:${randomUUID()}`, expectedRevision: next.revision, expectedRecoveryGeneration: next.recoveryGeneration };
  const receipt = await f.execute({ ...guarded, expectedContext });
  assert.deepEqual(await f.execute(guarded), receipt, 'the current-host CLI may replay a scoped operation without changing its input identity');
});

test('uppercase recovery receipts remain readable with the restore cohort limit', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 33; index++) await f.state(f.window(String(index)));
  const requestId = `RECOVERY:1:${randomUUID()}`;
  const result = await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId, expectedRevision: 0, expectedRecoveryGeneration: 1 });
  assert.equal(result.receipt.participants.length, 33);
  (await f.restart());
  assert.equal((await f.execute({ authority: f.operationContext(requestId), op: 'status', requestId })).receipt.participants.length, 33);
});
for (const variant of ['failure-first', 'relay-first', 'wrong-binding', 'wrong-context', 'hidden', 'unpainted']) test(`existing child failure settles with exact relay identity: ${variant}`, async t => {
  // Source-port probe: this regression now uses the extracted public owner
  // with real SQLite, not the test-only embedded coordinator.
  const keys = await serviceFixture(); t.after(() => keys.close());
  const directory = await mkdtemp(join(tmpdir(), 'openpane-child-failure-'));
  const shell = await openUiShell({ directory, installationId: 'host', fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } } });
  const facade = new UiService(shell, () => ({ items: [], after: null }));
  t.after(async () => { await facade.close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await facade.context(), scope = { hostId: 'host', conversationId: 'existing' };
  const main = { hostId: 'host', profileId: initial.profileId, role: 'main', brokerInstance: 'browser', label: 'main', documentIncarnation: 'main', viewId: 'main' };
  const child = { ...main, role: 'chat', label: 'child', documentIncarnation: 'child', viewId: 'child', scope };
  await facade.present(initial.context, main, true, 1, true, null);
  const relay = (sequence, placement = null, overrides = {}) => shell.service.relay({ main: { recoveryEpoch: initial.context.revision.recoveryEpoch, profile: shell.profile, documentId: 'main', incarnation: 'main', context: main },
    children: [{ profile: shell.profile, recoveryEpoch: initial.context.revision.recoveryEpoch, documentId: 'child', incarnation: 'child',
      context: child, visible: true, presenceSequence: sequence, nativePlacement: false, display: null, placement, ...overrides }], departed: [] });
  await relay(1);
  const base = bundle('existing-child'), separate = createExperienceBundle({ ...base.manifest, presentation: { ...base.manifest.presentation, chats: 'separate' } }, null, []);
  const requestId = `1:${randomUUID()}`, selected = await facade.apply(initial.context, requestId, 0, separate), receipt = selected.delivery;
  await facade.recordPaint(selected.context, 'main');
  await facade.acknowledge(selected.context, 'main', 'painted');
  const transition = receipt.participants.find(participant => participant.slot.kind === 'transition').slot;
  const target = { scope, viewId: 'child', label: 'child', nativeTransitionId: 'native', bindingRevision: 2 };
  await shell.service.reservePlacement({ context: selected.context, documentId: 'main', incarnation: 'main', operationId: requestId, transitionId: transition.transitionId, target });
  const fail = () => facade.acknowledge(selected.context, 'child', 'failed');
  const ready = () => relay(2, { nativeTransitionId: 'native', bindingRevision: 2 });
  if (variant === 'failure-first') { await fail(); await ready(); }
  else if (variant === 'relay-first') { await ready(); await fail(); }
  else if (variant === 'wrong-binding') { await fail(); await relay(2, { nativeTransitionId: 'other', bindingRevision: 2 }); }
  else if (variant === 'wrong-context') {
    await fail();
    await assert.rejects(relay(2, { nativeTransitionId: 'native', bindingRevision: 2 }, { context: { ...child, viewId: 'other' } }), /conflicting presence/);
  } else {
    if (variant === 'hidden') await relay(2, null, { visible: false });
    await assert.rejects(facade.acknowledge(selected.context, 'child', 'painted'), /Matching visible paint/);
    await relay(3, { nativeTransitionId: 'native', bindingRevision: 2 }, { visible: variant !== 'hidden' });
  }
  const status = await facade.status(selected.context, requestId);
  const terminal = variant === 'failure-first' || variant === 'relay-first';
  assert.equal(status.delivery.participants.find(participant => participant.slot.kind === 'transition').visual.kind, terminal ? 'failed' : 'pending');
  const { receiptStatus } = await import('@openpane/shell-server');
  assert.equal(receiptStatus(status.delivery), terminal ? 'partial' : 'pending');
});

test('display reads do not persist appearance state', async t => {
  const f = await fixture(t, { checkScope: () => true });
  const db = new DatabaseSync(f.path);
  t.after(() => db.close());
  db.exec('CREATE TABLE appearance_writes(value INTEGER); CREATE TRIGGER count_appearance_writes AFTER INSERT ON shell_profiles BEGIN INSERT INTO appearance_writes VALUES(1); END');
  const subscription = { identity: { installationId: (await f.store.context()).context.revision.installationId, profileId: (await f.store.context()).context.revision.profileId, recoveryEpoch: (await f.store.context()).context.revision.recoveryEpoch }, scope: { hostId: 'host', conversationId: 'read-only-cards' }, subscriptionId: randomUUID(), cursor: null };
  for (let n = 0; n < 2; n++) assert.equal((await f.readDisplay(subscription)).kind, 'snapshot');
  assert.equal(db.prepare('SELECT count(*) AS count FROM appearance_writes').get().count, 0);
});

test('appearance deliveries and restart preserve the surface revision and an admitted action after a lost response', async t => {
  const { create, scope } = await import('../a2ui/transport-fixture.mjs');
  const f = await fixture(t, { checkScope: target => target.hostId === scope.hostId && target.conversationId === scope.conversationId }), window = f.window();
  const subscription = { identity: { installationId: (await f.store.context()).context.revision.installationId, profileId: (await f.store.context()).context.revision.profileId, recoveryEpoch: (await f.store.context()).context.revision.recoveryEpoch }, scope, subscriptionId: 'coexist', cursor: null };
  let presenceSequence = 0;
  const present = async () => f.execute({ authority: (await f.store.context()).context, op: 'state', context: window, visible: true, presenceSequence: ++presenceSequence, afterContext: null, wakeToken: null, waitMs: 0, display: subscription });
  await f.execute({ authority: (await f.store.context()).context, op: 'display-publish', scope, publicationId: (await f.id()), expectedRevision: 0, operations: [create()] });
  await present();
  const action = { authority: (await f.store.context()).context, op: 'a2ui-action', scope, windowId: window.documentIncarnation, subscriptionId: subscription.subscriptionId,
    surfaceId: 'survey', componentId: 'submit', revision: 1, requestId: randomUUID(), value: 'Edited' };
  let dispatches = 0, receipt = null;
  action.identity = { ...f.store.shell.profile, recoveryEpoch: (await f.store.context()).context.revision.recoveryEpoch, operationId: await f.id(), scope, surfaceId: action.surfaceId, surfaceRevision: action.revision, actionId: action.requestId };
  const port = () => ({ async receipt() { return receipt; }, async submit(command, admission) {
    return admission.withAdmission(() => { dispatches++;
    receipt = { scope, clientCommandId: command.clientCommandId, hostOperationId: 'turn', sequence: 1, state: { kind: 'pending' } };
    throw new Error('lost submit response'); });
  } });
  await assert.rejects(f.store.displayAction(action, port()), /lost submit response/);
  const apply = { authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('coexist') };
  await f.execute(apply); // Deliberately discard this acknowledgement too.
  const applied = await f.execute({ authority: f.operationContext(apply.requestId), op: 'status', requestId: apply.requestId });
  assert.deepEqual((await f.execute(apply)).receipt, applied.receipt);
  await assert.rejects(f.execute({ ...apply, bundle: bundle('conflict') }), { code: 'conflict' });
  await assert.rejects(f.execute({ ...apply, requestId: (await f.id()) }), { code: 'stale-revision' });
  await f.execute({ authority: (await f.store.context()).context, op: 'refresh', requestId: (await f.id()), expectedRevision: 1 });
  const context = (await f.store.context());
  await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${context.recoveryGeneration}:${randomUUID()}`, expectedRevision: 1, expectedRecoveryGeneration: context.recoveryGeneration });
  await f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 });
  (await f.restart()); await present();
  const requestId = randomUUID();
  const recovered = await f.store.displayAction({ ...action, requestId, identity: { ...action.identity, operationId: await f.id(), actionId: requestId } }, port());
  assert.equal(recovered.kind, 'prior'); assert.equal(recovered.requestId, action.requestId);
  assert.equal((await f.store.displayAction(action, port())).kind, 'receipt');
  assert.equal(dispatches, 1);
  assert.equal((await f.readDisplay(subscription)).publications[0].revision, 1);
  assert.equal((await f.execute({ authority: f.operationContext(apply.requestId), op: 'status', requestId: apply.requestId })).receipt.digest, apply.bundle.digest);
});


test('prune protects every possibly visible delivery across supersession, restart and compaction until replacement paint', async t => {
  const f = await fixture(t), window = f.window(); let sequence = 0;
  const read = () => f.state(window, true, ++sequence);
  await read();
  const a = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('confirmed-a') });
  await read(); await paint(f, window, a.receipt);
  await f.execute({ authority: f.authorityFor(envelope(a.receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(a.receipt), result: { kind: 'rendered' } });
  const b = bundle('visible-unconfirmed-b');
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 1, bundle: b }); await read();
  const c = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 2, bundle: bundle('deferred-c') }); await read();
  const prune = async () => f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 });
  assert.ok(!(await prune()).removed.includes(b.digest));
  (await f.restart()); await read();
  await f.execute({ authority: (await f.store.context()).context, op: 'compact', expectedEpoch: (await f.store.context()).requestEpoch, abandonWaits: true });
  assert.ok(!(await prune()).removed.includes(b.digest));
  assert.equal((await f.store.bundle(b.digest)).digest, b.digest);
  await paint(f, window, c.receipt);
  assert.ok((await prune()).removed.includes(b.digest));
});

test('an expired document releases its unconfirmed appearance assets', async t => {
  const f = await fixture(t), window = f.window(); let now = Date.now(); t.mock.method(Date, 'now', () => now);
  await f.state(window);
  const old = bundle('departed-candidate');
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: old }); await f.state(window, true, 2);
  await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 1, bundle: bundle('current-selection') });
  now += 16000;
  assert.ok((await f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 })).removed.includes(old.digest));
});


test('paint pins assets even when no intervening state read staged the selected digest', async t => {
  const f = await fixture(t), window = f.window(); await f.state(window);
  const a = bundle('paint-without-stage'), first = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: a });
  await paint(f, window, first.receipt);
  const second = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 1, bundle: bundle('replace-direct-paint') });
  const prune = async () => f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 });
  assert.ok(!(await prune()).removed.includes(a.digest));
  await paint(f, window, second.receipt);
  assert.ok((await prune()).removed.includes(a.digest));
});

test('reserved builtin recovery frees conservative failed-delivery references at full bundle capacity', async t => {
  const f = await fixture(t), window = f.window(); await f.state(window);
  const good = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 0, bundle: bundle('working-frame') });
  await f.state(window, true, 2); await paint(f, window, good.receipt);
  await f.execute({ authority: f.authorityFor(envelope(good.receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(good.receipt), result: { kind: 'rendered' } });
  for (let i = 0; i < 15; i++) {
    const failed = await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: i + 1, bundle: bundle(`rejected-${i}`) });
    await f.state(window, true, i + 3);
    await f.execute({ authority: f.authorityFor(envelope(failed.receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(failed.receipt), result: { kind: 'failed', reason: 'Stylesheet unavailable' } });
  }
  assert.deepEqual((await f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 })).removed, []);
  const corrected = bundle('corrected-frame');
  await assert.rejects(f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 16, bundle: corrected }), error => error.code === 'capacity');
  const context = (await f.store.context()), restore = await f.execute({ authority: (await f.store.context()).context, op: 'restore', requestId: `recovery:${context.recoveryGeneration}:${randomUUID()}`, expectedRevision: 16, expectedRecoveryGeneration: context.recoveryGeneration });
  await paint(f, window, restore.receipt);
  await f.execute({ authority: f.authorityFor(envelope(restore.receipt)), op: 'ack', session: window.documentIncarnation, envelope: envelope(restore.receipt), result: { kind: 'rendered' } });
  assert.equal((await f.execute({ authority: (await f.store.context()).context, op: 'prune', requestId: (await f.id()), keep: 0 })).removed.length, 15);
  assert.equal((await f.execute({ authority: (await f.store.context()).context, op: 'apply', requestId: (await f.id()), expectedRevision: 17, bundle: corrected })).receipt.digest, corrected.digest);
});
