import assert from 'node:assert/strict';
import test from 'node:test';
import { DisplayClient } from '@openpane/react/application/display-client';
import { publication, scope } from '../a2ui/transport-fixture.mjs';

const live = sequence => ({ identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'live', sequence, epoch: 1 });
function fixture() {
  const client = new DisplayClient();
  client.profile('profile', scope.hostId, 1);
  client.select(scope);
  const page = data => {
    const current = client.subscription();
    return { kind: 'page', page: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope: current.scope, subscriptionId: current.subscriptionId, from: current.cursor, ...data } };
  };
  const snapshot = (publications, highWater, next = live(highWater)) =>
    page({ kind: 'snapshot', snapshotId: 'snapshot', highWater, publications, next });
  const delta = (publications, highWater) => page({ kind: 'changes', highWater, next: live(highWater),
    changes: publications.map(publication => ({ kind: 'published', publication })) });
  return { client, page, snapshot, delta };
}

test('display client stages snapshot pages and applies later revisions in first-publication order', () => {
  const { client, snapshot, delta } = fixture();
  const first = publication({ surfaceId: 'first' }), second = publication({ surfaceId: 'second', sequence: 2 });
  const firstPage = snapshot([first], 2, { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'snapshot', after: 1, highWater: 2, snapshotId: 'snapshot' });
  assert.equal(client.accept(firstPage), true);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.equal(client.needsPaging(), true);
  assert.deepEqual(client.getSnapshot().publications, []);
  assert.equal(client.accept(snapshot([second], 2)), true);
  assert.deepEqual(client.getSnapshot().publications, [first, second]);
  assert.equal(client.accept(firstPage), false);
  assert.deepEqual(client.subscription().cursor, live(2));
  const revision = publication({ surfaceId: 'first', revision: 2, sequence: 3, position: 1 });
  const changes = delta([revision], 3);
  assert.equal(client.accept(changes), true);
  assert.deepEqual(client.getSnapshot().publications, [revision, second]);
  const ready = client.getSnapshot();
  assert.equal(client.accept(changes), false);
  assert.equal(client.accept(delta([], 3)), false);
  assert.equal(client.getSnapshot(), ready);
});

test('display client ignores stale scopes and subscriptions and rotates after refresh', () => {
  const { client, snapshot } = fixture();
  const stale = snapshot([publication()], 1);
  client.select({ ...scope, conversationId: 'other' });
  assert.equal(client.accept(stale), false);
  assert.deepEqual(client.getSnapshot().publications, []);
  const selected = { ...scope };
  client.select(selected);
  selected.conversationId = 'mutated';
  assert.deepEqual(client.subscription().scope, scope);
  assert.equal(client.accept(stale), false);
  const first = publication();
  const retired = snapshot([publication({ surfaceId: 'retired' })], 1);
  assert.equal(client.accept(snapshot([first], 1)), true);
  const { subscriptionId } = client.subscription();
  client.refresh();
  assert.notEqual(client.subscription().subscriptionId, subscriptionId);
  assert.equal(client.accept(retired), false);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  const inFlight = snapshot([first], 1);
  client.profile('replacement', 'different-host', 1);
  assert.equal(client.subscription(), null);
  assert.equal(client.accept(inFlight), false);
  assert.equal(client.getSnapshot().kind, 'unavailable');
  assert.deepEqual(client.getSnapshot().publications, []);
});

test('display client resets once and preserves last good surfaces when replacement is invalid', () => {
  const { client, page, snapshot, delta } = fixture();
  const first = publication();
  client.accept(snapshot([first], 1));
  const conflicting = publication({ sequence: 3, revision: 2, position: 2 });
  assert.equal(client.accept(delta([conflicting], 3)), true);
  assert.equal(client.subscription().cursor, null);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.equal(client.needsPaging(), true);
  assert.equal(client.accept(page({ kind: 'reset' })), false);
  assert.equal(client.getSnapshot().kind, 'unavailable');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  assert.equal(client.needsPaging(), false);
  assert.equal(client.refresh(), true);
  assert.equal(client.accept(snapshot([first], 1)), true);
  assert.equal(client.getSnapshot().kind, 'ready');
  assert.deepEqual(client.getSnapshot().publications, [first]);
});

test('compaction resets the cursor and restores a complete snapshot in the new epoch', () => {
  const { client, page, snapshot } = fixture();
  const first = publication();
  client.accept(snapshot([first], 1));
  assert.equal(client.accept(page({ kind: 'reset' })), true);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  client.accept(snapshot([first], 1, { ...live(1), epoch: 2 }));
  assert.equal(client.getSnapshot().kind, 'ready');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  assert.equal(client.subscription().cursor.epoch, 2);
});

test('a partial changes page keeps content visible while loading and through disconnect', () => {
  const { client, page, snapshot, delta } = fixture();
  const first = publication();
  client.accept(snapshot([first], 1));
  client.accept(page({ kind: 'changes', highWater: 3, next: live(2), changes: [] }));
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  assert.equal(client.needsPaging(), true);
  client.disconnected();
  assert.equal(client.getSnapshot().kind, 'unavailable');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  client.accept(delta([], 3));
  assert.equal(client.getSnapshot().kind, 'ready');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  assert.equal(client.needsPaging(), false);
  assert.deepEqual(client.subscription().cursor, live(3));
});

test('a valid partial snapshot resumes paging after a disconnected refresh', () => {
  const { client, snapshot } = fixture();
  const first = publication({ surfaceId: 'first' });
  const second = publication({ surfaceId: 'second', sequence: 2 });
  assert.equal(client.accept(snapshot([first], 1)), true);
  client.refresh();
  client.disconnected();
  assert.equal(client.getSnapshot().kind, 'unavailable');
  assert.equal(client.needsPaging(), false);
  assert.equal(client.accept(snapshot([first], 2, { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'snapshot', after: 1, highWater: 2, snapshotId: 'snapshot' })), true);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, [first]);
  assert.equal(client.needsPaging(), true);
  assert.equal(client.accept(snapshot([second], 2)), true);
  assert.equal(client.getSnapshot().kind, 'ready');
  assert.deepEqual(client.getSnapshot().publications, [first, second]);
  assert.equal(client.needsPaging(), false);
});

test('display client rejects foreign-scope publications inside snapshot and change pages', () => {
  const { client, snapshot, delta } = fixture();
  const foreign = publication({ target: { ...scope, conversationId: 'foreign' } });
  assert.equal(client.accept(snapshot([foreign], 1)), true);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, []);
  assert.equal(client.accept(snapshot([foreign], 1)), false);
  assert.equal(client.getSnapshot().kind, 'unavailable');
  assert.deepEqual(client.getSnapshot().publications, []);

  client.refresh();
  const own = publication();
  assert.equal(client.accept(snapshot([own], 1)), true);
  assert.equal(client.getSnapshot().kind, 'ready');
  assert.equal(client.accept(delta([foreign], 2)), true);
  assert.equal(client.getSnapshot().kind, 'loading');
  assert.deepEqual(client.getSnapshot().publications, [own]);
});
