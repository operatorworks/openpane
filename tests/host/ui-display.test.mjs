import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { decodeA2uiSnapshot } from '@openpane/contracts/a2ui';
import { UiStore } from '../../apps/host/build/tsc/ui-store.js';
import { parseUiRequest } from '../../apps/host/build/tsc/ui-protocol.js';
import { create, update, scope } from '../a2ui/transport-fixture.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'openpane-a2ui-display-'));
  const open = () => new UiStore(join(directory, 'ui.sqlite'), scope.hostId, () => ({ items: [], after: null }),
    value => value.conversationId === scope.conversationId || value.conversationId === 'other');
  let store = open();
  t.after(async () => { store.close(); await rm(directory, { recursive: true, force: true }); });
  const execute = request => store.execute(parseUiRequest(request));
  const id = () => `${store.context().requestEpoch}:${randomUUID()}`;
  const request = (operations, expectedRevision = 0, publicationId = id(), target = scope) =>
    ({ op: 'display-publish', scope: target, publicationId, expectedRevision, operations });
  return { get store() { return store; }, execute, request, id,
    restart() { store.close(); store = open(); },
    publish: (...args) => execute(request(...args)),
    subscription: (cursor = null, target = scope, subscriptionId = randomUUID()) => ({ scope: target, subscriptionId, cursor }),
  };
}

test('atomic batches, scope, revisions, receipts and tombstones survive restart', async t => {
  const f = await fixture(t);
  const initial = f.request([create()]);
  const first = await f.execute(initial);
  assert.equal(first.revision, 1);
  assert.equal(first.position, first.sequence);
  assert.deepEqual(await f.execute(initial), first);
  await assert.rejects(f.execute({ ...initial, operations: [create('survey', 'Changed')] }), /different input/);
  await assert.rejects(f.publish([update()], 0), /revision changed/);
  await assert.rejects(f.publish([update(), update('survey', '/disabled', 42)], 1), /bad-value/);
  const next = await f.publish([update()], 1);
  assert.equal(next.revision, 2);
  assert.equal(next.position, first.position);
  const subscription = f.subscription();
  const page = await f.execute({ op: 'display-list', subscription });
  assert.equal(page.publications[0].revision, 2);
  assert.equal(decodeA2uiSnapshot(page.publications[0].event.content.a2ui_operations).dataModel.title, 'Updated');
  const removal = { op: 'display-remove', scope, surfaceId: 'survey', publicationId: f.id(), expectedRevision: 2 };
  const deleted = await f.execute(removal);
  const delta = await f.execute({ op: 'display-list', subscription: { ...subscription, cursor: page.next } });
  assert.equal(delta.changes[0].publication.position, first.position);
  assert.equal(decodeA2uiSnapshot(delta.changes[0].publication.event.content.a2ui_operations).kind, 'deleted');
  f.restart();
  assert.deepEqual(await f.execute(removal), deleted);
  await assert.rejects(f.publish([create()], 3), /already been retired/);
  assert.deepEqual((await f.execute({ op: 'display-list', subscription: f.subscription(null, { ...scope, conversationId: 'other' }) })).publications, []);
  await assert.rejects(f.publish([create()], 0, f.id(), { ...scope, hostId: 'foreign' }), { code: 'forbidden-scope' });
  await assert.rejects(f.publish([create()], 0, f.id(), { ...scope, conversationId: 'absent' }), { code: 'unavailable' });
});

test('paged snapshot freezes latest revisions at its high-water mark and follows deltas', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 9; index++) await f.publish([create('surface-' + index)]);
  const subscription = f.subscription();
  const first = f.store.readDisplay(subscription);
  assert.equal(first.publications.length, 8);
  assert.equal(first.next.kind, 'snapshot');
  await f.publish([update('surface-8')], 1);
  const second = f.store.readDisplay({ ...subscription, cursor: first.next });
  assert.equal(second.publications[0].revision, 1);
  const delta = f.store.readDisplay({ ...subscription, cursor: second.next });
  assert.equal(delta.changes[0].publication.revision, 2);
  await f.execute({ op: 'compact', expectedEpoch: f.store.context().requestEpoch });
  assert.equal(f.store.readDisplay({ ...subscription, cursor: second.next }).kind, 'reset');
  assert.equal(f.store.readDisplay(f.subscription()).publications.length, 8);
});

