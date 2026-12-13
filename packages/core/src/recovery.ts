import { count } from './decode.js';
import type { ConversationScope } from './index.js';

/** Selection identity. Request epochs, delivery generations and surface revisions are independent. */
export interface RecoveryEpochIdentity {
  readonly recoveryEpoch: number;
}
export interface UiRevisionIdentity extends RecoveryEpochIdentity {
  readonly sequence: number;
}
export interface UiProfileIdentity {
  readonly installationId: string;
  readonly profileId: string;
}
export interface UiOperationIdentity extends UiProfileIdentity, RecoveryEpochIdentity {
  readonly operationId: string;
}
export interface UiRevisionReference extends UiProfileIdentity, UiRevisionIdentity {}
/** Feed position advances on refresh even when the selected revision does not. */
export interface UiFeedPosition {
  readonly position: number;
  readonly deliveryGeneration: number;
}
export interface UiFeedCursor extends UiRevisionReference, UiFeedPosition {}
export interface UiContentIdentity {
  readonly shellArtifactHash: string;
  readonly experienceHash: string | null;
}
export interface UiDeliveryIdentity extends UiRevisionReference, UiContentIdentity {
  readonly deliveryGeneration: number;
}
export interface UiAcknowledgement extends UiDeliveryIdentity {
  readonly documentId: string;
  readonly incarnation: string;
  readonly visual: 'pending' | 'painted' | 'hidden' | 'departed' | 'failed' | 'superseded';
  readonly placement: 'pending' | 'placed' | 'inline' | 'unsupported' | 'failed' | 'superseded';
}
export interface UiActionIdentity extends UiOperationIdentity {
  readonly scope: ConversationScope;
  readonly surfaceId: string;
  readonly surfaceRevision: number;
  readonly actionId: string;
}
export type UiOperationOutcome =
  | { readonly kind: 'pending' | 'committed' }
  | { readonly kind: 'uncertain'; readonly reason: string }
  | { readonly kind: 'refused'; readonly reason: 'denied' | 'conflict' | 'busy' | 'stale' | 'limit' | 'not_found' };
export interface UiOperationReceipt {
  readonly identity: UiOperationIdentity;
  readonly sequence: number;
  readonly outcome: UiOperationOutcome;
}
/** Compare only within the same installation/profile. Invalid counters always refuse. */
export function compareUiRevision(left: UiRevisionReference, right: UiRevisionReference): -1 | 0 | 1 {
  if (left.installationId !== right.installationId || left.profileId !== right.profileId) throw new Error('UI revision profile mismatch');
  for (const item of [left, right]) { count(item.recoveryEpoch); count(item.sequence); }
  if (left.recoveryEpoch !== right.recoveryEpoch) return left.recoveryEpoch < right.recoveryEpoch ? -1 : 1;
  return left.sequence === right.sequence ? 0 : left.sequence < right.sequence ? -1 : 1;
}
/** A higher epoch requires an authoritative snapshot, never incremental application. */
export function uiRevisionDisposition(current: UiRevisionReference, incoming: UiRevisionReference): 'stale' | 'same' | 'advance' | 'reset' {
  const order = compareUiRevision(incoming, current);
  return order < 0 ? 'stale' : order === 0 ? 'same' : incoming.recoveryEpoch > current.recoveryEpoch ? 'reset' : 'advance';
}
