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
  const directory = await mkdtemp(join(tmpdir(), 'o3b-')), releaseKey = key(); let server, authority, owner, store, actor = 'fixture-actor', checkpoint = () => {};
  const path = join(directory, 'ui.sqlite');
  const close = async () => { if (server) { await server.close(); server = undefined; store = undefined; } else if (store) { await store.close(); store = undefined; } if (authority) { await authority.close(); authority = undefined; } owner?.close(); owner = undefined; };
  async function open(purpose = 'startup') {
    owner = ownDirectory(directory);
    try {
      authority = openUiAuthority(directory, 'fixture', purpose, phase => checkpoint(phase)); await authority.prepareDatabase();
      store = createSqliteShellStore(path, authority.assertAdmission); authority.attachStore(store);
      const profile = authority.profile, loader = createTrustedLoader({ ...profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: authority.signer.publicKey, parseExperienceBundle });
      server = await createShellService({ profile, store, authority: authority.authority, admission: authority.admission, recoveryAdmission: authority.recoveryAdmission, actionJournal: authority.actionJournal, signer: authority.signer,
        releasePublicKey: releaseKey.publicKey, builtin: candidate(releaseKey), build: { async build() { return candidate(releaseKey); } }, source: { async read() { throw new Error('No source'); } }, authorization: { async authorize() {}, async actionActor() { return actor; } }, clock: { now: () => 1000 }, verifyContext: input => loader.context(input),
        limits: { operations: 4096, metadataBytes: 32 * 1024 * 1024, historyBytes: 32 * 1024 * 1024, contentBytes: 32 * 1024 * 1024, contents: 256, cohort: 32, outbox: 64, presence: 64, pins: 1024 } });
      return { profile, service: server.service, loader };
    } catch (error) { await close(); throw error; }
  }
  t.after(async () => { await close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await open();
  return { directory, path, ...initial, close, open, setActor(value) { actor = value; },
    retained: actionId => authority.admission.run(authority.profile, () => authority.actionJournal.action(authority.profile, actionId)),
    candidate: () => candidate(releaseKey), failAt(phase) { checkpoint = point => { if (point === phase) throw new Error('Injected crash ' + point); }; },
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
  const originalIdentity = f.identity(old);
  const originalReceipt = await f.service.publishDisplay({ identity: originalIdentity, scope, expectedRevision: 0, operations: [create()] });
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
  assert.deepEqual(await restored.service.displayStatus({ ...originalIdentity, recoveryEpoch: current.revision.recoveryEpoch }, scope), originalReceipt);
  await assert.rejects(restored.service.refresh({ identity: f.identity(previous), expectedSequence: 0 }), error => error.reason === 'stale');
  await assert.rejects(restored.service.readDisplay(f.profile, previous.revision.recoveryEpoch, { identity: { ...f.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null }), error => error.reason === 'stale');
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
for (const variant of ['restore', 'lost reply', 'restart', 'compaction', 'changed body and actor', 'missing UI']) test(`restoring a snapshot from before action admission cannot dispatch the same published control twice: ${variant}`, async t => {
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
        if (variant === 'lost reply') throw new Error('Lost action reply');
        return { kind: 'receipt', receipt };
      });
    },
  };
  const presence = (context, name) => ({ profile: f.profile, recoveryEpoch: context.revision.recoveryEpoch, documentId: name, incarnation: name,
    presenceSequence: 1, visible: true, nativePlacement: false, placement: null, display: { identity: { ...f.profile, recoveryEpoch: context.revision.recoveryEpoch }, scope, subscriptionId: 'sub', cursor: null },
    context: { hostId: f.profile.installationId, profileId: f.profile.profileId, role: 'main', brokerInstance: name, label: 'main', documentIncarnation: name, viewId: 'main' } });
  const request = (context, requestEpoch, name) => ({ identity: { ...f.profile, recoveryEpoch: context.revision.recoveryEpoch, operationId: `${requestEpoch}:${randomUUID()}`,
    scope, surfaceId: publication.surfaceId, surfaceRevision: publication.revision, actionId: randomUUID() },
    componentId: 'submit', value: 'Edited', documentId: name, incarnation: name, subscriptionId: 'sub' });
  const live = await f.open();
  await live.service.present(presence(before, 'original'));
  const original = request(before, 1, 'original');
  if (variant === 'lost reply') await assert.rejects(live.service.action(original, conversation), /Lost action reply/);
  else await live.service.action(original, conversation);
  if (variant === 'restart') { await f.close(); await f.open(); }
  if (variant === 'compaction') await live.service.compact({ expectedRecoveryEpoch: 1, profile: f.profile, expectedRequestEpoch: 1, abandonWaits: true });
  if (variant === 'missing UI') {
    await f.close(); await unlink(f.path); await assert.rejects(f.open(), /no database/);
  }
  assert.equal(retained.prepare('SELECT count(*) AS count FROM receipts').get().count, 1);
  const restored = await f.restore(snapshot), current = await restored.service.context(f.profile);
  assert.equal(current.revision.recoveryEpoch, before.revision.recoveryEpoch + 1);
  assert.equal((await restored.service.latestDisplay(f.profile, scope, publication.surfaceId)).publicationId, publication.publicationId);
  await assert.rejects(restored.service.action(original, conversation), error => error.reason === 'stale');
  await restored.service.present(presence(current, 'restored'));
  const retry = request(current, 2, 'restored');
  if (variant === 'changed body and actor') {
    await assert.rejects(restored.service.action({ ...retry, value: 'Changed' }, conversation), error => error.reason === 'conflict');
    f.setActor('different-actor');
    await assert.rejects(restored.service.action(retry, conversation), error => error.reason === 'conflict');
    f.setActor('fixture-actor');
    await assert.rejects(restored.service.action({ ...retry, identity: { ...retry.identity, actionId: original.identity.actionId } }, conversation), error => error.reason === 'conflict');
  }
  const reconciled = await restored.service.action(retry, conversation);
  assert.equal(reconciled.action.kind, 'prior');
  assert.equal(reconciled.action.requestId, original.identity.actionId);
  assert.equal(reconciled.action.result.receipt.clientCommandId, (await f.retained(original.identity.actionId)).action.command.clientCommandId);
  assert.equal(retained.prepare('SELECT count(*) AS count FROM receipts').get().count, 1,
    'The original published control already admitted a command; restoring UI SQL must not permit a second command identity');
});
test('retained journal public conformance survives owner restart independently of SQL', async t => {
  const { runActionJournalConformance } = await import('@openpane/shell-server/conformance');
  const directory = await mkdtemp(join(tmpdir(), 'o3b-journal-'));
  let owner = ownDirectory(directory), authority = openUiAuthority(directory, 'fixture');
  // Initialize only the authority's SQL baseline through the public factory.
  const releaseKey = key();
  const open = async () => {
    await authority.prepareDatabase();
    const store = createSqliteShellStore(join(directory, 'ui.sqlite'), authority.assertAdmission); authority.attachStore(store);
    const loader = createTrustedLoader({ ...authority.profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: authority.signer.publicKey, parseExperienceBundle });
    return createShellService({ profile: authority.profile, store, authority: authority.authority, admission: authority.admission, recoveryAdmission: authority.recoveryAdmission, actionJournal: authority.actionJournal,
      signer: authority.signer, releasePublicKey: releaseKey.publicKey, builtin: candidate(releaseKey), build: { async build() { return candidate(releaseKey); } }, source: { async read() { throw new Error('No source'); } },
      authorization: { async authorize() {}, async actionActor() { return 'actor'; } }, clock: { now: () => 1000 }, verifyContext: value => loader.context(value),
      limits: { operations: 4096, metadataBytes: 32 * 1024 * 1024, historyBytes: 32 * 1024 * 1024, contentBytes: 32 * 1024 * 1024, contents: 256, cohort: 32, outbox: 64, presence: 64, pins: 1024 } });
  };
  let server = await open();
  t.after(async () => { await server.close(); await authority.close(); owner.close(); await rm(directory, { recursive: true, force: true }); });
  const { a2uiCommandId } = await import('@openpane/core/a2ui');
  const profile = authority.profile, actionId = randomUUID();
  const row = { admission: 'uncertain', control: { scope, surfaceId: 'survey', publicationId: randomUUID(), componentId: 'submit', surfaceRevision: 1 }, semanticDigest: 'a'.repeat(64),
    action: { operationIdentity: { ...profile, recoveryEpoch: 1, operationId: `1:${randomUUID()}`, scope, surfaceId: 'survey', surfaceRevision: 1, actionId }, recoveryEpoch: 1, scope, actionId, surfaceId: 'survey', componentId: 'submit', revision: 1, actor: 'actor', digest: 'b'.repeat(64),
      command: { version: 1, scope, clientCommandId: a2uiCommandId(actionId), body: { kind: 'send', text: 'fixture' } }, result: null, bytes: 4096, createdAt: 1000 } };
  await runActionJournalConformance({ profile, admission: authority.admission, journal: authority.actionJournal, async reopen() {
    await server.close(); await authority.close(); owner.close(); owner = ownDirectory(directory); authority = openUiAuthority(directory, 'fixture'); server = await open();
    return { admission: authority.admission, journal: authority.actionJournal };
  } }, row);
  const journalBytes = await readFile(join(directory, 'ui-action-admissions.json'));
  for (const invalid of ['actor', 'result', 'binding', 'scope', 'surfaceId', 'surfaceRevision', 'actionId']) {
    const id = randomUUID(), candidate = structuredClone(row);
    candidate.action.actionId = id; candidate.action.operationIdentity.actionId = id; candidate.action.operationIdentity.operationId = `1:${randomUUID()}`; candidate.action.command.clientCommandId = a2uiCommandId(id);
    candidate.control.publicationId = randomUUID();
    if (invalid === 'actor') candidate.action.actor = 'x'.repeat(205);
    if (invalid === 'result') candidate.action.result = {};
    if (invalid === 'binding') candidate.action.componentId = 'different';
    if (['scope', 'surfaceId', 'surfaceRevision', 'actionId'].includes(invalid)) delete candidate.action.operationIdentity[invalid];
    await assert.rejects(authority.admission.run(profile, () => authority.actionJournal.reserve(profile, candidate)));
    assert.deepEqual(await readFile(join(directory, 'ui-action-admissions.json')), journalBytes);
  }
  await assert.rejects(authority.actionJournal.action(profile, actionId), /admission/);
  let escaped;
  await authority.admission.run(profile, async () => { escaped = new Promise(resolve => setTimeout(() => resolve(authority.actionJournal.reserve(profile, row)), 10)); });
  await assert.rejects(escaped, /admission/);
});
test('missing or unsafe retained journal refuses startup without replacement', async t => {
  const f = await fixture(t); await f.close();
  const path = join(f.directory, 'ui-action-admissions.json'), bytes = await readFile(path);
  await unlink(path); await assert.rejects(f.open());
  await writeFile(path, bytes, { mode: 0o644 }); await assert.rejects(f.open(), /private owned storage/);
});
test('offline CLI restore uses exclusive ownership and retains journal outside restored SQL', async t => {
  const { restoreUiOffline } = await import('../../apps/host/build/tsc/ui-maintenance.js');
  const f = await fixture(t), context = await f.service.context(f.profile);
  await f.service.publishDisplay({ identity: f.identity(context), scope, expectedRevision: 0, operations: [create()] });
  const snapshot = join(f.directory, 'offline-target.sqlite'); await f.close(); await copyFile(f.path, snapshot);
  const db = new DatabaseSync(join(f.directory, 'host.sqlite'));
  try { db.exec('CREATE TABLE service_identity(singleton INTEGER PRIMARY KEY, host TEXT NOT NULL)'); db.prepare('INSERT INTO service_identity VALUES(1,?)').run('fixture'); } finally { db.close(); }
  const input = { directory: f.directory, assetsDirectory: new URL('../../apps/desktop/web-dist-browser/', import.meta.url).pathname, snapshot, restoreId: randomUUID() };
  const owner = ownDirectory(f.directory);
  try { await assert.rejects(restoreUiOffline(input), /Another host/); } finally { owner.close(); }
  const journal = await readFile(join(f.directory, 'ui-action-admissions.json'));
  const restored = await restoreUiOffline(input);
  assert.equal(restored.context.revision.recoveryEpoch, 2);
  assert.deepEqual(await readFile(join(f.directory, 'ui-action-admissions.json')), journal);
  // A retry of the completed restore must not advance a second time.
  assert.deepEqual(await restoreUiOffline(input), restored);
  const { execFile } = await import('node:child_process'), { promisify } = await import('node:util');
  const { stdout } = await promisify(execFile)(process.execPath, ['apps/host/dist/main.js', 'ui', '--data-dir', f.directory, 'maintenance', 'restore', '--snapshot', snapshot, '--restore-id', input.restoreId], { cwd: new URL('../../', import.meta.url).pathname });
  assert.deepEqual(JSON.parse(stdout), restored);
});

