import { canonicalJson, parseUiClientSnapshot, parseUiContext } from '@openpane/core';
import type { UiClientSnapshot, UiContextV1, UiDeliveryIdentity } from '@openpane/core';
import { count, record } from '@openpane/core/decode';
import type { ShellContext } from './contracts.js';
import { parseUiRevision } from './format.js';

/** Rendering projections carry no independent selection authority. Admission
 * verifies the context first, then checks every duplicated projection field. */
export interface ShellUiContext extends UiContextV1 {
  readonly context: ShellContext;
}
export interface ShellUiClientSnapshot extends UiClientSnapshot {
  readonly requestEpoch: number;
  readonly recoveryGeneration: number;
  readonly context: ShellContext;
}
export type ShellContextVerifier = (value: unknown) => ShellContext;

export function deliveryIdentity(context: ShellContext): UiDeliveryIdentity {
  const { installationId, profileId, recoveryEpoch, sequence, shellArtifactHash, experienceHash } = context.revision;
  return { installationId, profileId, recoveryEpoch, sequence, shellArtifactHash, experienceHash, deliveryGeneration: context.cursor.deliveryGeneration };
}
function selection(context: ShellContext, projection: UiClientSnapshot['selection']): void {
  const revision = context.revision;
  if (projection.revision !== revision.sequence || projection.deliveryGeneration !== context.cursor.deliveryGeneration ||
    canonicalJson(projection.selected) !== canonicalJson(revision.experienceHash === null ? { kind: 'builtin' } : { kind: 'experience', digest: revision.experienceHash })) {
    throw new Error('UI appearance projection differs from signed selection');
  }
}
export function parseShellUiContext(value: unknown, verify: ShellContextVerifier): ShellUiContext {
  const input = record(value);
  const { context: raw, ...projection } = input;
  const context = verify(raw), parsed = parseUiContext(projection);
  if (parsed.hostId !== context.revision.installationId || parsed.profileId !== context.revision.profileId || parsed.revision !== context.revision.sequence) throw new Error('UI context projection differs from signed authority');
  selection(context, parsed.selection);
  return { ...parsed, context };
}
export function parseShellUiClientSnapshot(value: unknown, verify: ShellContextVerifier): ShellUiClientSnapshot {
  const input = record(value);
  const { context: raw, requestEpoch, recoveryGeneration, ...projection } = input;
  const context = verify(raw), parsed = parseUiClientSnapshot(projection);
  selection(context, parsed.selection);
  return { ...parsed, context, requestEpoch: count(requestEpoch), recoveryGeneration: count(recoveryGeneration) };
}

/** Syntax only. Hosts must still verify with their configured selection key. */
export function parseShellContext(value: unknown): ShellContext {
  const input = record(value, ['revision', 'cursor']), cursor = record(input.cursor, ['position', 'deliveryGeneration']);
  return { revision: parseUiRevision(input.revision), cursor: { position: count(cursor.position), deliveryGeneration: count(cursor.deliveryGeneration) } };
}
