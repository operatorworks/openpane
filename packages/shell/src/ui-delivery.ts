import { canonicalJson, parseExperience, parseUiSelection, parseDelivery, parsePlacementTransition, parseDisplayDelivery } from '@openpane/core';
import type { UiClientSnapshot, UiContextV1, UiDeliveryIdentity } from '@openpane/core';
import { boundedText, count, hex, identifier, record } from '@openpane/core/decode';
import type { ShellContext } from './contracts.js';
import { parseUiRevision } from './format.js';

/** Rendering projections carry no independent selection authority. Admission
 * verifies the context first, then checks every duplicated projection field. */
export interface ShellUiContext extends UiContextV1 {
  readonly context: ShellContext;
}
export interface ShellUiClientSnapshot extends Omit<UiClientSnapshot, 'change'> {
  readonly wakeToken: UiWakeToken;
  readonly requestEpoch: number;
  readonly recoveryGeneration: number;
  readonly context: ShellContext;
}
export interface UiWakeToken { readonly instance: string; readonly counter: number }
export function parseUiWakeToken(value: unknown): UiWakeToken {
  const input = record(value, ['instance', 'counter']);
  return { instance: identifier(input.instance, 200), counter: count(input.counter) };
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
  const context = verify(raw), parsed = parseContextProjection(projection);
  if (parsed.hostId !== context.revision.installationId || parsed.profileId !== context.revision.profileId || parsed.revision !== context.revision.sequence) throw new Error('UI context projection differs from signed authority');
  selection(context, parsed.selection);
  return { ...parsed, context };
}
export function parseShellUiClientSnapshot(value: unknown, verify: ShellContextVerifier): ShellUiClientSnapshot {
  const input = record(value, ['version', 'context', 'requestEpoch', 'recoveryGeneration', 'wakeToken', 'selection', 'bundle', 'envelope', 'fault', 'transitions', 'display']);
  const { context: raw, requestEpoch, recoveryGeneration, wakeToken, ...projection } = input;
  const context = verify(raw), parsed = parseSnapshotProjection({ ...projection, change: 0 });
  selection(context, parsed.selection);
  for (const envelope of [parsed.envelope, ...parsed.transitions.map(item => item.envelope)]) {
    if (envelope && canonicalJson(envelope.identity) !== canonicalJson(deliveryIdentity(context))) throw new Error('Delivery identity differs from signed selection');
  }
  if (parsed.display) {
    const display = parsed.display.kind === 'page' ? parsed.display.page : parsed.display;
    const revision = context.revision;
    if (display.identity.installationId !== revision.installationId || display.identity.profileId !== revision.profileId || display.identity.recoveryEpoch !== revision.recoveryEpoch) throw new Error('Display delivery differs from signed selection');
  }
  const { change: _change, ...rendering } = parsed;
  return { ...rendering, context, wakeToken: parseUiWakeToken(wakeToken), requestEpoch: count(requestEpoch), recoveryGeneration: count(recoveryGeneration) };
}

/** Syntax only. Hosts must still verify with their configured selection key. */
export function parseShellContext(value: unknown): ShellContext {
  const input = record(value, ['revision', 'cursor']), cursor = record(input.cursor, ['position', 'deliveryGeneration']);
  return { revision: parseUiRevision(input.revision), cursor: { position: count(cursor.position), deliveryGeneration: count(cursor.deliveryGeneration) } };
}

function parseContextProjection(value: unknown): UiContextV1 {
  const input = record(value, ['version', 'hostId', 'profileId', 'requestEpoch', 'recoveryGeneration', 'revision', 'selection', 'capabilities', 'fault']);
  if (input.version !== 1 || !Array.isArray(input.capabilities) || input.capabilities.length > 32) throw new Error('Unsupported UI context');
  if (input.fault !== null && typeof input.fault !== 'string') throw new Error('Invalid UI fault');
  return { version: 1, hostId: identifier(input.hostId), profileId: identifier(input.profileId, 200), requestEpoch: count(input.requestEpoch), recoveryGeneration: count(input.recoveryGeneration),
    revision: count(input.revision), selection: parseUiSelection(input.selection), capabilities: input.capabilities.map(value => identifier(value, 100)), fault: input.fault === null ? null : boundedText(input.fault, 500) };
}

function parseSnapshotProjection(value: unknown, parseDisplay = parseDisplayDelivery): UiClientSnapshot {
  const input = record(value, ['version', 'change', 'selection', 'bundle', 'envelope', 'fault', 'transitions', 'display']);
  if (input.version !== 1 || (input.fault !== null && typeof input.fault !== 'string')) throw new Error('Unsupported UI snapshot');
  const selection = parseUiSelection(input.selection);
  const rawBundle = input.bundle === null ? null : record(input.bundle, ['manifest', 'digest']);
  const bundle = rawBundle === null ? null : { manifest: parseExperience(rawBundle.manifest), digest: hex(rawBundle.digest, 64) };
  if (selection.selected.kind === 'builtin' ? bundle !== null : bundle?.digest !== selection.selected.digest) throw new Error('UI bundle/selection mismatch');
  const envelope = input.envelope === null ? null : parseDelivery(input.envelope);
  if (envelope && (envelope.deliveryGeneration !== selection.deliveryGeneration || envelope.selectionRevision !== selection.revision || envelope.digest !== (bundle?.digest ?? null))) throw new Error('UI delivery/selection mismatch');
  if (!Array.isArray(input.transitions) || input.transitions.length > 32) throw new Error('Invalid placement transition list');
  const transitions = input.transitions.map(parsePlacementTransition);
  if (transitions.some(item => item.envelope.deliveryGeneration !== selection.deliveryGeneration || item.envelope.selectionRevision !== selection.revision || item.envelope.digest !== (bundle?.digest ?? null))) throw new Error('Placement transition generation mismatch');
  return { version: 1, change: count(input.change), selection, bundle, envelope, fault: input.fault === null ? null : boundedText(input.fault, 500), transitions, display: input.display === null ? null : parseDisplay(input.display) };
}
