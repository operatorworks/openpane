import { parseScope } from '@openpane/core';
import type { UiAcknowledgement, UiActionIdentity, UiOperationIdentity } from '@openpane/core';
import { count, hex, identifier, record } from '@openpane/core/decode';
import type { ShellContext } from './contracts.js';

const operationKeys = ['installationId', 'profileId', 'recoveryEpoch', 'operationId'] as const;
export function parseOperationIdentity(value: unknown): UiOperationIdentity {
  const input = record(value, operationKeys);
  return { installationId: identifier(input.installationId, 200), profileId: identifier(input.profileId, 200), recoveryEpoch: count(input.recoveryEpoch), operationId: identifier(input.operationId, 200) };
}
export function parseActionIdentity(value: unknown): UiActionIdentity {
  const input = record(value, [...operationKeys, 'scope', 'surfaceId', 'surfaceRevision', 'actionId']);
  return { ...parseOperationIdentity(Object.fromEntries(operationKeys.map(key => [key, input[key]]))), scope: parseScope(input.scope), surfaceId: identifier(input.surfaceId, 200), surfaceRevision: count(input.surfaceRevision), actionId: identifier(input.actionId, 200) };
}
export function parseAcknowledgement(value: unknown): UiAcknowledgement {
  const input = record(value, ['installationId', 'profileId', 'recoveryEpoch', 'sequence', 'shellArtifactHash', 'experienceHash', 'deliveryGeneration', 'documentId', 'incarnation', 'visual', 'placement']);
  const visual = input.visual, placement = input.placement;
  if (visual !== 'pending' && visual !== 'painted' && visual !== 'hidden' && visual !== 'departed' && visual !== 'failed' && visual !== 'superseded') throw new Error('Invalid visual ACK');
  if (placement !== 'pending' && placement !== 'placed' && placement !== 'inline' && placement !== 'unsupported' && placement !== 'failed' && placement !== 'superseded') throw new Error('Invalid placement ACK');
  return { installationId: identifier(input.installationId, 200), profileId: identifier(input.profileId, 200), recoveryEpoch: count(input.recoveryEpoch), sequence: count(input.sequence), shellArtifactHash: hex(input.shellArtifactHash, 64), experienceHash: input.experienceHash === null ? null : hex(input.experienceHash, 64), deliveryGeneration: count(input.deliveryGeneration), documentId: identifier(input.documentId, 200), incarnation: identifier(input.incarnation, 200), visual, placement };
}
/** Admission helper only; durable authority and cohort membership belong to the
 * coordinator. Never use local last-healthy state as the current context. */
export function assertCurrentOperation(value: UiOperationIdentity, current: ShellContext): void {
  const input = record(value);
  const identity = parseOperationIdentity(Object.fromEntries(operationKeys.map(key => [key, input[key]]))), revision = current.revision;
  if (identity.installationId !== revision.installationId || identity.profileId !== revision.profileId || identity.recoveryEpoch !== revision.recoveryEpoch) throw new Error('Foreign or stale operation authority');
}
export function assertCurrentAcknowledgement(value: unknown, current: ShellContext, document: { readonly documentId: string; readonly incarnation: string }): UiAcknowledgement {
  const ack = parseAcknowledgement(value), revision = current.revision;
  if (ack.installationId !== revision.installationId || ack.profileId !== revision.profileId || ack.recoveryEpoch !== revision.recoveryEpoch || ack.sequence !== revision.sequence || ack.shellArtifactHash !== revision.shellArtifactHash || ack.experienceHash !== revision.experienceHash || ack.deliveryGeneration !== current.cursor.deliveryGeneration || ack.documentId !== document.documentId || ack.incarnation !== document.incarnation) throw new Error('Stale or foreign acknowledgement');
  return ack;
}
