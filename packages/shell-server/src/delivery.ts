import { canonicalJson, sameScope } from '@openpane/core';
import type { ApplyReceipt, NativePlacementTarget, UiAcknowledgement } from '@openpane/core';
import type { ShellContext } from '@openpane/shell';
import type { ShellOperationResult, ShellPlacementRequest, ShellServerOptions } from './contracts.js';
import type { ShellDeliveryRow, ShellPresenceRow, ShellProfileRow, ShellTransaction } from './storage.js';
import { ShellRefusal } from './errors.js';

/** Settle only pending outcomes, preserving every terminal outcome. */
export function settlePending(item: ShellDeliveryRow, visual: 'superseded' | 'departed', reason: string): ShellDeliveryRow {
  return { ...item, participant: { ...item.participant,
    visual: item.participant.visual.kind === 'pending' ? { kind: visual } : item.participant.visual,
    placement: item.participant.placement.kind === 'pending' ? { kind: 'failed', transitionId: item.participant.placement.transitionId, reason } : item.participant.placement } };
}

/** Publish and bound a selection change in the same transaction as its row. */
export async function publishSelectionChange(tx: ShellTransaction, previous: ShellProfileRow, updated: ShellProfileRow, options: ShellServerOptions, reason: string): Promise<ShellProfileRow> {
  const context = updated.context;
  const older = await tx.deliveries.list(previous.context.revision.recoveryEpoch, previous.context.cursor.deliveryGeneration);
  if (older.length) await updateDelivery(tx, updated, older.map(item => settlePending(item, 'superseded', reason)));
  await tx.outbox.append({ recoveryEpoch: context.revision.recoveryEpoch, position: context.cursor.position, kind: 'change', context });
  const floor = Math.max(updated.retentionFloor, context.cursor.position - options.limits.outbox);
  if (floor <= updated.retentionFloor) return updated;
  await tx.outbox.compact(context.revision.recoveryEpoch, floor);
  const compacted = { ...updated, retentionFloor: floor };
  if (!await tx.profile.compareAndSet(fence(updated), compacted)) throw new ShellRefusal('conflict', 'Outbox changed');
  return compacted;
}

export const presenceLifetime = 15_000;
export const participantDocument = (participant: ApplyReceipt['participants'][number]): string | null => participant.slot.kind === 'document'
  ? participant.slot.context.documentIncarnation : participant.slot.resolved?.documentIncarnation ?? null;