test('exported service conformance runs against retained authority and the SQLite adapter', async t => {
  const { runShellServiceConformance } = await import('@openpane/shell-server/conformance');
  const f = await fixture(t), initial = await f.service.context(f.profile);
  await runShellServiceConformance({ profile: f.profile, service: f.service, candidate: f.candidate(), identity: () => f.identity(initial), async reopen() { await f.close(); return (await f.open()).service; } });
});


test('older SQL restore refuses old administrative authority even when request counters and document identity match', async t => {
  const f = await fixture(t), old = await f.service.context(f.profile), snapshot = join(f.directory, 'administrative-target.sqlite');
  await f.close(); await copyFile(f.path, snapshot);
  const restored = await f.restore(snapshot), state = await restored.service.readUiState(f.profile), epoch = state.context.revision.recoveryEpoch;
  assert.equal(epoch, old.revision.recoveryEpoch + 1);
  const main = { profile: f.profile, recoveryEpoch: epoch, documentId: 'main', incarnation: 'main', presenceSequence: 1,
    visible: true, nativePlacement: false, placement: null, display: null,
    context: { hostId: f.profile.installationId, profileId: f.profile.profileId, role: 'main', brokerInstance: 'epoch-broker', label: 'main', documentIncarnation: 'main', viewId: 'main' } };
  await restored.service.present(main);
  await assert.rejects(restored.service.relay({ main: { ...main, recoveryEpoch: old.revision.recoveryEpoch }, children: [], departed: ['main'] }), error => error.reason === 'stale');
  await assert.rejects(restored.service.compact({ profile: f.profile, expectedRecoveryEpoch: old.revision.recoveryEpoch, expectedRequestEpoch: state.requestEpoch, abandonWaits: true }), error => error.reason === 'stale');
  assert.equal((await restored.service.readUiState(f.profile)).requestEpoch, state.requestEpoch);
  const selected = await restored.service.refresh({ identity: { ...f.profile, recoveryEpoch: epoch, operationId: `${state.requestEpoch}:${randomUUID()}` }, expectedSequence: state.context.revision.sequence });
  assert.equal(selected.delivery.participants.length, 1, 'stale relay cannot depart the current incarnation');
});

