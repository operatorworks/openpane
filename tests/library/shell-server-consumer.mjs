import { memoryConnection } from './memory-shell-connection.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createShellService, createTransactionStore, decodeUiArgv } from '@openpane/shell-server';
import { createSqliteShellStore } from '@openpane/shell-server/sqlite';
import { runShellServiceConformance, runShellInteractionConformance } from '@openpane/shell-server/conformance';
import { artifactHash, artifactSigningBytes, createTrustedLoader, sha256 } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';

// Copied into the offline installed consumer. Only public archive entries and
// Node builtins are available, including through a real close/reopen boundary.
const directory = await mkdtemp(join(tmpdir(), 'openpane-packed-service-'));
const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return { publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), sign: bytes => sign(null, bytes, pair.privateKey).toString('hex') };
};
const signer = key(), releaseKey = key(), profile = { installationId: 'packed', profileId: 'profile' };
const bytes = new TextEncoder().encode('export default 1;');
const artifact = { version: 1, entry: 'app.js', assets: [{ path: 'app.js', mime: 'text/javascript', bytes: bytes.length, sha256: sha256(bytes) }], bridgeAbi: 1, libraryPinDigest: 'a'.repeat(64) };
const release = { artifact, artifactHash: artifactHash(artifact), signature: releaseKey.sign(artifactSigningBytes(artifact)) };
const builtin = { release, shellArtifactHash: release.artifactHash, resources: [{ path: 'app.js', mime: 'text/javascript', kind: 'file', redirected: false, bytes }], experienceHash: null, experience: null, contents: [] };
const loader = createTrustedLoader({ ...profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: signer.publicKey, parseExperienceBundle });
let pending = true, server, store, kind; const memory = new Map();
const active = new AsyncLocalStorage();
const admission = { async run(_profile, run) { return active.run(true, run); } };
const assertAdmission = () => assert.equal(active.getStore(), true);
async function open() {
  store = kind === 'sqlite' ? createSqliteShellStore(join(directory, 'ui.sqlite'), assertAdmission) : createTransactionStore(memoryConnection(memory), assertAdmission);
  server = await createShellService({ profile, store, signer, releasePublicKey: releaseKey.publicKey, builtin,
    authority: { async observeOwnership() { assertAdmission(); return { recoveryEpoch: 1 }; } }, admission,
    recoveryAdmission: { async pending() { return pending ? { profile } : null; }, async reconcile(_profile, run) {
      const result = await admission.run(profile, () => store.transaction(profile, tx => run({ tx, marker: { profile, phase: 'initializing', targetRecoveryEpoch: 1, restoreId: 'packed-initial', targetSnapshotDigest: 'b'.repeat(64), stagedTargetReference: 'initial' } })));
      pending = false; return result;
    } },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } },
    actionJournal: { async operation() { return null; }, async notAdmitted() { throw new Error('No actions'); }, async claimRetry() { return false; }, async action() { return null; }, async control() { return null; }, async reserve() { throw new Error('No actions in selection conformance'); } },
    build: { async build() { return builtin; } }, source: { async read() { throw new Error('No source'); } }, clock: { now: () => 1000 }, verifyContext: value => loader.context(value),
    limits: { operations: 256, metadataBytes: 1048576, historyBytes: 1048576, contentBytes: 1048576, contents: 64, cohort: 32, outbox: 64, presence: 64, pins: 256 } });
  return server.service;
}
try {
  assert.equal(typeof decodeUiArgv, 'function');
  for (kind of ['sqlite', 'async']) {
    pending = true;
    const harness = { profile, service: await open(), candidate: builtin,
      identity: () => ({ ...profile, recoveryEpoch: 1, operationId: `1:${randomUUID()}` }),
      presence: (name, visible, presenceSequence) => ({ profile, recoveryEpoch: 1, documentId: name, incarnation: name, presenceSequence, visible, nativePlacement: false, placement: null, display: null,
        context: { hostId: profile.installationId, profileId: profile.profileId, brokerInstance: 'packed', role: 'main', label: name, documentIncarnation: name, viewId: name } }),
      async reopen() { await server.close(); return open(); } };
    await runShellServiceConformance(harness);
    await runShellInteractionConformance({ ...harness, service: server.service });
    await server.close(); server = undefined;
  }
  console.log('PASS: offline four-archive Node service, SQLite and independent async adapter, public conformance and durable restart.');
} finally { await server?.close(); await rm(directory, { recursive: true, force: true }); }
