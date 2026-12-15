import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { canonicalJson, parseDisplayPage } from '@openpane/core';
import { decodeA2uiSnapshot } from '@openpane/core/a2ui';
import { uiServiceFixture } from '../support/ui-service.mjs';
import { uiFailure } from '../../apps/host/build/tsc/ui-control.js';
const DISPLAY_HISTORY_BYTES = 32 * 1024 * 1024;
const displayTombstoneReserve = scope => 2 * Buffer.byteLength(canonicalJson(scope)) + 1024;
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { serviceFixture } from '../support/shell-server.mjs';
import { parseUiRequest } from '../../apps/host/build/tsc/ui-protocol.js';
import { create, update, scope } from '../a2ui/transport-fixture.mjs';

async function fixture(t) {
  const f = await uiServiceFixture(t, { installationId: scope.hostId, async authorize(_identity, _operation, value) {
    if (value && ![scope.conversationId, 'other'].includes(value.conversationId)) throw new Error('Conversation unavailable');
  } });
  const context = await f.facade.context();
  const execute = async request => {
    try { return await f.facade.execute(parseUiRequest(request)); }
    catch (error) { const failure = uiFailure(error); throw Object.assign(new Error(failure.error), { code: failure.code }); }
  };
  let presenceSequence = 0;
  const id = () => `${context.requestEpoch}:${randomUUID()}`;
  const request = (operations, expectedRevision = 0, publicationId = id(), target = scope) =>
    ({ op: 'display-publish', authority: context.context, scope: target, publicationId, expectedRevision, operations });
  return { ...f, get facade() { return f.facade; }, execute, request, id, nextPresence: () => ++presenceSequence, authority: context.context, metadata: context, database: f.path,
    publish: (...args) => execute(request(...args)),
    subscription: (cursor = null, target = scope, subscriptionId = randomUUID()) => ({ scope: target, subscriptionId, cursor, identity: { installationId: context.hostId, profileId: context.profileId, recoveryEpoch: context.context.revision.recoveryEpoch } }),
    read: (subscription, limits) => f.facade.readDisplay(context.context, subscription, limits),
    async act(request, conversation) { return f.facade.displayAction(request, conversation); },
    fresh(request, change = {}) { const requestId = randomUUID(); return { ...request, ...change, requestId, identity: { ...request.identity, actionId: requestId, operationId: id() } }; },
  };
}

test('a display replay reads its receipt without writing appearance state', async t => {
  const f = await fixture(t);
  const request = f.request([create()]);
  const receipt = await f.execute(request);
  const db = new DatabaseSync(f.database);
  try {
    db.exec("CREATE TRIGGER appearance_write BEFORE INSERT ON shell_profiles BEGIN SELECT RAISE(ABORT, 'unexpected appearance write'); END");
  } finally { db.close(); }
  assert.deepEqual(await f.execute(request), receipt);
});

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
  const page = await f.execute({ op: 'display-list', authority: f.authority, subscription });
  assert.equal(page.publications[0].revision, 2);
  assert.equal(decodeA2uiSnapshot(page.publications[0].event.content.a2ui_operations).dataModel.title, 'Updated');
  const removal = { op: 'display-remove', authority: f.authority, scope, surfaceId: 'survey', publicationId: f.id(), expectedRevision: 2 };
  const deleted = await f.execute(removal);
  const delta = await f.execute({ op: 'display-list', authority: f.authority, subscription: { ...subscription, cursor: page.next } });
  assert.equal(delta.changes[0].publication.position, first.position);
  assert.equal(decodeA2uiSnapshot(delta.changes[0].publication.event.content.a2ui_operations).kind, 'deleted');
  await f.restart();
  assert.deepEqual(await f.execute(removal), deleted);
  await assert.rejects(f.publish([create()], 3), /already been retired/);
  assert.deepEqual((await f.execute({ op: 'display-list', authority: f.authority, subscription: f.subscription(null, { ...scope, conversationId: 'other' }) })).publications, []);
  await assert.rejects(f.publish([create()], 0, f.id(), { ...scope, hostId: 'foreign' }), { code: 'forbidden-scope' });
  await assert.rejects(f.publish([create()], 0, f.id(), { ...scope, conversationId: 'absent' }), { code: 'unavailable' });
});