test('FIX1 completed restore A survives intervening restore B', async t => {
 const f=await fixture(t), a=join(f.directory,'a.sqlite'); await f.close(); await copyFile(f.path,a); await f.open();
 await f.restore(a,'restore-a'); const live=await f.restore(a,'restore-b'), before=await live.service.context(f.profile);
 await live.service.publishDisplay({identity:{...f.identity(before),operationId:`${(await live.service.readUiState(f.profile)).requestEpoch}:${randomUUID()}`},scope,expectedRevision:0,operations:[create()]});
 const again=await f.restore(a,'restore-a'); assert.equal((await again.service.context(f.profile)).revision.recoveryEpoch,before.revision.recoveryEpoch);
 assert.ok(await again.service.latestDisplay(f.profile,scope,'survey'));
 const changed=join(f.directory,'changed-after-b.sqlite');await f.close();await copyFile(f.path,changed);await f.open();
 await assert.rejects(f.restore(changed,'restore-a'), /different target bytes/);
 const preserved=await f.open();assert.equal((await preserved.service.context(f.profile)).revision.recoveryEpoch,before.revision.recoveryEpoch);
 assert.ok(await preserved.service.latestDisplay(f.profile,scope,'survey'));
});
for(const damage of ['corrupt','unsupported','profile-json','profile-type']) test(`FIX1 offline restore over ${damage} incumbent`, async t=>{
 const f=await fixture(t), snapshot=join(f.directory,'good.sqlite'); await f.close(); await copyFile(f.path,snapshot);
 if(damage.startsWith('profile')) {const db=new DatabaseSync(f.path); db.prepare('UPDATE shell_profiles SET value=?').run(damage==='profile-json'?'{invalid':new Uint8Array([0]));db.close();} else if(damage==='corrupt') await writeFile(f.path,'CORRUPTED BYTES'); else {const db=new DatabaseSync(f.path);db.exec('PRAGMA user_version=999');db.close();}
 for (const suffix of ['-journal', '-wal', '-shm']) await writeFile(f.path + suffix, 'stale sidecar', {mode:0o600});
 const live=await f.restore(snapshot,'restore-good'); assert.equal((await live.service.context(f.profile)).revision.recoveryEpoch,2);
});
test('FIX1 first initialization resumes from its durable marker', async t=>{
 const f=await fixture(t);await f.close();await unlink(f.path);await unlink(join(f.directory,'ui-authority.json'));await unlink(join(f.directory,'ui-action-admissions.json'));
 f.failAt('initialization-recorded');await assert.rejects(f.open(),/Injected crash/);f.failAt(null);
 const live=await f.open();assert.ok(await live.service.context(live.profile));
});
test('FIX1 close rejects admission arriving during drain', async t=>{
 const f=await fixture(t);await f.close(); const a=openUiAuthority(f.directory,'fixture');
 let release,enter;const started=new Promise(r=>enter=r),gate=new Promise(r=>release=r);
 const first=a.admission.run(a.profile,async()=>{enter();await gate;});await started;
 const closing=a.close(); const late=a.admission.run(a.profile,async()=> 'late'); const rejected=assert.rejects(late,/closed/);
 release();await first;await closing;await rejected;
});

