import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseServiceRequest } from '@openpane/contracts/service';
import { parseDisplayPage, parseDisplaySubscription, parseDisplayPublication } from '@openpane/core';
import { ActivitySnapshotEventSchema } from '@openpane/protocol';
import { EventEncoder } from '@ag-ui/encoder';
import { publication as fixture, scope } from '../a2ui/transport-fixture.mjs';

const publication = sequence => fixture({ sequence, surfaceId: 'surface-' + sequence });
const live = sequence => ({ identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'live', epoch: 1, sequence });
const identity = { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope, subscriptionId: 'document-subscription', from: null };

test('display publications are scoped A2UI activity snapshots with explicit scope and host sequence', () => {
  assert.deepEqual(parseDisplayPublication(publication(1)), publication(1));
  for (const mutate of [value => value.sequence = 0, value => value.digest = 'bad', value => value.event.activityType = 'provider.observation', value => value.event.type = 'TEXT_MESSAGE_CONTENT', value => value.event.rawEvent = {}, value => value.event.replace = false]) {
    const value = publication(1); mutate(value); assert.throws(() => parseDisplayPublication(value));
  }
});
test('display subscriptions and snapshot continuations carry their own scope and generation', () => {
  assert.deepEqual(parseDisplaySubscription({ identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope, subscriptionId: 'one', cursor: null }), { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, scope, subscriptionId: 'one', cursor: null });
  const first = { ...identity, kind: 'snapshot', snapshotId: 'snapshot', highWater: 10, publications: [publication(2)], next: { identity: { installationId: scope.hostId, profileId: 'profile', recoveryEpoch: 1 }, kind: 'snapshot', snapshotId: 'snapshot', highWater: 10, after: 2 } };
  assert.deepEqual(parseDisplayPage(first), first);
  const last = { ...first, from: first.next, publications: [publication(4)], next: live(10) };
  assert.deepEqual(parseDisplayPage(last), last);
  assert.deepEqual(parseDisplayPage({ ...identity, kind: 'reset', from: live(0) }), { ...identity, kind: 'reset', from: live(0) });
  for (const mutate of [value => value.publications[0].scope = { ...scope, conversationId: 'other' }, value => value.next.after = 1, value => value.next.snapshotId = 'different', value => value.publications = [], value => value.publications.push(publication(2))]) {
    const value = structuredClone(first); mutate(value); assert.throws(() => parseDisplayPage(value));
  }
});
test('display changes preserve ordered publications and deletion sequences without accepting a foreign scope', () => {
  const page = { ...identity, kind: 'changes', highWater: 20, from: live(2), changes: [{ kind: 'published', publication: publication(4) }, { kind: 'published', publication: fixture({ sequence: 5, surfaceId: 'surface-4', revision: 2, position: 4, operation: { version: '1.0', deleteSurface: { surfaceId: 'surface-4' } } }) }], next: live(7) };
  assert.deepEqual(parseDisplayPage(page), page);
  for (const mutate of [value => value.from = null, value => value.next.epoch = 2, value => value.next.sequence = 4, value => value.changes.reverse(), value => value.changes[0].publication.scope = { ...scope, hostId: 'other' }]) {
    const value = structuredClone(page); mutate(value); assert.throws(() => parseDisplayPage(value));
  }
  assert.throws(() => parseDisplayPage({ ...page, changes: Array.from({ length: 9 }, (_, n) => ({ kind: 'published', publication: publication(n + 3) })), next: live(20) }));
});

test('packed AG-UI encoder round-trips the exact display activity', () => {
  const activity = publication(1).event;
  assert.deepEqual(ActivitySnapshotEventSchema.parse(activity), activity);
  const encoded = new EventEncoder().encode(activity);
  assert.match(encoded, /^data: /);
  assert.deepEqual(ActivitySnapshotEventSchema.parse(JSON.parse(encoded.trim().slice(6))), activity);
});

test('delivery rejects reused publication IDs and changing surface identity', () => {
  const one = publication(4), two = publication(5);
  assert.throws(() => parseDisplayPage({ ...identity, kind: 'snapshot', snapshotId: 'snapshot', highWater: 5,
    publications: [one, { ...two, publicationId: one.publicationId }], next: live(5) }), /Duplicate/);
  assert.throws(() => parseDisplayPage({ ...identity, kind: 'changes', highWater: 5, from: live(2),
    changes: [one, { ...two, surfaceId: one.surfaceId }].map(publication => ({ kind: 'published', publication })),
    next: live(5) }), /change identity/);
});

test('native and TypeScript parsers use the same A2UI action request vectors', () => {
  const { request, invalidFields, valueCases } = JSON.parse(readFileSync(new URL('../client/fixtures/a2ui-action-requests.json', import.meta.url)));
  assert.deepEqual(parseServiceRequest(request), request);
  for (const [key, value] of invalidFields) assert.throws(() => parseServiceRequest({ ...request, [key]: value }));
  for (const { text, repeat, valid } of valueCases) {
    const changed = { ...request, value: text.repeat(repeat) };
    if (valid) assert.deepEqual(parseServiceRequest(changed), changed);
    else assert.throws(() => parseServiceRequest(changed));
  }
});