test('paged snapshot freezes latest revisions at its high-water mark and follows deltas', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 9; index++) await f.publish([create('surface-' + index)]);
  const subscription = f.subscription();
  const first = (await f.read(subscription));
  assert.equal(first.publications.length, 8);
  assert.equal(first.next.kind, 'snapshot');
  await f.publish([update('surface-8')], 1);
  const second = (await f.read({ ...subscription, cursor: first.next }));
  assert.equal(second.publications[0].revision, 1);
  const delta = (await f.read({ ...subscription, cursor: second.next }));
  assert.equal(delta.changes[0].publication.revision, 2);
  await f.execute({ op: 'compact', authority: f.authority, expectedEpoch: f.metadata.requestEpoch });
  assert.equal((await f.read({ ...subscription, cursor: second.next })).kind, 'reset');
  assert.equal((await f.read(f.subscription())).publications.length, 8);
});

test('legacy display tables remain untouched and live capacity is enforced', async t => {
  const f = await fixture(t);
  const db = new DatabaseSync(f.database);
  try { db.exec("CREATE TABLE ui_display_cards(value TEXT); INSERT INTO ui_display_cards VALUES ('legacy')"); } finally { db.close(); }
  await f.restart();
  assert.deepEqual((await f.read(f.subscription())).publications, []);
  for (let index = 0; index < 16; index++) await f.publish([create('surface-' + index)]);
  await assert.rejects(f.publish([create('excess')]), { code: 'capacity' });
  await f.execute({ op: 'display-remove', authority: f.authority, scope, surfaceId: 'surface-0', publicationId: f.id(), expectedRevision: 1 });
  assert.equal((await f.publish([create('excess')])).revision, 1);
  const inspect = new DatabaseSync(f.database);
  try { assert.equal(inspect.prepare('SELECT value FROM ui_display_cards').get().value, 'legacy'); } finally { inspect.close(); }
});

function actionPort() {
  let dispatches = 0, receipt = null, failure = null;
  return { get dispatches() { return dispatches; }, fail(mode) { failure = mode; }, port: () => ({
    async receipt(id) { assert.equal(id, receipt?.clientCommandId ?? id); return receipt; },
    async submit(command, admission) {
      return admission.withAdmission(() => {
      assert.deepEqual(command.scope, scope);
      assert.equal(command.version, 1);
      assert.deepEqual(JSON.parse(command.body.text.split('\n')[1]).action.context, { value: 'Edited' });
      if (failure === 'before-submit') throw new Error('before submit admission');
      dispatches++;
      receipt = { scope, clientCommandId: command.clientCommandId, hostOperationId: 'turn', sequence: 1, state: { kind: 'pending' } };
      if (failure === 'after-submit') throw new Error('after submit admission');
      return { kind: 'receipt', receipt };
      });
    },
  }) };
}
async function presence(f, visible = true, presenceSequence = f.nextPresence(), subscriptionId = 'sub') {
  return f.execute({ op: 'state', authority: f.authority, afterContext: null, wakeToken: null, waitMs: 0, visible, presenceSequence,
    context: { hostId: scope.hostId, profileId: f.metadata.profileId, brokerInstance: 'broker', documentIncarnation: 'window', label: 'main', viewId: 'view', role: 'main' },
    display: f.subscription(null, scope, subscriptionId) });
}
const candidate = f => {
  const requestId = randomUUID();
  return ({ identity: { ...f.facade.shell.profile, recoveryEpoch: f.authority.revision.recoveryEpoch, operationId: f.id(), scope, surfaceId: 'survey', surfaceRevision: 1, actionId: requestId }, op: 'a2ui-action', scope, windowId: 'window', subscriptionId: 'sub',
  surfaceId: 'survey', componentId: 'submit', revision: 1, requestId, value: 'Edited' });
};

test('action authorization and reservation recover admitted submit after restart without replay', async t => {
  const f = await fixture(t), fake = actionPort(), request = candidate(f);
  const act = (input = request) => f.act(input, fake.port());
  await f.publish([create()]);
  await assert.rejects(act(), { reason: 'denied' });
  await presence(f);
  await assert.rejects(act({ ...request, subscriptionId: 'other' }), { reason: 'denied' });
  await assert.rejects(act({ ...request, componentId: 'field' }), /unavailable/);
  fake.fail('after-submit');
  await assert.rejects(act(), /after submit admission/);
  assert.equal(fake.dispatches, 1);
  await f.restart();
  await presence(f);
  const recovered = await act(f.fresh(request));
  assert.equal(recovered.kind, 'prior');
  assert.equal(recovered.requestId, request.requestId);
  assert.equal(recovered.result.receipt.state.kind, 'pending');
  await f.publish([update()], 1);
  assert.deepEqual(await act(), recovered.result);
  await assert.rejects(act({ ...request, value: 'Changed' }), /different input/);
  await presence(f, false, 3);
  await assert.rejects(act(), { reason: 'denied' });
  assert.equal(fake.dispatches, 1);
});