test('legacy display tables remain untouched and live capacity is enforced', async t => {
  const f = await fixture(t);
  f.store.db.exec("CREATE TABLE ui_display_cards(value TEXT); INSERT INTO ui_display_cards VALUES ('legacy')");
  f.restart();
  assert.deepEqual(f.store.readDisplay(f.subscription()).publications, []);
  for (let index = 0; index < 16; index++) await f.publish([create('surface-' + index)]);
  await assert.rejects(f.publish([create('excess')]), { code: 'capacity' });
  await f.execute({ op: 'display-remove', scope, surfaceId: 'surface-0', publicationId: f.id(), expectedRevision: 1 });
  assert.equal((await f.publish([create('excess')])).revision, 1);
  assert.equal(f.store.db.prepare('SELECT value FROM ui_display_cards').get().value, 'legacy');
});

function actionPort() {
  let dispatches = 0, receipt = null, failure = null;
  return { get dispatches() { return dispatches; }, fail(mode) { failure = mode; }, port: () => ({
    async receipt(id) { assert.equal(id, receipt?.clientCommandId ?? id); return receipt; },
    async submit(command) {
      assert.deepEqual(command.scope, scope);
      assert.equal(command.version, 1);
      assert.deepEqual(JSON.parse(command.body.text.split('\n')[1]).action.context, { value: 'Edited' });
      if (failure === 'before-submit') throw new Error('before submit admission');
      dispatches++;
      receipt = { scope, clientCommandId: command.clientCommandId, hostOperationId: 'turn', sequence: 1, state: { kind: 'pending' } };
      if (failure === 'after-submit') throw new Error('after submit admission');
      return { kind: 'receipt', receipt };
    },
  }) };
}
async function presence(f, visible = true, presenceSequence = 1, subscriptionId = 'sub') {
  return f.execute({ op: 'state', after: null, waitMs: 0, visible, presenceSequence,
    context: { hostId: scope.hostId, profileId: f.store.context().profileId, brokerInstance: 'broker', documentIncarnation: 'window', label: 'main', viewId: 'view', role: 'main' },
    display: f.subscription(null, scope, subscriptionId) });
}
const candidate = () => ({ op: 'a2ui-action', scope, windowId: 'window', subscriptionId: 'sub',
  surfaceId: 'survey', componentId: 'submit', revision: 1, requestId: randomUUID(), value: 'Edited' });

test('action authorization and reservation recover admitted submit after restart without replay', async t => {
  const f = await fixture(t), fake = actionPort(), request = candidate();
  const act = (input = request) => f.store.displayAction(input, 'owner', fake.port);
  await f.publish([create()]);
  await assert.rejects(act(), { kind: 'forbidden' });
  await presence(f);
  await assert.rejects(act({ ...request, subscriptionId: 'other' }), { kind: 'forbidden' });
  await assert.rejects(act({ ...request, componentId: 'field' }), /unavailable/);
  fake.fail('after-submit');
  await assert.rejects(act(), /after submit admission/);
  assert.equal(fake.dispatches, 1);
  f.restart();
  await presence(f);
  const recovered = await act({ ...request, requestId: randomUUID() });
  assert.equal(recovered.kind, 'prior');
  assert.equal(recovered.requestId, request.requestId);
  assert.equal(recovered.result.receipt.state.kind, 'pending');
  await f.publish([update()], 1);
  assert.deepEqual(await act(), recovered.result);
  await assert.rejects(act({ ...request, value: 'Changed' }), /different input/);
  await presence(f, false, 2);
  await assert.rejects(act(), { kind: 'forbidden' });
  assert.equal(fake.dispatches, 1);
});

test('no receipt after a reserved failure requires explicit original ID retry', async t => {
  const f = await fixture(t), fake = actionPort(), request = candidate();
  const act = (input = request) => f.store.displayAction(input, 'owner', fake.port);
  await f.publish([create()]);
  await presence(f);
  fake.fail('before-submit');
  await assert.rejects(act(), /before submit admission/);
  f.restart();
  await presence(f);
  assert.deepEqual(await act({ ...request, requestId: randomUUID() }), { kind: 'not-admitted', requestId: request.requestId });
  assert.equal(fake.dispatches, 0);
  fake.fail(null);
  assert.equal((await act()).kind, 'receipt');
  assert.equal(fake.dispatches, 1);
});
