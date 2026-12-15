import { parseScope, sameScope } from './durable.js';
import type { ConversationScope, SubmitResult, UiActionIdentity } from './index.js';
import { count, identifier, record, utf8Bytes } from './decode.js';
import { A2UI_IDENTIFIER_PATTERN, a2uiLimits } from './a2ui-limits.js';

export interface A2uiActionRequest {
  readonly identity: UiActionIdentity;
  readonly scope: ConversationScope;
  readonly windowId: string;
  readonly subscriptionId: string;
  readonly surfaceId: string;
  readonly componentId: string;
  readonly revision: number;
  readonly requestId: string;
  readonly value?: string;
}
export type A2uiActionResult = SubmitResult
  | { readonly kind: 'in-flight'; readonly requestId: string }
  | { readonly kind: 'not-admitted'; readonly requestId: string; readonly retryIdentity: UiActionIdentity }
  | { readonly kind: 'prior'; readonly requestId: string; readonly result: SubmitResult };
export function parseUiActionIdentity(value: unknown): UiActionIdentity {
  const input = record(value, ['installationId', 'profileId', 'recoveryEpoch', 'operationId', 'scope', 'surfaceId', 'surfaceRevision', 'actionId']);
  return { installationId: identifier(input.installationId, 200), profileId: identifier(input.profileId, 200), recoveryEpoch: count(input.recoveryEpoch), operationId: identifier(input.operationId, 128),
    scope: parseScope(input.scope), surfaceId: identifier(input.surfaceId, 200), surfaceRevision: count(input.surfaceRevision), actionId: identifier(input.actionId, 200) };
}
export function parseA2uiActionRequest(value: unknown): A2uiActionRequest {
  const input = record(value), hasValue = Object.hasOwn(input, 'value');
  record(input, ['identity', 'scope', 'windowId', 'subscriptionId', 'surfaceId', 'componentId', 'revision', 'requestId', ...(hasValue ? ['value'] : [])]);
  const identity = parseUiActionIdentity(input.identity), scope = parseScope(input.scope), revision = count(input.revision), surfaceId = identifier(input.surfaceId), componentId = identifier(input.componentId), requestId = identifier(input.requestId, 36);
  if (!revision || ![surfaceId, componentId].every(id => A2UI_IDENTIFIER_PATTERN.test(id)) || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(requestId)) throw new Error('Invalid display action identity');
  if (!identity.recoveryEpoch || identity.installationId !== scope.hostId || !sameScope(identity.scope, scope) || identity.surfaceId !== surfaceId || identity.surfaceRevision !== revision || identity.actionId !== requestId) throw new Error('Action projection differs from authority');
  if (hasValue && (typeof input.value !== 'string' || utf8Bytes(input.value) > a2uiLimits.text)) throw new Error('Invalid display action value');
  return { identity, scope, revision, surfaceId, componentId, requestId, windowId: identifier(input.windowId, 200), subscriptionId: identifier(input.subscriptionId, 128), ...(typeof input.value === 'string' ? { value: input.value } : {}) };
}