test('no receipt after a retained reservation never dispatches another original or fresh ID', async t => {
  const f = await fixture(t), fake = actionPort(), request = candidate(f);
  const act = (input = request) => f.act(input, fake.port());
  await f.publish([create()]);
  await presence(f);
  fake.fail('before-submit');
  await assert.rejects(act(), /before submit admission/);
  await f.restart();
  await presence(f);
  assert.deepEqual(await act(f.fresh(request)), { kind: 'in-flight', requestId: request.requestId });
  await assert.rejects(act(f.fresh(request, { value: 'Different edit' })), /different admitted input/);
  assert.equal(fake.dispatches, 0);
  fake.fail(null);
  assert.equal((await act()).kind, 'in-flight');
  assert.equal(fake.dispatches, 0);

});

test('the action fence checks current window presence immediately before admission', async t => {
  const f = await fixture(t), request = candidate(f);
  await f.publish([create()]);
  await presence(f);
  await assert.rejects(f.act(request, ({
    async receipt() { return null; },
    async submit(_command, admission) {
      await presence(f, false, 2);
      await admission.withAdmission(() => assert.fail('admitted after the window hid'));
      assert.fail('admitted after the window hid');
    },
  })), { reason: 'denied' });
});

test('definite provider rejection permits the original action to retry', async t => {
  const f = await fixture(t), request = candidate(f), fake = actionPort();
  await f.publish([create()]);
  await presence(f);
  const outcome = await f.act(request, ({
    async receipt() { return null; },
    async submit() { return { kind: 'rejected', reason: 'send-awaiting-confirmation' }; },
  }));
  assert.deepEqual(outcome, { kind: 'not-admitted', requestId: request.requestId, retryIdentity: request.identity });
  assert.equal((await f.act(request, fake.port())).kind, 'receipt');
  assert.equal(fake.dispatches, 1);
});

test('the display budget preserves space for a tombstone at the live payload limit', async t => {
  const f = await fixture(t);
  await f.publish([create()]);
  const db = new DatabaseSync(f.database);
  try { db.prepare("UPDATE shell_display_publications SET value=json_set(value,'$.bytes',?),bytes=? WHERE id='1'").run(DISPLAY_HISTORY_BYTES - displayTombstoneReserve(scope), DISPLAY_HISTORY_BYTES - displayTombstoneReserve(scope)); } finally { db.close(); }
  await assert.rejects(f.publish([update()], 1), { code: 'capacity' });
  assert.equal((await f.execute({ op: 'display-remove', authority: f.authority, scope, surfaceId: 'survey', publicationId: f.id(), expectedRevision: 1 })).revision, 2);
});

test('display pages honor the serialized wire budget, including continuation cursors', async t => {
  const f = await fixture(t);
  const wireBytes = page => Buffer.byteLength(canonicalJson({ ok: true, value: page }));
  const check = async (subscription, options, kind) => {
    const page = (await f.read(subscription, options));
    assert.equal(page.kind, kind);
    const bytes = wireBytes(page);
    const exact = (await f.read(subscription, { ...options, bytes }));
    assert.equal(exact.kind, kind);
    assert.equal(wireBytes(exact), bytes);
    assert.deepEqual(parseDisplayPage(exact), exact);
    let smaller;
    try { smaller = await f.read(subscription, { ...options, bytes: bytes - 1 }); } catch (error) { assert.equal(error.reason, 'limit'); }
    if (smaller) {
      assert.ok(wireBytes(smaller) < bytes);
      assert.deepEqual(parseDisplayPage(smaller), smaller);
    }
    return exact;
  };
  await f.publish([create()]);
  await f.publish([create('second')]);
  const subscription = f.subscription();
  const first = (await check(subscription, { items: 1 }, 'snapshot'));
  assert.equal(first.next.kind, 'snapshot');
  const last = (await check({ ...subscription, cursor: first.next }, {}, 'snapshot'));
  assert.equal(last.next.kind, 'live');
  await f.publish([update()], 1);
  (await check({ ...subscription, cursor: last.next }, {}, 'changes'));
  (await check({ identity: { installationId: f.authority.revision.installationId, profileId: f.authority.revision.profileId, recoveryEpoch: f.authority.revision.recoveryEpoch }, ...subscription, subscriptionId: 'reset-'.padEnd(120, 'x'), cursor: { ...last.next, epoch: last.next.epoch + 1 } }, {}, 'reset'));
});

