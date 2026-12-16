import { listPins, deliveryPinReserve } from './retention.js';
import { deliveryIdentity } from '@openpane/shell';
import { receiptCohortLimit } from '@openpane/core';
import type { ApplyReceipt, UiOperationIdentity } from '@openpane/core';
import { revisionSigningBytes, verifyUiRevision } from '@openpane/shell';
import type { ShellContext } from '@openpane/shell';
import type { ShellOperationResult, ShellServerOptions } from './contracts.js';
import type { ShellProfileRow, ShellSnapshot, ShellTransaction, ShellVerifiedCandidate } from './storage.js';
import { ShellRefusal, ShellSelectionConflict } from './errors.js';
import { bytes, digest, next, requestFence } from './requests.js';
import { fence, livePresence, receiptStatus, updateDelivery } from './delivery.js';
import { randomUUID } from 'node:crypto';

export async function replay(options: ShellServerOptions, snapshot: ShellSnapshot, row: ShellProfileRow, identity: UiOperationIdentity, requestDigest?: string): Promise<ShellOperationResult | null> {
  const retained = await options.actionJournal.operation(options.profile, identity.recoveryEpoch, identity.operationId);
  if (retained && (requestDigest !== retained.action.digest)) throw new ShellRefusal('conflict', 'Operation identity belongs to a retained action');
  const reserved = /^recovery:/i.test(identity.operationId);
  requestFence(row, identity, reserved);
  const prior = await snapshot.operations.get(identity.recoveryEpoch, identity.operationId);
  if (prior) {
    if (reserved && Number(identity.operationId.split(':')[1]) + 1 !== row.builtinRecoveryGeneration) throw new ShellRefusal('stale', 'Reserved recovery record expired (retired generation)');
    if (requestDigest !== undefined && prior.requestDigest !== requestDigest) throw new ShellRefusal('conflict', 'Operation identity has different input');
    return prior.result;
  }
  if (reserved && identity.operationId.split(':')[1] !== String(row.builtinRecoveryGeneration)) throw new ShellRefusal('stale', 'Builtin recovery generation expired; inspect ui context');
  return null;
}
export async function capacity(snapshot: ShellSnapshot, options: ShellServerOptions, additionalBytes: number, additionalEntries = 1): Promise<void> {
  const operations = await snapshot.operations.usage(), display = await snapshot.display.metadataUsage();
  if (operations.entries + display.entries + additionalEntries > options.limits.operations || operations.bytes + display.bytes + additionalBytes > options.limits.metadataBytes) throw new ShellRefusal('limit', 'Operation capacity reached; compact explicitly');
}
export function signedContext(options: ShellServerOptions, epoch: number, sequence: number, generation: number, position: number,
  shellArtifactHash: string, experienceHash: string | null): ShellContext {
  const unsigned = { version: 1 as const, ...options.profile, recoveryEpoch: epoch, sequence, shellArtifactHash, experienceHash,
    contractVersions: { core: 1, shell: 1, bridge: 1 }, signature: '0'.repeat(128) };
  const revision = verifyUiRevision({ ...unsigned, signature: options.signer.sign(revisionSigningBytes(unsigned)) }, options.signer.publicKey);
  return { revision, cursor: { position, deliveryGeneration: generation } };
}
export async function saveContent(tx: ShellTransaction, candidate: ShellVerifiedCandidate, options: ShellServerOptions, reserved: boolean): Promise<void> {
  for (const content of candidate.contents) {
    // Verified keyed replacement also repairs damaged bytes/metadata. Quotas
    // observe the replacement within this transaction; a refusal rolls it back.
    await tx.content.putVerified(content);
    const usage = await tx.content.usage();
    if (!reserved && (usage.entries > options.limits.contents || usage.bytes > options.limits.contentBytes || usage.experiences > 16)) throw new ShellRefusal('limit', 'Content capacity reached; prune unreferenced experiences');
  }
}
export async function select(tx: ShellTransaction, row: ShellProfileRow, options: ShellServerOptions, kind: 'select' | 'refresh' | 'restoreBuiltin',
  identity: UiOperationIdentity, expectedSequence: number, candidate: ShellVerifiedCandidate | null, expectedRecoveryGeneration?: number, intentDigest?: string): Promise<ShellOperationResult> {
  const requestDigest = intentDigest ?? digest({ kind, identity, expectedSequence, shellArtifactHash: candidate?.shellArtifactHash ?? null,
    experienceHash: candidate?.experienceHash ?? null, expectedRecoveryGeneration: expectedRecoveryGeneration ?? null });
  const prior = await replay(options, tx, row, identity, requestDigest);
  if (prior) return prior;
  const reserved = kind === 'restoreBuiltin';
  if (reserved !== /^recovery:/i.test(identity.operationId)) throw new TypeError('Incorrect operation namespace');
  if (reserved && expectedRecoveryGeneration !== row.builtinRecoveryGeneration) throw new ShellRefusal('stale', 'Builtin recovery generation expired; inspect ui context');
  if (expectedSequence !== row.context.revision.sequence) throw new ShellSelectionConflict(row.context.revision.sequence);
  if (candidate) await saveContent(tx, candidate, options, reserved);
  if (reserved) for (const prior of await tx.operations.list(row.context.revision.recoveryEpoch, options.limits.operations + 2)) if (prior.kind === 'restoreBuiltin') {
    if (prior.result.delivery) for (const delivery of await tx.deliveries.list(prior.identity.recoveryEpoch, prior.result.context.cursor.deliveryGeneration)) if (delivery.operationId === prior.identity.operationId) await tx.deliveries.remove(delivery.recoveryEpoch, delivery.generation, delivery.slotId);
    await tx.operations.remove(prior.identity.recoveryEpoch, prior.identity.operationId);
  }
  const previous = row.context, revision = previous.revision;
  const shellArtifactHash = candidate?.shellArtifactHash ?? revision.shellArtifactHash;
  const experienceHash = reserved ? null : candidate ? candidate.experienceHash : revision.experienceHash;
  const context = kind === 'refresh' ? { revision, cursor: { position: next(previous.cursor.position), deliveryGeneration: next(previous.cursor.deliveryGeneration) } }
    : signedContext(options, revision.recoveryEpoch, next(revision.sequence), next(previous.cursor.deliveryGeneration), next(previous.cursor.position), shellArtifactHash, experienceHash);
  const sessions = (await tx.presence.list(options.limits.presence + 1)).filter(session => livePresence(session, options.clock.now()) && session.recoveryEpoch === revision.recoveryEpoch);
  if (sessions.length > options.limits.presence) throw new ShellRefusal('limit', 'Presence capacity exceeded');
  let selectedManifest = candidate?.experience?.manifest ?? null;
  if (!candidate && experienceHash) {
    const stored = await tx.content.get(experienceHash);
    if (!stored || stored.kind !== 'experience') throw new ShellRefusal('not_found', 'Selected experience missing');
    selectedManifest = JSON.parse(new TextDecoder().decode(stored.bytes)).manifest;
  }
  const participants: ApplyReceipt['participants'][number][] = sessions.map(session => ({ slot: { kind: 'document', context: session.context },
    visual: { kind: 'pending', reason: session.visible ? 'Awaiting a painted frame' : 'Window is hidden' }, placement: { kind: 'unchanged' } }));
  if (selectedManifest?.presentation.chats === 'separate') for (const session of sessions) {
    if (session.context.role !== 'main' || !session.nativePlacement) continue;
    const transitionId = randomUUID();
    participants.push({ slot: { kind: 'transition', source: session.context, transitionId, target: null, resolved: null },
      visual: { kind: 'pending', reason: 'Waiting for placement target paint' }, placement: { kind: 'pending', transitionId, reason: 'Awaiting native placement' } });
  }
  if (participants.length > Math.min(receiptCohortLimit(identity.operationId), reserved ? 64 : options.limits.cohort)) throw new ShellRefusal('limit', `${participants.length} compatible windows exceed the delivery cohort capacity`);
  const delivery: ApplyReceipt = { identity: deliveryIdentity(context), requestId: identity.operationId, requestDigest, deliveryGeneration: context.cursor.deliveryGeneration,
    selectionRevision: context.revision.sequence, digest: context.revision.experienceHash, participants };
  const result: ShellOperationResult = { receipt: { identity, sequence: context.revision.sequence, outcome: { kind: receiptStatus(delivery) === 'pending' ? 'pending' : 'committed' } }, requestDigest, context, delivery, action: null, removed: [] };
  const reservedBytes = bytes(result) + participants.reduce((total, participant) => total + (participant.slot.kind === 'transition' ? 16384 : 4096), 0);
  if (!reserved) await capacity(tx, options, reservedBytes);
  const updated = { ...row, fault: kind === 'refresh' ? row.fault ?? null : null, context, previousHealthy: row.healthy, builtinRecoveryGeneration: reserved ? next(row.builtinRecoveryGeneration) : row.builtinRecoveryGeneration };
  if (!await tx.profile.compareAndSet(fence(row), updated)) throw new ShellRefusal('conflict', 'Selection changed');
  const older = await tx.deliveries.list(revision.recoveryEpoch, previous.cursor.deliveryGeneration);
  if (older.length) await updateDelivery(tx, updated, older.map(item => ({ ...item, participant: { ...item.participant,
    visual: item.participant.visual.kind === 'pending' ? { kind: 'superseded' as const } : item.participant.visual,
    placement: item.participant.placement.kind === 'pending' ? { kind: 'failed' as const, transitionId: item.participant.placement.transitionId, reason: 'Newer delivery superseded placement' } : item.participant.placement } })));
  // Builtin has an unconditional retention root. Superseded reserved
  // delivery pins carry no additional protection and must not accumulate.
  if (reserved) for (const pin of await listPins(tx, options)) {
    if (pin.kind === 'pending' && pin.owner.endsWith(':builtin')) await tx.pins.release(pin.owner, pin.hash);
  }
  const pins = await listPins(tx, options);
  const owner = (documentId: string) => digest([documentId]) + ':' + (context.revision.experienceHash ?? 'builtin');
  const additionalPins = sessions.filter(session => !pins.some(pin => pin.owner === owner(session.documentId) && pin.hash === context.revision.shellArtifactHash)).length;
  if (pins.length + additionalPins > options.limits.pins + (reserved ? deliveryPinReserve : 0)) throw new ShellRefusal('limit', 'Delivery pin capacity reached');
  for (const session of sessions) await tx.pins.put({ owner: owner(session.documentId), hash: context.revision.shellArtifactHash,
    kind: 'pending', recoveryEpoch: revision.recoveryEpoch, generation: context.cursor.deliveryGeneration,
    dependencies: [context.revision.shellArtifactHash, ...(context.revision.experienceHash ? [context.revision.experienceHash] : [])], seenAt: options.clock.now() });
  for (const [index, participant] of participants.entries()) await tx.deliveries.put({ recoveryEpoch: revision.recoveryEpoch, generation: context.cursor.deliveryGeneration,
    operationId: identity.operationId, slotId: String(index), participant, paint: null });
  await tx.operations.insert({ identity, kind, requestEpoch: row.requestEpoch, requestDigest, result, reservedBytes });
  await tx.outbox.append({ recoveryEpoch: revision.recoveryEpoch, position: context.cursor.position, kind: 'change', context });
  const floor = Math.max(row.retentionFloor, context.cursor.position - options.limits.outbox);
  if (floor > row.retentionFloor) {
    await tx.outbox.compact(revision.recoveryEpoch, floor);
    if (!await tx.profile.compareAndSet(fence(updated), { ...updated, retentionFloor: floor })) throw new ShellRefusal('conflict', 'Outbox changed');
  }
  return result;
}
