import { parseUiRecoveryIdentity, type UiRecoveryIdentity } from './recovery.js';
import { canonicalJson } from './durable.js';
import { boundedText, count, hex, identifier, record, utf8Bytes } from './decode.js';
import { copyJson, parseScope, sameScope } from './durable.js';
import { A2UI_JSON_NODE_LIMIT, a2uiLimits } from './a2ui-limits.js';
import type { ConversationScope } from './index.js';
import type { DisplayChange, DisplayPublication } from './ui-state.js';

export const DISPLAY_PAGE_LIMITS = { items: 8, bytes: 512 * 1024 } as const;
export type DisplayReceipt = Omit<DisplayPublication, 'event'>;
export type DisplayCursor = { readonly identity: UiRecoveryIdentity } & (
  | { readonly kind: 'live'; readonly epoch: number; readonly sequence: number }
  | { readonly kind: 'snapshot'; readonly snapshotId: string; readonly highWater: number; readonly after: number });
export interface DisplaySubscription {
  readonly identity: UiRecoveryIdentity;
  readonly scope: ConversationScope;
  readonly subscriptionId: string;
  readonly cursor: DisplayCursor | null;
}
type PageIdentity = { readonly identity: UiRecoveryIdentity; readonly scope: ConversationScope; readonly subscriptionId: string };
type LiveCursor = Extract<DisplayCursor, { readonly kind: 'live' }>;
type SnapshotCursor = Extract<DisplayCursor, { readonly kind: 'snapshot' }>;
export type DisplayPage = PageIdentity & (
  | { readonly kind: 'reset'; readonly from: DisplayCursor | null }
  | { readonly kind: 'snapshot'; readonly from: SnapshotCursor | null; readonly snapshotId: string; readonly highWater: number; readonly publications: readonly DisplayPublication[]; readonly next: DisplayCursor }
  | { readonly kind: 'changes'; readonly from: LiveCursor; readonly highWater: number; readonly changes: readonly DisplayChange[]; readonly next: LiveCursor }
);
export type DisplayDelivery = { readonly kind: 'page'; readonly page: DisplayPage }
  | { readonly identity: UiRecoveryIdentity; readonly kind: 'unavailable'; readonly scope: ConversationScope; readonly subscriptionId: string; readonly from: DisplayCursor | null; readonly reason: string };
