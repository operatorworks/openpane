import { parseDisplaySubscription, parseScope } from '@openpane/contracts';
import type { ConversationScope, DisplaySubscription } from '@openpane/contracts';
import { decodeA2uiBatch } from '@openpane/contracts/a2ui';
import type { A2uiMessage } from '@openpane/contracts/a2ui';
import { count, identifier, record } from '@openpane/contracts/decode';

type PublicationKey = { readonly scope: ConversationScope; readonly publicationId: string };
export type DisplayRequest =
  | { readonly op: 'display-schema' }
  | (PublicationKey & { readonly op: 'display-publish'; readonly expectedRevision: number; readonly operations: readonly A2uiMessage[] })
  | (PublicationKey & { readonly op: 'display-status' })
  | (PublicationKey & { readonly op: 'display-remove'; readonly surfaceId: string; readonly expectedRevision: number })
  | { readonly op: 'display-list'; readonly subscription: DisplaySubscription };

export function parseDisplayRequest(value: unknown): DisplayRequest {
  const input = record(value);
  if (input.op === 'display-schema') { record(input, ['op']); return { op: input.op }; }
  if (input.op === 'display-list') {
    record(input, ['op', 'subscription']);
    return { op: input.op, subscription: parseDisplaySubscription(input.subscription) };
  }
  const key = () => ({ scope: parseScope(input.scope), publicationId: identifier(input.publicationId, 128) });
  switch (input.op) {
    case 'display-publish':
      record(input, ['op', 'scope', 'publicationId', 'expectedRevision', 'operations']);
      return { op: input.op, ...key(), expectedRevision: count(input.expectedRevision), operations: decodeA2uiBatch(input.operations) };
    case 'display-status':
      record(input, ['op', 'scope', 'publicationId']);
      return { op: input.op, ...key() };
    case 'display-remove':
      record(input, ['op', 'scope', 'publicationId', 'surfaceId', 'expectedRevision']);
      return { op: input.op, ...key(), surfaceId: identifier(input.surfaceId, 64), expectedRevision: count(input.expectedRevision) };
    default:
      throw new Error('Unsupported UI operation');
  }
}
