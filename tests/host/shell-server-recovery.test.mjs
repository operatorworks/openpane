import assert from 'node:assert/strict';
import test from 'node:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtemp, rm, copyFile, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createShellService } from '@openpane/shell-server';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { createTrustedLoader } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { openUiAuthority } from '../../apps/host/build/tsc/ui-authority.js';
import { ownDirectory } from '../../apps/host/build/tsc/ownership.js';
import { candidate } from '../support/shell-server.mjs';
import { create, scope as inputScope, update } from '../a2ui/transport-fixture.mjs';
const scope = { ...inputScope, hostId: 'fixture' };
function key() { const keys = generateKeyPairSync('ed25519'); return { publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), sign: bytes => sign(null, bytes, keys.privateKey).toString('hex') }; }
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'o3b-')), releaseKey = key(); let server, authority, owner, store, checkpoint = () => {};
  const path = join(directory, 'ui.sqlite');
  const close = async () => { if (server) { await server.close(); server = undefined; store = undefined; } else if (store) { await store.close(); store = undefined; } if (authority) { await authority.close(); authority = undefined; } owner?.close(); owner = undefined; };
  async function open(purpose = 'startup') {
    owner = ownDirectory(directory);
    try {
      authority = openUiAuthority(directory, 'fixture', purpose, phase => checkpoint(phase)); await authority.prepareDatabase();
      store = createSqliteShellStore(path, authority.assertAdmission); authority.attachStore(store);
      const profile = authority.profile, loader = createTrustedLoader({ ...profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: authority.signer.publicKey, parseExperienceBundle });
      server = await createShellService({ profile, store, authority: authority.authority, admission: authority.admission, recoveryAdmission: authority.recoveryAdmission, signer: authority.signer,
        releasePublicKey: releaseKey.publicKey, builtin: candidate(releaseKey), build: { async build() { return candidate(releaseKey); } }, source: { async read() { throw new Error('No source'); } }, authorization: { async authorize() {}, async actionActor() { return 'fixture-actor'; } }, clock: { now: () => 1000 }, verifyContext: input => loader.context(input),
        limits: { operations: 4096, metadataBytes: 32 * 1024 * 1024, historyBytes: 32 * 1024 * 1024, contentBytes: 32 * 1024 * 1024, contents: 256, cohort: 32, outbox: 64, presence: 64, pins: 1024 } });
      return { profile, service: server.service, loader };
    } catch (error) { await close(); throw error; }
  }
  t.after(async () => { await close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await open();
  return { directory, path, ...initial, close, open, candidate: () => candidate(releaseKey), failAt(phase) { checkpoint = point => { if (point === phase) throw new Error('Injected crash ' + point); }; },
    identity: context => ({ installationId: initial.profile.installationId, profileId: initial.profile.profileId, recoveryEpoch: context.revision.recoveryEpoch, operationId: `1:${randomUUID()}` }),
    async restore(reference, restoreId = randomUUID()) {
      await close(); owner = ownDirectory(directory); authority = openUiAuthority(directory, 'fixture', 'maintenance', phase => checkpoint(phase));
      try { await authority.beginRestore(reference, restoreId); } finally { await close(); }
      return open();
    } };
}
test('real SQLite selection, replay, refresh and restart use the public service and adapter', async t => {
  const f = await fixture(t), before = await f.service.context(f.profile), request = { identity: f.identity(before), expectedSequence: 0 };
  const selected = await f.service.refresh(request); await f.close();
  const reopened = await f.open();
  assert.deepEqual(await reopened.service.refresh(request), selected);
  assert.deepEqual((await reopened.service.context(f.profile)).revision, before.revision);
  const db = new DatabaseSync(f.path, { readOnly: true });
  try { assert.equal(db.prepare('SELECT count(*) AS count FROM shell_outbox').get().count, 2); } finally { db.close(); }
});
test('external authority restores the target surfaces and issues higher-epoch reset with lower counters', async t => {
  const f = await fixture(t), old = await f.service.context(f.profile);
  await f.service.publishDisplay({ identity: f.identity(old), scope, expectedRevision: 0, operations: [create()] });
  const snapshot = join(f.directory, 'target.sqlite'); await f.close(); await copyFile(f.path, snapshot);
  const live = await f.open();
  await live.service.publishDisplay({ identity: f.identity(old), scope, expectedRevision: 1, operations: [update()] });
  for (let i = 0; i < 3; i++) await live.service.select({ identity: f.identity(old), expectedSequence: i, candidate: f.candidate() });
  const previous = await live.service.context(f.profile), restored = await f.restore(snapshot), current = await restored.service.context(f.profile);
  assert.equal(current.revision.recoveryEpoch, previous.revision.recoveryEpoch + 1);
  assert.equal(previous.revision.sequence, 3); assert.equal(current.revision.sequence, 0); assert.equal(current.cursor.position, 1); assert.equal(current.cursor.deliveryGeneration, 1);
  assert.equal(restored.loader.feed({ kind: 'reset', context: current }, previous).kind, 'reset');
  assert.throws(() => restored.loader.feed({ kind: 'change', context: previous }, current), /Stale/);
  assert.equal((await restored.service.latestDisplay(f.profile, scope, 'survey')).revision, 1);
  await assert.rejects(restored.service.refresh({ identity: f.identity(previous), expectedSequence: 0 }), error => error.reason === 'stale');
  await assert.rejects(restored.service.readDisplay(f.profile, previous.revision.recoveryEpoch, { scope, subscriptionId: 'sub', cursor: null }), error => error.reason === 'stale');
  const staleAck = { ...Object.fromEntries(['installationId', 'profileId', 'recoveryEpoch', 'sequence', 'shellArtifactHash', 'experienceHash'].map(key => [key, previous.revision[key]])), deliveryGeneration: previous.cursor.deliveryGeneration, documentId: 'main', incarnation: 'main', visual: 'painted', placement: 'inline' };
  await assert.rejects(restored.service.acknowledge(staleAck), error => error.reason === 'stale');
  await assert.rejects(restored.service.action({ identity: { ...f.identity(previous), scope, surfaceId: 'survey', surfaceRevision: 1, actionId: randomUUID() }, documentId: 'main', incarnation: 'main', componentId: 'submit', value: 'Edited', subscriptionId: 'sub' }, { async receipt() { assert.fail('Stale action queried conversation'); }, async submit() { assert.fail('Stale action dispatched'); } }), error => error.reason === 'stale');
  const controller = new AbortController(), feed = restored.service.watch({ kind: 'resume', context: previous }, controller.signal);
  assert.equal((await feed.next()).value.kind, 'reset'); controller.abort(); await feed.return();
});
for (const point of ['authority-advanced', 'target-installed', 'reset-committed']) test(`restore resumes exactly once after ${point}`, async t => {
  const f = await fixture(t), context = await f.service.context(f.profile), restoreId = randomUUID();
  await f.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 0, operations: [create()] });
  const snapshot = join(f.directory, 'target.sqlite'); await f.close(); await copyFile(f.path, snapshot);
  const live = await f.open(); await live.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 1, operations: [update()] });
  f.failAt(point); await assert.rejects(f.restore(snapshot, restoreId), /Injected crash/);
  f.failAt(null); const reopened = await f.open(), current = await reopened.service.context(f.profile);
  assert.equal(current.revision.recoveryEpoch, 2);
  assert.equal((await reopened.service.latestDisplay(f.profile, scope, 'survey')).revision, 1);
  const db = new DatabaseSync(f.path, { readOnly: true });
  try { const records = db.prepare('SELECT value FROM shell_outbox').all().map(row => JSON.parse(row.value)); assert.equal(records.filter(row => row.recoveryEpoch === 2 && row.kind === 'reset').length, 1); } finally { db.close(); }
  await f.close(); const restarted = await f.open(); assert.deepEqual(await restarted.service.context(f.profile), current);
});
test('missing authority and active authority with missing SQL refuse automatic initialization', async t => {
  const f = await fixture(t); await f.close();
  const bytes = await readFile(join(f.directory, 'ui-authority.json'));
  await unlink(join(f.directory, 'ui-authority.json'));
  await assert.rejects(f.open(), /without retained authority/);
  await writeFile(join(f.directory, 'ui-authority.json'), bytes, { mode: 0o600 });
  await unlink(f.path); await assert.rejects(f.open(), /no database/);
  const restored = await f.restore(null); assert.equal((await restored.service.context(f.profile)).revision.recoveryEpoch, 2);
});
test('SQLite reads serialize with suspended rollback and expired repositories cannot autocommit', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'o3b-sql-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const scope = new AsyncLocalStorage(), profile = { installationId: 'fixture', profileId: 'profile' }, store = createSqliteShellStore(join(directory, 'ui.sqlite'), () => { if (!scope.getStore()) throw new Error('Admission required'); });
  t.after(() => store.close()); let resume, entered, escaped;
  const ready = new Promise(resolve => { entered = resolve; }), release = new Promise(resolve => { resume = resolve; });
  const write = scope.run(true, () => store.transaction(profile, async tx => { escaped = tx; await tx.presence.recordHighest('broker', 'main', 99); entered(); await release; throw new Error('Rollback'); }));
  const rejected = assert.rejects(write, /Rollback/); await ready;
  let read = false; const snapshot = scope.run(true, () => store.readSnapshot(profile, async tx => { read = true; return tx.presence.highest('broker', 'main'); }));
  await new Promise(resolve => setImmediate(resolve)); assert.equal(read, false); resume(); await rejected; assert.equal(await snapshot, null);
  await assert.rejects(escaped.presence.recordHighest('broker', 'main', 100), /ended/);
});
test('lost staged target keeps advanced authority closed instead of activating the original database', async t => {
  const f = await fixture(t), snapshot = join(f.directory, 'target.sqlite'), restoreId = randomUUID();
  await f.close(); await copyFile(f.path, snapshot); await f.open(); f.failAt('authority-advanced');
  await assert.rejects(f.restore(snapshot, restoreId), /Injected crash/); f.failAt(null);
  const marker = JSON.parse(await readFile(join(f.directory, 'ui-authority.json'), 'utf8'));
  await unlink(join(f.directory, 'ui-restore-staging', marker.marker.stagedTargetReference));
  await assert.rejects(f.open());
  const refused = JSON.parse(await readFile(join(f.directory, 'ui-authority.json'), 'utf8'));
  assert.equal(refused.phase, 'recovering'); assert.equal(refused.recoveryEpoch, 2);
});
test('builtin reset interrupted after advance installs the explicit empty target', async t => {
  const f = await fixture(t), context = await f.service.context(f.profile);
  await f.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 0, operations: [create()] });
  f.failAt('authority-advanced'); await assert.rejects(f.restore(null), /Injected crash/); f.failAt(null);
  const reopened = await f.open(); assert.equal((await reopened.service.context(f.profile)).revision.recoveryEpoch, 2);
  assert.equal(await reopened.service.latestDisplay(f.profile, scope, 'survey'), null);
});
test('pending restore identity refuses changed target bytes without advancing again', async t => {
  const f = await fixture(t), context = await f.service.context(f.profile), snapshot = join(f.directory, 'target.sqlite'), changed = join(f.directory, 'changed.sqlite'), restoreId = randomUUID();
  await f.close(); await copyFile(f.path, snapshot); const reopened = await f.open();
  await reopened.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 0, operations: [create()] });
  await f.close(); await copyFile(f.path, changed); await f.open();
  f.failAt('authority-advanced'); await assert.rejects(f.restore(snapshot, restoreId), /Injected crash/); f.failAt(null);
  await assert.rejects(f.restore(changed, restoreId), /different target bytes/);
  const resumed = await f.open(); assert.equal((await resumed.service.context(f.profile)).revision.recoveryEpoch, 2);
  assert.equal(await resumed.service.latestDisplay(f.profile, scope, 'survey'), null);
});
test('SQLite preserves ordinary display JSON whose fields resemble the binary codec', async t => {
  const f = await fixture(t), context = await f.service.context(f.profile), original = create();
  const operation = { ...original, createSurface: { ...original.createSurface, dataModel: { ...original.createSurface.dataModel, binaryLike: { shellBytes: 'ordinary text' } } } };
  const receipt = await f.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 0, operations: [operation] });
  const publication = await f.service.latestDisplay(f.profile, scope, receipt.surfaceId);
  assert.deepEqual(publication.event.content.a2ui_operations[0].createSurface.dataModel.binaryLike, { shellBytes: 'ordinary text' });
});
test('restoring a snapshot from before action admission cannot dispatch the same published control twice', async t => {
  const f = await fixture(t), before = await f.service.context(f.profile);
  const publication = await f.service.publishDisplay({ identity: f.identity(before), scope, expectedRevision: 0, operations: [create()] });
  const snapshot = join(f.directory, 'before-action.sqlite');
  await f.close(); await copyFile(f.path, snapshot);
  const retained = new DatabaseSync(join(f.directory, 'conversation-receipts.sqlite'));
  retained.exec('CREATE TABLE receipts(id TEXT PRIMARY KEY, value TEXT NOT NULL)');
  t.after(() => retained.close());
  const conversation = {
    async receipt(id) { const row = retained.prepare('SELECT value FROM receipts WHERE id=?').get(id); return row ? JSON.parse(row.value) : null; },
    async submit(command, admission) {
      return admission.withAdmission(() => {
        const existing = retained.prepare('SELECT value FROM receipts WHERE id=?').get(command.clientCommandId);
        if (existing) return { kind: 'receipt', receipt: JSON.parse(existing.value) };
        const receipt = { scope, clientCommandId: command.clientCommandId, hostOperationId: randomUUID(), sequence: 1, state: { kind: 'pending' } };
        retained.prepare('INSERT INTO receipts VALUES (?,?)').run(command.clientCommandId, JSON.stringify(receipt));
        return { kind: 'receipt', receipt };
      });
    },
  };
  const presence = (context, name) => ({ profile: f.profile, recoveryEpoch: context.revision.recoveryEpoch, documentId: name, incarnation: name,
    presenceSequence: 1, visible: true, nativePlacement: false, placement: null, display: { scope, subscriptionId: 'sub', cursor: null },
    context: { hostId: f.profile.installationId, profileId: f.profile.profileId, role: 'main', brokerInstance: name, label: 'main', documentIncarnation: name, viewId: 'main' } });
  const request = (context, requestEpoch, name) => ({ identity: { ...f.profile, recoveryEpoch: context.revision.recoveryEpoch, operationId: `${requestEpoch}:${randomUUID()}`,
    scope, surfaceId: publication.surfaceId, surfaceRevision: publication.revision, actionId: randomUUID() },
    componentId: 'submit', value: 'Edited', documentId: name, incarnation: name, subscriptionId: 'sub' });
  const live = await f.open();
  await live.service.present(presence(before, 'original'));
  const original = request(before, 1, 'original');
  await live.service.action(original, conversation);
  assert.equal(retained.prepare('SELECT count(*) AS count FROM receipts').get().count, 1);
  const restored = await f.restore(snapshot), current = await restored.service.context(f.profile);
  assert.equal(current.revision.recoveryEpoch, before.revision.recoveryEpoch + 1);
  assert.equal((await restored.service.latestDisplay(f.profile, scope, publication.surfaceId)).publicationId, publication.publicationId);
  await assert.rejects(restored.service.action(original, conversation), error => error.reason === 'stale');
  await restored.service.present(presence(current, 'restored'));
  await restored.service.action(request(current, 2, 'restored'), conversation);
  assert.equal(retained.prepare('SELECT count(*) AS count FROM receipts').get().count, 1,
    'The original published control already admitted a command; restoring UI SQL must not permit a second command identity');
});