test('FIX2 recovery retires high-generation pins from the previous epoch',async t=>{
 const f=await fixture(t), current=await f.service.context(f.profile);
 const main={profile:f.profile,recoveryEpoch:1,documentId:'returning',incarnation:'returning',presenceSequence:1,visible:true,nativePlacement:false,placement:null,display:null,context:{hostId:'fixture',profileId:f.profile.profileId,role:'main',brokerInstance:'fixture',label:'main',documentIncarnation:'returning',viewId:'main'}};
 await f.service.present(main);
 for(let i=0;i<6;i++)await f.service.refresh({identity:f.identity(current),expectedSequence:0});
 const db=new DatabaseSync(f.path);assert.ok(JSON.parse(db.prepare('SELECT value FROM shell_pins').get().value).generation>1);db.close();
 const snapshot=join(f.directory,'pins.sqlite');await f.close();await copyFile(f.path,snapshot);
 const live=await f.restore(snapshot,'restore-pins');
 await live.service.present({...main,recoveryEpoch:2,presenceSequence:2});
 const restoredDb=new DatabaseSync(f.path);try{assert.equal(restoredDb.prepare('SELECT count(*) AS count FROM shell_pins').get().count,0);}finally{restoredDb.close();}
});

for (const field of ['scope', 'surfaceId', 'surfaceRevision', 'actionId']) test(`startup refuses retained action identity missing ${field}`, async t => {
 const f=await fixture(t), context=await f.service.context(f.profile);
 await f.service.publishDisplay({identity:f.identity(context),scope,expectedRevision:0,operations:[create()]});
 await f.service.present({profile:f.profile,recoveryEpoch:1,documentId:'main',incarnation:'main',presenceSequence:1,visible:true,nativePlacement:false,placement:null,
  display:{identity:{...f.profile,recoveryEpoch:1},scope,subscriptionId:'sub',cursor:null},
  context:{hostId:'fixture',profileId:f.profile.profileId,role:'main',brokerInstance:'fixture',label:'main',documentIncarnation:'main',viewId:'main'}});
 await f.service.action({identity:{...f.identity(context),scope,surfaceId:'survey',surfaceRevision:1,actionId:randomUUID()},componentId:'submit',value:'Edited',documentId:'main',incarnation:'main',subscriptionId:'sub'},
  {async receipt(){return null;},async submit(){return {kind:'send-awaiting-confirmation'};}});
 await f.close();
 const path=join(f.directory,'ui-action-admissions.json'), journal=JSON.parse(await readFile(path,'utf8'));
 delete journal.rows[0].action.operationIdentity[field];
 const damaged=JSON.stringify(journal);await writeFile(path,damaged);
 await assert.rejects(f.open());
 assert.equal(await readFile(path,'utf8'),damaged);
});
