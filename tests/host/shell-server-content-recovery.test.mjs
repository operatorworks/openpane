import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serviceFixture } from '../support/shell-server.mjs';
import { experienceBundle } from '../application/experience-test-support.mjs';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { create, scope as originalScope } from '../a2ui/transport-fixture.mjs';
import { randomUUID } from 'node:crypto';

// Port the existing ui-store selected-content startup recovery assertion to the
// public service/SQLite composition. Do not edit a signature or restore authority.
for (const damage of ['missing', 'invalid', 'unsupported', 'dependency', 'metadata', 'null', 'partial', 'blob']) test(`current-schema ${damage} selected content recovers to a signed builtin selection`, async t => {
  const keys = await serviceFixture(); t.after(() => keys.close());
  const directory = await mkdtemp(join(tmpdir(), 'openpane-content-recovery-'));
  const input = { directory, installationId: 'fixture', fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } } };
  let shell = await openUiShell(input), facade = new UiService(shell, () => ({ items: [], after: null }));
  t.after(async () => { await facade.close(); await rm(directory, { recursive: true, force: true }); });
  const initial = await facade.context(), bundle = experienceBundle({ id: 'startup-recovery' });
  const selected = await facade.apply(initial.context, `1:${randomUUID()}`, 0, bundle);
  const scope = { ...originalScope, hostId: 'fixture' };
  const publication = await facade.publishDisplay(selected.context, { scope, publicationId: `1:${randomUUID()}`, expectedRevision: 0, operations: [create()] });
  await facade.close();
  const db = new DatabaseSync(join(directory, 'ui.sqlite'));
  try {
    if (damage === 'blob') db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(new Uint8Array([0]), bundle.digest);
    else if (['null','partial'].includes(damage)) db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(damage === 'null' ? 'null' : '{"bytes":{"shellBytes":"AA=="}}', bundle.digest);
    else if (damage === 'missing') assert.equal(db.prepare('DELETE FROM shell_content WHERE id=?').run(bundle.digest).changes, 1);
    else if (damage === 'invalid') assert.equal(db.prepare('UPDATE shell_content SET value=? WHERE id=?').run('{invalid', bundle.digest).changes, 1);
    else if (damage === 'unsupported') {
      const stored = JSON.parse(db.prepare('SELECT value FROM shell_content WHERE id=?').get(bundle.digest).value);
      const bytes = JSON.parse(Buffer.from(stored.bytes.shellBytes, 'base64').toString()); bytes.manifest.schemaVersion = 999;
      stored.bytes.shellBytes = Buffer.from(JSON.stringify(bytes)).toString('base64');
      db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(JSON.stringify(stored), bundle.digest);
    } else if (damage === 'metadata') {
      const stored = JSON.parse(db.prepare('SELECT value FROM shell_content WHERE id=?').get(bundle.digest).value);
      stored.kind = 'executable'; stored.dependencies = ['f'.repeat(64)];
      db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(JSON.stringify(stored), bundle.digest);
    } else {
      const artifact = JSON.parse(db.prepare('SELECT value FROM shell_content WHERE id=?').get(selected.context.revision.shellArtifactHash).value);
      db.prepare('DELETE FROM shell_content WHERE id=?').run(artifact.dependencies[0]);
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally { db.close(); }
  shell = await openUiShell(input); facade = new UiService(shell, () => ({ items: [], after: null }));
  const current = await facade.context();
  shell.loader.context(current.context);
  assert.deepEqual(shell.profile, { installationId: initial.hostId, profileId: initial.profileId });
  assert.equal((await shell.service.latestDisplay(shell.profile, scope, publication.surfaceId)).publicationId, publication.publicationId);
  assert.equal(current.context.revision.experienceHash, null, 'Startup still advertises unavailable selected content instead of a signed builtin fallback');
  assert.equal(current.context.revision.sequence, selected.context.revision.sequence + 1);
  assert.equal(current.context.revision.recoveryEpoch, selected.context.revision.recoveryEpoch);
  assert.match(current.fault, /unavailable|invalid|missing|unsupported/i);
  const recoveredState = await shell.service.readUiState(shell.profile);
  await facade.close();
  shell = await openUiShell(input); facade = new UiService(shell, () => ({ items: [], after: null }));
  assert.deepEqual(await facade.context(), current, 'Restart must not repeat fallback or clear its notice');
  const repaired = await facade.apply(current.context, `1:${randomUUID()}`, current.revision, bundle);
  assert.equal(repaired.context.revision.experienceHash, bundle.digest);
  assert.equal((await facade.context()).fault, null);
  assert.equal(repaired.context.revision.recoveryEpoch, current.context.revision.recoveryEpoch);
  assert.equal((await shell.service.readUiState(shell.profile)).requestEpoch, recoveredState.requestEpoch);
});

