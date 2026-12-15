import { AsyncLocalStorage } from 'node:async_hooks';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { canonicalJson } from '@openpane/core';
import { artifactHash, artifactSigningBytes, createTrustedLoader, sha256 } from '@openpane/shell';
import { parseExperienceBundle } from '@openpane/shell/experience';
import { createTransactionStore } from '../../packages/shell-server/dist/transaction.js';
import { createShellService } from '../../packages/shell-server/dist/service.js';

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
const scopeKey = scope => canonicalJson(scope);
const actionKey = (scope, id) => canonicalJson([scope, id]);
export function memoryConnection(state, { fault = () => {}, dropOutbox = false } = {}) {
  let working, current;
  const connection = {
    async begin(profile) {
      working = structuredClone(state);
      const key = scopeKey(profile);
      current = working.get(key) ?? { profile: null, content: new Map(), operations: new Map(), deliveries: new Map(), presence: new Map(), highest: new Map(), pins: new Map(), outbox: [], publications: [], leases: new Map(), actions: new Map() };
      working.set(key, current);
      const clone = async value => structuredClone(value), write = async (name, run) => { fault(name); return run(); };
      const head = () => current.publications.at(-1)?.publication.sequence ?? 0;
      const all = scope => current.publications.filter(row => scopeKey(row.publication.scope) === scopeKey(scope));
      const latest = (scope, surface) => all(scope).findLast(row => row.publication.surfaceId === surface) ?? null;
      const live = scope => [...new Set(all(scope).map(row => row.publication.surfaceId))].map(id => latest(scope, id));
      return {
        profile: { get: () => clone(current.profile), compareAndSet: (expected, row) => write('profile', () => {
          const previous = current.profile;
          if (expected === null ? previous !== null : previous === null || expected.recoveryEpoch !== previous.context.revision.recoveryEpoch || expected.sequence !== previous.context.revision.sequence || expected.deliveryGeneration !== previous.context.cursor.deliveryGeneration) return false;
          current.profile = structuredClone(row); return true;
        }) },
        content: { get: hash => clone(current.content.get(hash) ?? null), usage: () => clone({ entries: current.content.size, bytes: [...current.content.values()].reduce((sum, row) => sum + row.bytes.length, 0) }),
          listUnreferenced: (protectedHashes, limit) => clone([...current.content.values()].filter(row => !protectedHashes.includes(row.hash)).sort((a, b) => b.createdAt - a.createdAt || a.hash.localeCompare(b.hash)).slice(0, limit)),
          putVerified: row => write('content', () => current.content.set(row.hash, structuredClone(row))), remove: hash => write('remove', () => current.content.delete(hash)) },
        operations: { get: (epoch, id) => clone(current.operations.get(`${epoch}:${id}`) ?? null), list: (epoch, limit) => clone([...current.operations.values()].filter(row => row.identity.recoveryEpoch === epoch).slice(0, limit)),
          usage: () => clone({ entries: [...current.operations.values()].filter(row => !['reset', 'restoreBuiltin'].includes(row.kind)).length, bytes: [...current.operations.values()].reduce((sum, row) => sum + row.reservedBytes, 0) }),
          insert: row => write('operation', () => { const id = `${row.identity.recoveryEpoch}:${row.identity.operationId}`; if (current.operations.has(id)) throw new Error('Duplicate operation'); current.operations.set(id, structuredClone(row)); }),
          updateDelivery: (epoch, id, result) => write('result', () => { const row = current.operations.get(`${epoch}:${id}`); if (!row) throw new Error('Operation missing'); current.operations.set(`${epoch}:${id}`, { ...row, result: structuredClone(result) }); }),
          retireOrdinary: epoch => write('retire', () => { for (const [id, row] of current.operations) if (row.requestEpoch <= epoch && !['restoreBuiltin', 'reset'].includes(row.kind)) current.operations.delete(id); }) },
        deliveries: { list: (epoch, generation) => clone([...current.deliveries.values()].filter(row => row.recoveryEpoch === epoch && row.generation === generation).sort((a, b) => Number(a.slotId) - Number(b.slotId))),
          put: row => write('delivery', () => current.deliveries.set(`${row.recoveryEpoch}:${row.generation}:${row.slotId}`, structuredClone(row))),
          supersede: (epoch, generation) => write('supersede', () => {
            for (const [id, row] of current.deliveries) if (row.recoveryEpoch === epoch && row.generation === generation) {
              const participant = { ...row.participant, visual: row.participant.visual.kind === 'pending' ? { kind: 'superseded' } : row.participant.visual,
                placement: row.participant.placement.kind === 'pending' ? { kind: 'failed', transitionId: row.participant.placement.transitionId, reason: 'Superseded' } : row.participant.placement };
              current.deliveries.set(id, { ...row, participant });
              const operation = current.operations.get(`${epoch}:${row.operationId}`);
              if (operation?.result.delivery) { const participants = operation.result.delivery.participants.map((prior, index) => String(index) === row.slotId ? participant : prior); operation.result = { ...operation.result, delivery: { ...operation.result.delivery, participants } }; }
            }
          }),
          retire: epoch => write('retireDeliveries', () => { for (const [id, row] of current.deliveries) if (row.recoveryEpoch === epoch) current.deliveries.delete(id); }) },
        presence: { get: id => clone(current.presence.get(id) ?? null), highest: (broker, label) => clone(current.highest.get(`${broker}:${label}`) ?? null), list: limit => clone([...current.presence.values()].slice(0, limit)),
          recordHighest: (broker, label, sequence) => write('highest', () => current.highest.set(`${broker}:${label}`, sequence)),
          put: row => write('presence', () => current.presence.set(row.documentId, structuredClone(row))), depart: (id, incarnation) => write('depart', () => { if (current.presence.get(id)?.incarnation === incarnation) current.presence.delete(id); }) },
        pins: { list: limit => clone([...current.pins.values()].slice(0, limit)), put: row => write('pin', () => current.pins.set(`${row.owner}:${row.hash}`, structuredClone(row))), release: (owner, hash) => write('release', () => current.pins.delete(`${owner}:${hash}`)) },
        outbox: { readAfter: (epoch, position, limit) => clone(current.outbox.filter(row => row.recoveryEpoch === epoch && row.position > position).slice(0, limit)),
          append: row => write('outbox', () => { if (!dropOutbox) current.outbox.push(structuredClone(row)); }), compact: (epoch, floor) => write('compact', () => { current.outbox = current.outbox.filter(row => row.recoveryEpoch !== epoch || row.position > floor); }) },
        display: { head: () => clone(head()), usage: scope => clone({ total: live(scope).length, live: live(scope).filter(row => row.live).length }),
          metadataUsage: () => clone({ entries: current.publications.length + current.actions.size, bytes: current.publications.reduce((sum, row) => sum + row.bytes, 0), historyBytes: current.publications.reduce((sum, row) => sum + row.bytes, 0), tombstoneBytes: 0 }),
          receipt: (scope, id) => clone(all(scope).find(row => row.publication.publicationId === id) ? (() => { const row = all(scope).find(row => row.publication.publicationId === id); const { event: _event, ...receipt } = row.publication; return { receipt, inputDigest: row.inputDigest }; })() : null),
          latest: (scope, surface) => clone(latest(scope, surface)), publication: (scope, sequence) => clone(all(scope).find(row => row.publication.sequence === sequence) ?? null),
          after: (scope, sequence, limit) => clone(all(scope).filter(row => row.publication.sequence > sequence).slice(0, limit)),
          snapshot: (scope, highWater, after, limit) => clone(all(scope).filter(row => row.publication.sequence <= highWater && !all(scope).some(next => next.publication.surfaceId === row.publication.surfaceId && next.publication.sequence > row.publication.sequence && next.publication.sequence <= highWater)).filter(row => row.publication.sequence > after).slice(0, limit)),
          insertPublication: (row, revision) => write('publication', () => { if ((latest(row.publication.scope, row.publication.surfaceId)?.publication.revision ?? 0) !== revision) return false; current.publications.push(structuredClone(row)); return true; }),
          lease: id => clone(current.leases.get(id) ?? null), leases: (scope, subscription, limit) => clone([...current.leases.values()].filter(row => scopeKey(row.scope) === scopeKey(scope) && row.subscriptionId === subscription).slice(0, limit)),
          putLease: row => write('lease', () => current.leases.set(row.id, structuredClone(row))), removeExpiredLeases: now => write('expireLease', () => { for (const [id, row] of current.leases) if (row.expiresAt < now) current.leases.delete(id); }), retireLeases: () => write('retireLeases', () => current.leases.clear()),
          action: (scope, id) => clone(current.actions.get(actionKey(scope, id)) ?? null), controlAction: (scope, surfaceId, componentId, revision) => clone([...current.actions.values()].find(row => scopeKey(row.scope) === scopeKey(scope) && row.surfaceId === surfaceId && row.componentId === componentId && row.revision === revision) ?? null),
          actionCount: (scope, after) => clone([...current.actions.values()].filter(row => scopeKey(row.scope) === scopeKey(scope) && row.createdAt > after).length),
          insertAction: row => write('action', () => { const id = actionKey(row.scope, row.actionId); if (current.actions.has(id)) throw new Error('Duplicate action'); current.actions.set(id, structuredClone(row)); }),
          bindAction: (scope, id, result) => write('bind', () => { const row = current.actions.get(actionKey(scope, id)); if (!row) throw new Error('Action missing'); row.result = structuredClone(result); }),
          compact: () => write('compactDisplay', () => { current.publications = current.publications.filter(row => latest(row.publication.scope, row.publication.surfaceId) === row); }) },
      };
    },
    async commit() { fault('commit'); state.clear(); for (const [key, value] of working) state.set(key, value); },
    async rollback() { working = undefined; current = undefined; }, async close() {},
  };
  return connection;
}
export async function serviceFixture(overrides = {}, connectionOptions = {}) {
  const profile = { installationId: 'fixture', profileId: 'profile' }, signingKey = key(), releaseKey = key(), state = new Map();
  const active = new AsyncLocalStorage(); let tail = Promise.resolve(), epoch = 1, pending = true, fail = null;
  const admission = { async run(_profile, run) { if (active.getStore()) throw new Error('Nested admission'); const prior = tail; let release; tail = new Promise(resolve => { release = resolve; }); await prior; try { return await active.run(true, run); } finally { release(); } } };
  const store = createTransactionStore(memoryConnection(state, { fault: point => { if (point === fail) throw new Error(`Injected ${point}`); }, ...connectionOptions }), () => { if (!active.getStore()) throw new Error('Admission missing'); });
  const authority = { async observeOwnership() { if (pending) throw new Error('Inactive authority'); return { recoveryEpoch: epoch }; } };
  const recoveryAdmission = { async pending() { return pending ? { profile } : null; }, async reconcile(_profile, run) { const result = await admission.run(profile, () => store.transaction(profile, tx => run({ tx, marker: { profile, targetRecoveryEpoch: epoch, restoreId: 'reset-fixture', targetSnapshotDigest: 'a'.repeat(64), stagedTargetReference: 'fixture', phase: 'initializing' } }))); pending = false; return result; } };
  const loader = createTrustedLoader({ ...profile, releasePublicKey: releaseKey.publicKey, selectionPublicKey: signingKey.publicKey, parseExperienceBundle });
  const admissions = [];
  const actionJournal = {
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
    async restart() { await server.close(); options.store = createTransactionStore(memoryConnection(state, { ...connectionOptions, fault: point => { if (point === fail) throw new Error(`Injected ${point}`); } }), () => { if (!active.getStore()) throw new Error('Admission missing'); }); server = await createShellService(options); },
    options, state, loader, profile, candidate: experience => candidate(releaseKey, experience),
    fail(point) { fail = point; }, identity: () => ({ ...profile, recoveryEpoch: epoch, operationId: `1:${randomUUID()}` }),
    presence: (name = 'main', visible = true, sequence = 1) => ({ profile, recoveryEpoch: epoch, documentId: name, incarnation: name, presenceSequence: sequence, visible, nativePlacement: false, placement: null, display: null,
      context: { hostId: profile.installationId, profileId: profile.profileId, brokerInstance: 'fixture', role: 'main', label: name, documentIncarnation: name, viewId: name } }) };
}