export function receiptStatus(receipt: ApplyReceipt): 'selected-with-no-clients' | 'superseded' | 'pending' | 'all-rendered' | 'failed' | 'partial' {
  if (!receipt.participants.length) return 'selected-with-no-clients';
  const outcomes = receipt.participants.map(participant => participant.visual.kind);
  if (outcomes.includes('superseded')) return 'superseded';
  if (outcomes.includes('pending') || receipt.participants.some(participant => participant.placement.kind === 'pending')) return 'pending';
  if (outcomes.every(kind => kind === 'rendered') && receipt.participants.every(participant => participant.placement.kind !== 'failed')) return 'all-rendered';
  return outcomes.every(kind => kind === 'failed') ? 'failed' : 'partial';
}
export const fence = (row: ShellProfileRow) => ({ recoveryEpoch: row.context.revision.recoveryEpoch, sequence: row.context.revision.sequence, deliveryGeneration: row.context.cursor.deliveryGeneration });
export function matchingContext(a: ShellContext, b: ShellContext): boolean { return canonicalJson(a) === canonicalJson(b); }
export function livePresence(row: ShellPresenceRow | null, now: number): row is ShellPresenceRow { return row !== null && now - row.seenAt <= presenceLifetime; }
export async function updateDelivery(tx: ShellTransaction, profile: ShellProfileRow, rows: readonly ShellDeliveryRow[]): Promise<ShellOperationResult> {
  const first = rows[0];
  if (!first) throw new ShellRefusal('not_found', 'Delivery cohort missing');
  const operation = await tx.operations.get(first.recoveryEpoch, first.operationId);
  if (!operation?.result.delivery) throw new ShellRefusal('not_found', 'Delivery operation missing');
  const delivery = { ...operation.result.delivery, participants: rows.map(row => row.participant) };
  const status = receiptStatus(delivery);
  const result: ShellOperationResult = { ...operation.result, delivery, receipt: { ...operation.result.receipt,
    outcome: { kind: status === 'pending' ? 'pending' : 'committed' } } };
  for (const row of rows) await tx.deliveries.put(row);
  await tx.operations.updateDelivery(first.recoveryEpoch, first.operationId, result);
  if (status === 'all-rendered' && first.generation === profile.context.cursor.deliveryGeneration) {
    if (!await tx.profile.compareAndSet(fence(profile), { ...profile, healthy: {
      shellArtifactHash: profile.context.revision.shellArtifactHash, experienceHash: profile.context.revision.experienceHash } })) throw new ShellRefusal('conflict', 'Profile changed');
  }
  return result;
}
export async function acknowledge(tx: ShellTransaction, profile: ShellProfileRow, ack: UiAcknowledgement, now: number): Promise<ShellOperationResult> {
  const context = profile.context, rev = context.revision;
  if (ack.recoveryEpoch !== rev.recoveryEpoch || ack.sequence !== rev.sequence || ack.deliveryGeneration !== context.cursor.deliveryGeneration ||
    ack.shellArtifactHash !== rev.shellArtifactHash || ack.experienceHash !== rev.experienceHash) throw new ShellRefusal('stale', 'Acknowledgement delivery changed');
  const presence = await tx.presence.get(ack.documentId);
  if (!livePresence(presence, now) || presence.incarnation !== ack.incarnation) throw new ShellRefusal('conflict', 'Document incarnation changed');
  const rows = await tx.deliveries.list(rev.recoveryEpoch, context.cursor.deliveryGeneration);
  if (!rows.some(row => participantDocument(row.participant) === ack.incarnation || ack.visual === 'failed' && row.participant.slot.kind === 'transition' && row.participant.slot.source.documentIncarnation === ack.incarnation && !row.participant.slot.target)) throw new ShellRefusal('conflict', 'Window is not a visible participant in the frozen cohort');
  if (!presence.visible && ack.visual === 'failed') throw new ShellRefusal('conflict', 'Window is not a visible participant in the frozen cohort');
  if (ack.visual === 'painted' && (!presence.visible || !presence.painted || !matchingContext(presence.painted, context))) throw new ShellRefusal('conflict', 'Matching visible paint required');
  let found = false;
  const updated = rows.map(row => {
    if (ack.visual === 'failed' && row.participant.slot.kind === 'transition' && row.participant.slot.source.documentIncarnation === ack.incarnation && !row.participant.slot.target && !row.participant.slot.resolved && row.participant.placement.kind === 'pending') { found = true; return { ...row, participant: { ...row.participant, visual: { kind: 'failed' as const, reason: 'Rendering failed' }, placement: { kind: 'failed' as const, transitionId: row.participant.slot.transitionId, reason: 'Rendering failed' } } }; }
    if (participantDocument(row.participant) !== ack.incarnation) return row;
    const slot = row.participant.slot, context = slot.kind === 'document' ? slot.context : slot.resolved;
    if (canonicalJson(context) !== canonicalJson(presence.context)) throw new ShellRefusal('conflict', 'Frozen window context changed');
    found = true;
    const visual: ApplyReceipt['participants'][number]['visual'] = ack.visual === 'painted' ? { kind: 'rendered' } : ack.visual === 'hidden' || ack.visual === 'pending'
      ? { kind: 'pending', reason: ack.visual === 'hidden' ? 'Window is hidden' : 'Awaiting paint' } : ack.visual === 'failed' ? { kind: 'failed', reason: 'Rendering failed' } : { kind: ack.visual };
    const prior = row.participant.visual;
    if (prior.kind !== 'pending' && canonicalJson(prior) !== canonicalJson(visual)) throw new ShellRefusal('conflict', 'Rendering outcome already terminal');
    // Placement can only be resolved by its reserved native binding, never an ACK claim.
    if (ack.placement === 'placed' && row.participant.placement.kind !== 'ready') throw new ShellRefusal('conflict', 'Placement binding not resolved');
    return { ...row, participant: { ...row.participant, visual } };
  });
  if (!found) throw new ShellRefusal('conflict', 'Document is outside the frozen cohort');
  return updateDelivery(tx, profile, updated);
}
export async function placement(tx: ShellTransaction, profile: ShellProfileRow, request: ShellPlacementRequest, now: number,
  change: { readonly kind: 'reserve'; readonly target: NativePlacementTarget } | { readonly kind: 'idle' } | { readonly kind: 'failed'; readonly reason: string }): Promise<ShellOperationResult> {
  if (!matchingContext(request.context, profile.context)) {
    if (change.kind === 'reserve' && request.context.revision.recoveryEpoch === profile.context.revision.recoveryEpoch) {
      const prior = await tx.operations.get(request.context.revision.recoveryEpoch, request.operationId);
      const source = await tx.presence.get(request.documentId);
      if (prior?.result.delivery && matchingContext(prior.result.context, request.context) && receiptStatus(prior.result.delivery) === 'superseded' && livePresence(source, now) && source.incarnation === request.incarnation && source.nativePlacement && prior.result.delivery.participants.some(item => item.slot.kind === 'transition' && item.slot.transitionId === request.transitionId && canonicalJson(item.slot.source) === canonicalJson(source.context))) return prior.result;
    }
    throw new ShellRefusal('stale', 'Placement delivery changed');
  }
  const presence = await tx.presence.get(request.documentId);
  if (!livePresence(presence, now) || presence.incarnation !== request.incarnation || presence.context.role !== 'main' || !presence.nativePlacement) throw new ShellRefusal('conflict', 'Native placement source unavailable');
  const rows = await tx.deliveries.list(profile.context.revision.recoveryEpoch, profile.context.cursor.deliveryGeneration);
  let found = false;
  const updated = rows.map(row => {
    const { slot } = row.participant;
    if (slot.kind !== 'transition' || slot.transitionId !== request.transitionId || row.operationId !== request.operationId) return row;
    found = true;
    if (canonicalJson(slot.source) !== canonicalJson(presence.context)) throw new ShellRefusal('conflict', 'Foreign placement source');
    if (change.kind === 'reserve') {
      if (!presence.painted || !matchingContext(presence.painted, profile.context)) throw new ShellRefusal('conflict', 'Placement requires source paint');
      if (change.target.scope.hostId !== profile.profile.installationId) throw new ShellRefusal('denied', 'Foreign placement scope');
      if (slot.target) {
        if (canonicalJson(slot.target) !== canonicalJson(change.target)) throw new ShellRefusal('conflict', 'Placement target is already fixed');
        return row;
      }
      if (row.participant.placement.kind !== 'pending') throw new ShellRefusal('conflict', 'Placement already terminal');
      return { ...row, participant: { ...row.participant, slot: { ...slot, target: change.target } } };
    }
    if (change.kind === 'idle') {
      if (slot.target || slot.resolved || !presence.visible || !presence.painted || !matchingContext(presence.painted, profile.context)) throw new ShellRefusal('conflict', 'Idle placement requires the source to paint this unreserved delivery');
      return { ...row, participant: { ...row.participant, visual: { kind: 'rendered' as const }, placement: { kind: 'unchanged' as const } } };
    }
    if (row.participant.placement.kind !== 'pending' && !(row.participant.placement.kind === 'failed' && row.participant.placement.reason === change.reason)) throw new ShellRefusal('conflict', 'Placement already terminal');
    return { ...row, participant: { ...row.participant, visual: { kind: 'failed' as const, reason: change.reason }, placement: { kind: 'failed' as const, transitionId: slot.transitionId, reason: change.reason } } };
  });
  if (!found) throw new ShellRefusal('not_found', 'Transition slot missing');
  return updateDelivery(tx, profile, updated);
}
export function resolvesPlacement(row: ShellDeliveryRow, presence: ShellPresenceRow, binding: Pick<NativePlacementTarget, 'nativeTransitionId' | 'bindingRevision'>): boolean {
  const { slot } = row.participant, context = presence.context;
  return slot.kind === 'transition' && slot.target !== null && context.role === 'chat' && row.participant.placement.kind === 'pending' &&
    slot.target.nativeTransitionId === binding.nativeTransitionId && slot.target.bindingRevision === binding.bindingRevision &&
    slot.target.label === context.label && slot.target.viewId === context.viewId && sameScope(slot.target.scope, context.scope) &&
    slot.source.brokerInstance === context.brokerInstance && slot.source.profileId === context.profileId &&
    (slot.resolved === null || canonicalJson(slot.resolved) === canonicalJson(context));
}