export function parseDisplayDelivery(value: unknown): DisplayDelivery {
  const input = record(value);
  if (input.kind === 'page') { record(input, ['kind', 'page']); return { kind: 'page', page: parseDisplayPage(input.page) }; }
  record(input, ['identity', 'kind', 'scope', 'subscriptionId', 'from', 'reason']);
  if (input.kind !== 'unavailable') throw new Error('Invalid display delivery');
  return { identity: parseUiRecoveryIdentity(input.identity), kind: 'unavailable', scope: parseScope(input.scope), subscriptionId: identifier(input.subscriptionId, 128), from: input.from === null ? null : parseDisplayCursor(input.from), reason: boundedText(input.reason, 500) };
}
/** Convert a damaged reply to a reset for the supplied subscription. Consumers fence valid reply identities. */
export function parseDisplayReply(value: unknown, requested: DisplaySubscription | null): DisplayDelivery {
  try { return parseDisplayDelivery(value); }
  catch (error) {
    if (!requested) throw error;
    return { kind: 'page', page: { identity: requested.identity, kind: 'reset', scope: requested.scope,
      subscriptionId: requested.subscriptionId, from: requested.cursor } };
  }
}
export function parseDisplayPublication(value: unknown): DisplayPublication {
  const input = record(value);
  const { event: raw, ...receipt } = input;
  const event = record(raw, ['type', 'activityType', 'replace', 'messageId', 'content']);
  if (event.type !== 'ACTIVITY_SNAPSHOT' || event.activityType !== 'a2ui-surface' || event.replace !== true) throw new Error('Invalid A2UI activity envelope');
  const content = record(event.content, ['a2ui_operations']);
  const publication: DisplayPublication = { ...parseDisplayReceipt(receipt), event: {
    type: event.type, activityType: event.activityType, replace: event.replace, messageId: identifier(event.messageId, 128),
    content: { a2ui_operations: copyJson(content.a2ui_operations, { maxDepth: a2uiLimits.depth, maxNodes: A2UI_JSON_NODE_LIMIT }) },
  } };
  if (utf8Bytes(JSON.stringify(publication)) > a2uiLimits.bytes) throw new Error('Display publication exceeds its byte limit');
  return publication;
}
export function parseDisplayReceipt(value: unknown): DisplayReceipt {
  const input = record(value, ['scope', 'publicationId', 'surfaceId', 'revision', 'position', 'sequence', 'publishedAtMs', 'digest']);
  const sequence = count(input.sequence), position = count(input.position), revision = count(input.revision);
  if (!sequence || !position || !revision || position > sequence || revision > sequence - position + 1) throw new Error('Invalid display revision');
  return { scope: parseScope(input.scope), publicationId: identifier(input.publicationId, 128),
    surfaceId: identifier(input.surfaceId, 64), sequence, position, revision,
    publishedAtMs: count(input.publishedAtMs), digest: hex(input.digest, 64) };
}
export function parseDisplayCursor(value: unknown): DisplayCursor {
  const input = record(value);
  if (input.kind === 'live') {
    record(input, ['identity', 'kind', 'epoch', 'sequence']);
    const epoch = count(input.epoch);
    if (!epoch) throw new Error('Invalid display epoch');
    return { identity: parseUiRecoveryIdentity(input.identity), kind: 'live', epoch, sequence: count(input.sequence) };
  }
  record(input, ['identity', 'kind', 'snapshotId', 'highWater', 'after']);
  const highWater = count(input.highWater), after = count(input.after);
  if (input.kind !== 'snapshot' || after > highWater) throw new Error('Invalid display snapshot cursor');
  return { identity: parseUiRecoveryIdentity(input.identity), kind: 'snapshot', snapshotId: identifier(input.snapshotId, 128), highWater, after };
}
export function parseDisplaySubscription(value: unknown): DisplaySubscription {
  const input = record(value, ['identity', 'scope', 'subscriptionId', 'cursor']);
  const identity = parseUiRecoveryIdentity(input.identity), cursor = input.cursor === null ? null : parseDisplayCursor(input.cursor);
  if (cursor && canonicalJson(cursor.identity) !== canonicalJson(identity)) throw new Error('Display cursor authority mismatch');
  return { identity, scope: parseScope(input.scope), subscriptionId: identifier(input.subscriptionId, 128), cursor };
}
export function sameDisplaySurfaceIdentity(left: DisplayPublication, right: DisplayPublication): boolean {
  return sameScope(left.scope, right.scope) && left.surfaceId === right.surfaceId &&
    left.position === right.position && left.event.messageId === right.event.messageId;
}
export function parseDisplayPage(value: unknown): DisplayPage {
  const input = record(value);
  const identity = { identity: parseUiRecoveryIdentity(input.identity), scope: parseScope(input.scope), subscriptionId: identifier(input.subscriptionId, 128) };
  const from = input.from === null ? null : parseDisplayCursor(input.from);
  const next = input.kind === 'reset' ? null : parseDisplayCursor(input.next);
  if ([from, next].some(cursor => cursor && canonicalJson(cursor.identity) !== canonicalJson(identity.identity))) throw new Error('Display page cursor authority mismatch');
  let page: DisplayPage;
  if (input.kind === 'reset') { record(input, ['identity', 'kind', 'scope', 'subscriptionId', 'from']); page = { ...identity, from, kind: 'reset' }; }
  else if (input.kind === 'snapshot' && next) {
    record(input, ['identity', 'kind', 'scope', 'subscriptionId', 'from', 'snapshotId', 'highWater', 'publications', 'next']);
    if (!Array.isArray(input.publications) || input.publications.length > DISPLAY_PAGE_LIMITS.items) throw new Error('Display snapshot exceeds its item limit');
    const snapshotId = identifier(input.snapshotId, 128), highWater = count(input.highWater);
    const publications = input.publications.map(parseDisplayPublication);
    if (from?.kind === 'live' || new Set(publications.map(publication => publication.surfaceId)).size !== publications.length) throw new Error('Invalid display snapshot publications');
    if (new Set(publications.map(publication => publication.publicationId)).size !== publications.length) throw new Error('Duplicate display publication ID');
    let previous = from?.kind === 'snapshot' ? from.after : 0;
    for (const publication of publications) {
      if (!sameScope(publication.scope, identity.scope) || publication.sequence <= previous || publication.sequence > highWater) throw new Error('Invalid scoped display snapshot order');
      previous = publication.sequence;
    }
    if (from?.kind === 'snapshot' && (from.snapshotId !== snapshotId || from.highWater !== highWater)) throw new Error('Display snapshot identity changed');
    if (next.kind === 'snapshot' ? !publications.length || next.snapshotId !== snapshotId || next.highWater !== highWater || next.after !== previous : next.sequence !== highWater) throw new Error('Invalid display snapshot continuation');
    page = { ...identity, from, kind: 'snapshot', snapshotId, highWater, publications, next };
  } else if (input.kind === 'changes' && next?.kind === 'live') {
    record(input, ['identity', 'kind', 'scope', 'subscriptionId', 'from', 'highWater', 'changes', 'next']);
    if (from?.kind !== 'live' || next.epoch !== from.epoch || !Array.isArray(input.changes) || input.changes.length > DISPLAY_PAGE_LIMITS.items) throw new Error('Invalid display change page');
    const highWater = count(input.highWater);
    if (next.sequence > highWater) throw new Error('Display cursor exceeds its high-water mark');
    let previous = from.sequence;
    const seen = new Map<string, DisplayPublication>();
    const ids = new Set<string>();
    const changes = input.changes.map((value: unknown): DisplayChange => {
      const change = record(value, ['kind', 'publication']);
      if (change.kind !== 'published') throw new Error('Invalid display change');
      const publication = parseDisplayPublication(change.publication);
      if (!sameScope(publication.scope, identity.scope)) throw new Error('Foreign display publication');
      const parsed: DisplayChange = { kind: 'published', publication };
      const sequence = publication.sequence;
      if (sequence <= previous || sequence > next.sequence) throw new Error('Invalid display change order');
      const prior = seen.get(publication.surfaceId);
      if (ids.has(publication.publicationId) || (prior && (!sameDisplaySurfaceIdentity(prior, publication) || publication.revision <= prior.revision))) throw new Error('Invalid display change identity');
      ids.add(publication.publicationId);
      seen.set(publication.surfaceId, publication);
      previous = sequence;
      return parsed;
    });
    if (next.sequence < previous) throw new Error('Display cursor moved backwards');
    page = { ...identity, from, kind: 'changes', highWater, changes, next };
  } else throw new Error('Invalid display page');
  if (utf8Bytes(JSON.stringify({ ok: true, value: page })) > DISPLAY_PAGE_LIMITS.bytes) throw new Error('Display page exceeds its byte limit');
  return page;
}

declare const verifiedMcpApp: unique symbol;
/** Produced by future host integration after checking the configured tool and its resource. */
export interface VerifiedMcpAppReference {
  readonly [verifiedMcpApp]: true;
  readonly serverId: string;
  readonly toolName: string;
  readonly resourceUri: `ui://${string}`;
}