for (const damage of ['missing', 'invalid', 'unsupported']) test(`${damage} healthy and previous-healthy content normalizes durably without changing selected context`, async t => {
  const fixture = await serviceFixture(); t.after(() => fixture.close());
  const first = experienceBundle({ id: 'fallback-content' }), second = experienceBundle({ id: 'valid-selection' });
  await fixture.service.select({ identity: fixture.identity(), expectedSequence: 0, candidate: fixture.candidate(first) });
  await fixture.service.select({ identity: fixture.identity(), expectedSequence: 1, candidate: fixture.candidate(second) });
  const state = fixture.state.values().next().value;
  state.profile.healthy = state.profile.previousHealthy = { shellArtifactHash: state.profile.context.revision.shellArtifactHash, experienceHash: first.digest };
  if (['null','partial'].includes(damage)) db.prepare('UPDATE shell_content SET value=? WHERE id=?').run(damage === 'null' ? 'null' : '{"bytes":{"shellBytes":"AA=="}}', bundle.digest);
    else if (damage === 'missing') state.content.delete(first.digest);
  else {
    const content = state.content.get(first.digest);
    const bytes = structuredClone(first); if (damage === 'unsupported') bytes.manifest.schemaVersion = 999;
    content.bytes = new TextEncoder().encode(damage === 'invalid' ? '{invalid' : JSON.stringify(bytes));
  }
  const before = await fixture.service.context(fixture.profile);
  await fixture.restart();
  const after = await fixture.service.readUiState(fixture.profile);
  assert.deepEqual(after.context, before);
  assert.equal(after.previousHealthy.experienceHash, null);
  assert.equal(fixture.state.values().next().value.profile.healthy.experienceHash, null);
  assert.match(after.fault, /unavailable fallback/i);
  await fixture.restart();
  assert.deepEqual(await fixture.service.readUiState(fixture.profile), after);
});

for (const point of ['signer', 'profile', 'outbox', 'commit']) test(`startup fallback ${point} failure rolls back and retries exactly once`, async t => {
  const fixture = await serviceFixture(); t.after(() => fixture.close());
  const bundle = experienceBundle({ id: 'startup-failure' });
  await fixture.service.select({ identity: fixture.identity(), expectedSequence: 0, candidate: fixture.candidate(bundle) });
  const state = fixture.state.values().next().value;
  state.content.delete(bundle.digest);
  const before = structuredClone(state);
  const sign = fixture.options.signer.sign;
  if (point === 'signer') fixture.options.signer.sign = () => { throw new Error('Injected signer'); };
  else fixture.fail(point);
  await assert.rejects(fixture.restart(), /Injected/);
  assert.deepEqual(fixture.state.values().next().value, before);
  fixture.options.signer.sign = sign; fixture.fail(null);
  await fixture.restart();
  const recovered = await fixture.service.readUiState(fixture.profile);
  assert.equal(recovered.context.revision.sequence, 2);
  assert.equal(recovered.context.revision.experienceHash, null);
  await fixture.restart();
  assert.deepEqual(await fixture.service.readUiState(fixture.profile), recovered);
});

test('FIX1 startup fallback settles old operation and prune tolerates corrupt row',async t=>{
 const keys=await serviceFixture();t.after(()=>keys.close());const directory=await mkdtemp(join(tmpdir(),'fix1-content-'));
 const input={directory,installationId:'fixture',fixed:{candidate:keys.candidate(),releasePublicKey:keys.options.releasePublicKey},authorization:{async authorize(){},async actionActor(){return 'owner';}}};
 let shell=await openUiShell(input);t.after(async()=>{await shell.close();await rm(directory,{recursive:true,force:true});});
 const pres=keys.presence();pres.profile=shell.profile;pres.context.profileId=shell.profile.profileId;await shell.service.present(pres);
 const bundle=experienceBundle({id:'fix1'}), identity={...shell.profile,recoveryEpoch:1,operationId:`1:${randomUUID()}`};
 await shell.service.select({identity,expectedSequence:0,candidate:keys.candidate(bundle)});await shell.close();
 const db=new DatabaseSync(join(directory,'ui.sqlite'));db.prepare('UPDATE shell_content SET value=? WHERE id=?').run('{invalid',bundle.digest);db.close();
 shell=await openUiShell(input); const status=await shell.service.status(identity);assert.equal(status.receipt.outcome.kind,'committed');assert.equal(status.delivery.participants[0].visual.kind,'superseded');
 await shell.service.prune({identity:{...identity,operationId:`1:${randomUUID()}`},keep:0});
});

