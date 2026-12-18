import { AsyncLocalStorage } from 'node:async_hooks';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { canonicalJson } from '@openpane/core';
import { artifactHash, artifactSigningBytes, createTrustedLoader, sha256 } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { createTransactionStore, createShellService } from '@openpane/shell-server';

const key = () => {
  const pair = generateKeyPairSync('ed25519');
  return { publicKey: pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), sign: bytes => sign(null, bytes, pair.privateKey).toString('hex') };
};
export function candidate(releaseKey, experience = null) {
  const bytes = new TextEncoder().encode('export default 42;');
  const artifact = { version: 1, entry: 'app.js', assets: [{ path: 'app.js', mime: 'text/javascript', bytes: bytes.length, sha256: sha256(bytes) }], bridgeAbi: 1, libraryPinDigest: 'a'.repeat(64) };
  const release = { artifact, artifactHash: artifactHash(artifact), signature: releaseKey.sign(artifactSigningBytes(artifact)) };
  return { release, resources: [{ path: 'app.js', mime: 'text/javascript', kind: 'file', redirected: false, bytes }], shellArtifactHash: release.artifactHash, experienceHash: experience?.digest ?? null, experience, contents: [] };
}
export { memoryConnection } from '../library/memory-shell-connection.mjs';
import { memoryConnection } from '../library/memory-shell-connection.mjs';
export async function serviceFixture(overrides = {}, connectionOptions = {}) {
  const profile = { installationId: 'fixture', profileId: 'profile' }, signingKey = key(), releaseKey = key(), state = new Map();
  const active = new AsyncLocalStorage(); let tail = Promise.resolve(), epoch = 1, pending = true, fail = null;
  const admission = { async run(_profile, run) { if (active.getStore()) throw new Error('Nested admission'); const prior = tail; let release; tail = new Promise(resolve => { release = resolve; }); await prior; try { return await active.run(true, run); } finally { release(); } } };
  const assertAdmission = () => { if (!active.getStore()) throw new Error('Admission missing'); };
  const openStore = () => connectionOptions.storeFactory ? connectionOptions.storeFactory(assertAdmission) : createTransactionStore(memoryConnection(state, { fault: point => { if (point === fail) throw new Error(`Injected ${point}`); }, ...connectionOptions }), assertAdmission);
  let store = openStore();
  const authority = { async observeOwnership() { if (pending) throw new Error('Inactive authority'); return { recoveryEpoch: epoch }; } };
  const recoveryAdmission = { async pending() { return pending ? { profile } : null; }, async reconcile(_profile, run) { const result = await admission.run(profile, () => store.transaction(profile, tx => run({ tx, marker: { profile, targetRecoveryEpoch: epoch, restoreId: 'reset-fixture', targetSnapshotDigest: 'a'.repeat(64), stagedTargetReference: 'fixture', phase: 'initializing' } }))); pending = false; return result; } };
  const loader = createTrustedLoader({ ...profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: signingKey.publicKey, parseExperienceBundle });
  const admissions = [];
  const actionJournal = {
    async operation(_profile, epoch, id) { return structuredClone(admissions.find(row => row.action.recoveryEpoch === epoch && row.action.operationIdentity.operationId === id) ?? null); },
    async notAdmitted(_profile, id) { admissions.find(row => row.action.actionId === id).admission = 'not-admitted'; },
    async claimRetry(_profile, id) { const row = admissions.find(row => row.action.actionId === id); if (row?.admission !== 'not-admitted') return false; row.admission = 'uncertain'; return true; },
    async action(_profile, id) { return structuredClone(admissions.find(row => row.action.actionId === id) ?? null); },
    async control(_profile, control) { return structuredClone(admissions.find(row => canonicalJson(row.control) === canonicalJson(control)) ?? null); },
    async reserve(_profile, row) {
      const prior = admissions.find(item => item.action.actionId === row.action.actionId || canonicalJson(item.control) === canonicalJson(row.control));
      if (prior) return { row: structuredClone(prior), inserted: false };
      admissions.push(structuredClone(row)); return { row: structuredClone(row), inserted: true };
    },
  };
  const options = { profile, store, authority, admission, recoveryAdmission, actionJournal, signer: signingKey, releasePublicKey: releaseKey.publicKey,
    build: { async build() { return candidate(releaseKey); } }, source: { async read() { throw new Error('No source'); } }, authorization: { async authorize() {}, async actionActor() { return 'fixture-actor'; } }, clock: { now: () => 1000 },
    limits: { operations: 4096, metadataBytes: 32 * 1024 * 1024, historyBytes: 32 * 1024 * 1024, contentBytes: 32 * 1024 * 1024, contents: 256, cohort: 32, outbox: 64, presence: 64, pins: 1024 }, builtin: candidate(releaseKey), verifyContext: value => loader.context(value), ...overrides };
  let server = await createShellService(options);
  return { get service() { return server.service; }, get recovery() { return server.recovery; }, close: () => server.close(),
    async restart() { await server.close(); store = openStore(); options.store = store; server = await createShellService(options); },
    options, state, loader, profile, candidate: experience => candidate(releaseKey, experience),
    fail(point) { fail = point; }, identity: () => ({ ...profile, recoveryEpoch: epoch, operationId: `1:${randomUUID()}` }),
    presence: (name = 'main', visible = true, sequence = 1) => ({ profile, recoveryEpoch: epoch, documentId: name, incarnation: name, presenceSequence: sequence, visible, nativePlacement: false, placement: null, display: null,
      context: { hostId: profile.installationId, profileId: profile.profileId, brokerInstance: 'fixture', role: 'main', label: name, documentIncarnation: name, viewId: name } }) };
}