test('delivery refuses a publication whose metadata disagrees with its receipt', async t => {
  // Migrate the original storage-integrity assertion to the public owner.
  const keys = await serviceFixture(); t.after(() => keys.close());
  const directory = await mkdtemp(join(tmpdir(), 'openpane-display-integrity-'));
  const shell = await openUiShell({ directory, installationId: scope.hostId,
    fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } } });
  const facade = new UiService(shell, () => ({ items: [], after: null }));
  t.after(async () => { await facade.close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await facade.context();
  shell.loader.context(initial.context);
  const publicationId = `${initial.requestEpoch}:${randomUUID()}`;
  const first = await facade.publishDisplay(initial.context, { scope, publicationId, expectedRevision: 0, operations: [create()] });
  const subscription = { identity: { installationId: initial.context.revision.installationId, profileId: initial.context.revision.profileId, recoveryEpoch: initial.context.revision.recoveryEpoch }, scope, subscriptionId: 'integrity-check', cursor: null };
  assert.equal((await facade.readDisplay(initial.context, subscription)).publications[0].publishedAtMs, first.publishedAtMs);
  // Change only publication metadata, retaining valid SQLite, schema, authority,
  // signed selection, publication identity, event bytes and event digest.
  const db = new DatabaseSync(join(directory, 'ui.sqlite'));
  try {
    assert.equal(db.prepare("UPDATE shell_display_publications SET value=json_set(value,'$.publication.publishedAtMs',?) WHERE id=?")
      .run(first.publishedAtMs + 1, String(first.sequence)).changes, 1);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { db.close(); }
  await assert.rejects(facade.readDisplay(initial.context, { ...subscription, subscriptionId: 'after-corruption' }), /publication identity changed/);
  assert.deepEqual(await shell.service.displayStatus(facade.identity(initial.context, publicationId), scope), first);
});

const ingress = JSON.parse(await readFile(new URL('../../packages/core/a2ui/fixtures/host-ingress/publication.json', import.meta.url)));
for (const entry of ingress.cases) {
  test('portable host ingress / ' + entry.id, async t => {
    const f = await fixture(t), first = f.request([create()]);
    if (entry.priorRevision !== null) {
      await f.execute(first);
      for (let revision = 1; revision < entry.priorRevision; revision++) await f.publish([update()], revision);
    }
    for (let index = 0; index < (entry.lifetimeSurfaces ?? entry.liveSurfaces ?? 0); index++) {
      const surfaceId = 'existing-' + index;
      await f.publish([create(surfaceId)]);
      if (entry.lifetimeSurfaces) {
        await f.execute({ op: 'display-remove', authority: f.authority, scope, surfaceId, publicationId: f.id(), expectedRevision: 1 });
      }
    }
    const operations = entry.priorRevision && !entry.samePublicationId ? [update()]
      : [entry.sameDigest === false ? create('survey', 'Changed') : create()];
    const target = entry.scopeMatches === false ? { ...scope, hostId: 'other' } : scope;
    const request = f.request(operations, entry.expectedRevision, entry.samePublicationId ? first.publicationId : f.id(), target);
    if (entry.expect.kind === 'applied' || entry.expect.kind === 'receipt') {
      assert.equal((await f.execute(request)).revision, entry.expect.revision);
    } else {
      await assert.rejects(f.execute(request), { code: entry.expect.kind });
      if (entry.expect.revision) assert.equal((await f.read(f.subscription())).publications[0].revision, entry.expect.revision);
    }
  });
}

test('checking an intermediate action receipt returns the settled conversation result without submit', async t => {
  const f = await fixture(t), request = candidate(f), fake = actionPort();
  await f.publish([create()]);
  await presence(f);
  const first = await f.act(request, fake.port());
  assert.equal(first.receipt.state.kind, 'pending');
  const receipt = { ...first.receipt, state: { kind: 'completed' } };
  const checked = await f.act(request, ({
    async receipt() { return receipt; },
    async submit() { assert.fail('receipt check must never resubmit'); },
  }));
  assert.deepEqual(checked, { kind: 'receipt', receipt });
});
