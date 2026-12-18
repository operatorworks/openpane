import type { ConversationScope } from './index.js';
import type { Json } from './durable.js';
import { count, hex, identifier, record } from './decode.js';
import { parseScope } from './durable.js';
import { parseUiDeliveryIdentity, type UiDeliveryIdentity } from './recovery.js';
import type { DisplayDelivery } from './display.js';

export type UiAppearance = { readonly kind: 'builtin' } | { readonly kind: 'experience'; readonly digest: string };
export interface UiSelection {
  readonly revision: number;
  readonly deliveryGeneration: number;
  readonly selected: UiAppearance;
  readonly previousHealthy: UiAppearance;
}
export interface DeliveryEnvelope {
  readonly identity: UiDeliveryIdentity;
  readonly requestId: string;
  readonly deliveryGeneration: number;
  readonly selectionRevision: number;
  readonly digest: string | null;
}
export type WindowContext = {
  readonly profileId: string;
  readonly hostId: string;
  readonly brokerInstance: string;
  readonly label: string;
  readonly documentIncarnation: string;
} & (
  | { readonly role: 'main'; readonly viewId: string }
  | { readonly role: 'chat'; readonly scope: ConversationScope; readonly viewId: string }
);
export interface NativePlacementTarget {
  readonly scope: ConversationScope;
  readonly viewId: string;
  readonly label: string;
  readonly nativeTransitionId: string;
  readonly bindingRevision: number;
}
export type CohortSlot =
  | { readonly kind: 'document'; readonly context: WindowContext }
  | ({ readonly kind: 'transition'; readonly transitionId: string; readonly source: Extract<WindowContext, { readonly role: 'main' }> } & (
      | { readonly target: null; readonly resolved: null }
      | { readonly target: NativePlacementTarget; readonly resolved: Extract<WindowContext, { readonly role: 'chat' }> | null }));
export type VisualOutcome =
  | { readonly kind: 'pending'; readonly reason: string }
  | { readonly kind: 'rendered' }
  | { readonly kind: 'failed'; readonly reason: string }
  | { readonly kind: 'departed' }
  | { readonly kind: 'superseded' };
export type PlacementOutcome =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'pending'; readonly transitionId: string; readonly reason: string }
  | { readonly kind: 'ready'; readonly transitionId: string; readonly bindingRevision: number }
  | { readonly kind: 'failed'; readonly transitionId: string; readonly reason: string }
  | { readonly kind: 'deferred-for-existing-windows' };
export interface ApplyReceipt extends DeliveryEnvelope {
  readonly requestDigest: string;
  readonly participants: readonly { readonly slot: CohortSlot; readonly visual: VisualOutcome; readonly placement: PlacementOutcome }[];
}
export interface DisplayActivity {
  readonly type: 'ACTIVITY_SNAPSHOT';
  readonly activityType: 'a2ui-surface';
  readonly replace: true;
  readonly messageId: string;
  readonly content: { readonly a2ui_operations: Json };
}
export interface DisplayPublication {
  readonly scope: ConversationScope;
  readonly publicationId: string;
  readonly surfaceId: string;
  readonly revision: number;
  readonly position: number;
  readonly sequence: number;
  readonly publishedAtMs: number;
  readonly digest: string;
  readonly event: DisplayActivity;
}
export type DisplayChange = { readonly kind: 'published'; readonly publication: DisplayPublication };
export function parseUiAppearance(value: unknown): UiAppearance {
  const input = record(value);
  if (input.kind === 'builtin') { record(input, ['kind']); return { kind: 'builtin' }; }
  record(input, ['kind', 'digest']);
  if (input.kind !== 'experience') throw new Error('Invalid UI appearance');
  return { kind: 'experience', digest: hex(input.digest, 64) };
}
export function parseUiSelection(value: unknown): UiSelection {
  const input = record(value, ['revision', 'deliveryGeneration', 'selected', 'previousHealthy']);
  return { revision: count(input.revision), deliveryGeneration: count(input.deliveryGeneration),
    selected: parseUiAppearance(input.selected), previousHealthy: parseUiAppearance(input.previousHealthy) };
}
export function parseWindowContext(value: unknown): WindowContext {
  const input = record(value);
  const keys = ['profileId', 'hostId', 'brokerInstance', 'label', 'documentIncarnation', 'role', 'viewId'];
  if (input.role === 'main') record(input, keys);
  else record(input, [...keys, 'scope']);
  const context = { profileId: identifier(input.profileId, 200), hostId: identifier(input.hostId, 1024), brokerInstance: identifier(input.brokerInstance, 200),
    label: identifier(input.label, 200), documentIncarnation: identifier(input.documentIncarnation, 200), viewId: identifier(input.viewId, 200) };
  if (input.role === 'main') return { ...context, role: 'main' };
  if (input.role !== 'chat') throw new Error('Invalid window role');
  const scope = parseScope(input.scope);
  if (scope.hostId !== context.hostId) throw new Error('Window scope host mismatch');
  return { ...context, role: 'chat', scope };
}

export interface UiContextV1 {
  readonly version: 1;
  readonly hostId: string;
  readonly profileId: string;
  readonly requestEpoch: number;
  readonly recoveryGeneration: number;
  readonly revision: number;
  readonly selection: UiSelection;
  readonly capabilities: readonly string[];
  readonly fault: string | null;
}
export interface PlacementTransition {
  readonly envelope: DeliveryEnvelope;
  readonly slot: Extract<CohortSlot, { readonly kind: 'transition' }>;
}
export interface UiClientSnapshot {
  readonly version: 1;
  readonly change: number;
  readonly selection: UiSelection;
  readonly bundle: { readonly manifest: import('./experience.js').ExperienceV2; readonly digest: string } | null;
  readonly envelope: DeliveryEnvelope | null;
  readonly fault: string | null;
  readonly transitions: readonly PlacementTransition[];
  readonly display: DisplayDelivery | null;
}
export function parseDelivery(value: unknown): DeliveryEnvelope {
  const input = record(value, ['identity', 'requestId', 'deliveryGeneration', 'selectionRevision', 'digest']);
  const identity = parseUiDeliveryIdentity(input.identity);
  if (identity.deliveryGeneration !== input.deliveryGeneration || identity.sequence !== input.selectionRevision || identity.experienceHash !== input.digest) throw new Error('Delivery projection differs from identity');
  return { identity, requestId: identifier(input.requestId, 128), deliveryGeneration: count(input.deliveryGeneration), selectionRevision: count(input.selectionRevision), digest: input.digest === null ? null : hex(input.digest, 64) };
}