test('FIX2 installed executable change advances signed selection and retains experience', async t => {
 const { generateKeyPairSync, sign } = await import('node:crypto');
 const { artifactHash, artifactSigningBytes, sha256 } = await import('@openpane/shell');
 const { candidate } = await import('../support/shell-server.mjs');
 const pair=generateKeyPairSync('ed25519'), releaseKey={publicKey:pair.publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex'),sign:bytes=>sign(null,bytes,pair.privateKey).toString('hex')};
 const first=candidate(releaseKey), second=structuredClone(first), bytes=new TextEncoder().encode('export default 43;');
 second.resources[0].bytes=bytes;second.release.artifact.assets[0].bytes=bytes.length;second.release.artifact.assets[0].sha256=sha256(bytes);
 second.release.artifactHash=artifactHash(second.release.artifact);second.shellArtifactHash=second.release.artifactHash;second.release.signature=releaseKey.sign(artifactSigningBytes(second.release.artifact));
 const directory=await mkdtemp(join(tmpdir(),'installed-build-'));
 const input={directory,installationId:'fixture',fixed:{candidate:first,releasePublicKey:releaseKey.publicKey},authorization:{async authorize(){},async actionActor(){return 'owner';}}};
 let shell=await openUiShell(input);t.after(async()=>{await shell.close();await rm(directory,{recursive:true,force:true});});
 const bundle=experienceBundle({id:'installed-build'}), state=await shell.service.readUiState(shell.profile);
 const selected=await shell.service.select({identity:{...shell.profile,recoveryEpoch:1,operationId:`1:${randomUUID()}`},expectedSequence:0,candidate:{...first,experience:bundle,experienceHash:bundle.digest}});
 await shell.close();shell=await openUiShell({...input,fixed:{...input.fixed,candidate:second}});
 const current=await shell.service.context(shell.profile);
 assert.equal(current.revision.shellArtifactHash,second.shellArtifactHash);
 assert.equal(current.revision.experienceHash,bundle.digest);
 assert.equal(current.revision.sequence,selected.context.revision.sequence+1);assert.equal(current.revision.recoveryEpoch,state.context.revision.recoveryEpoch);
 await shell.close();shell=await openUiShell({...input,fixed:{...input.fixed,candidate:second}});assert.deepEqual(await shell.service.context(shell.profile),current);
});

for (const kind of ['typed damage', 'message collision', 'syntax failure']) test(`startup content classification: ${kind}`, async t => {
  const { ShellContentDamaged, ShellUnavailable, createShellService } = await import('@openpane/shell-server');
  const f = await serviceFixture(); t.after(() => f.close());
  const bundle = experienceBundle({ id: 'typed-damage' });
  await f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate(bundle) });
  const original = f.options.store;
  const failure = kind === 'typed damage' ? new ShellContentDamaged('Adapter-specific content decoding failure')
    : kind === 'message collision' ? new ShellUnavailable('Stored content bytes: database I/O failed') : new SyntaxError('Adapter infrastructure failed');
  const store = { ...original, transaction: (profile, run) => original.transaction(profile, tx => run({ ...tx,
    content: { ...tx.content, get: hash => hash === bundle.digest ? Promise.reject(failure) : tx.content.get(hash) } })) };
  if (kind === 'typed damage') {
    const server = await createShellService({ ...f.options, store });
    const state = await server.service.readUiState(f.profile);
    assert.equal(state.context.revision.experienceHash, null);
    assert.match(state.fault, /invalid|missing/);
  } else {
    await assert.rejects(createShellService({ ...f.options, store }), error => error === failure);
    assert.equal((await f.service.context(f.profile)).revision.experienceHash, bundle.digest);
  }
});

test('startup fallback compacts the outbox and advances the durable retention floor', async t => {
 const f=await serviceFixture();t.after(()=>f.close());f.options.limits.outbox=1;
 const bundle=experienceBundle({id:'fallback-outbox'});
 await f.service.select({identity:f.identity(),expectedSequence:0,candidate:f.candidate(bundle)});
 const state=f.state.values().next().value;state.content.delete(bundle.digest);
 await f.restart();
 const recovered=f.state.values().next().value;
 assert.equal(recovered.profile.retentionFloor,recovered.profile.context.cursor.position-1);
 assert.ok(recovered.outbox.every(row=>row.position>recovered.profile.retentionFloor));
});
