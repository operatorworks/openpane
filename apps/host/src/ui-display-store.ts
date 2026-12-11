import type { DatabaseSync } from 'node:sqlite';
import { canonicalJson, copyJson } from '@openpane/contracts';
import type { ConversationScope, DisplayActivity, DisplayReceipt, DisplaySubscription } from '@openpane/contracts';
import { A2UI_CATALOG_ID, A2uiError, a2uiDocuments, a2uiLimits, a2uiMessageSurface, a2uiSnapshot, applyA2uiBatch, decodeA2uiSnapshot } from '@openpane/contracts/a2ui';
import { ActivitySnapshotEventSchema } from '@openpane/protocol';
import { DisplayDatabase, displayDigest, publicationReceipt } from './ui-display-db.js';
import { DisplayPages } from './ui-display-pages.js';
import type { DisplayRequest } from './ui-display-protocol.js';
import { UiRefusal } from './ui-protocol.js';

interface Options {
  readonly db: DatabaseSync;
  readonly hostId: string;
  readonly epoch: () => number;
  readonly checkScope: (scope: ConversationScope) => boolean;
  readonly transaction: <T>(run: () => T) => T;
  readonly readTransaction: <T>(run: () => T) => T;
  readonly capacity: (bytes: number, entries: number) => void;
  readonly notify: () => void;
}

export class UiDisplayStore {
  private readonly data: DisplayDatabase;
  private readonly pages: DisplayPages;
  constructor(private readonly options: Options) {
    this.data = new DisplayDatabase(options.db);
    this.pages = new DisplayPages(this.data, options.epoch, scope => this.checkScope(scope));
  }
  private checkScope(scope: ConversationScope): void {
    if (scope.hostId !== this.options.hostId) throw new UiRefusal('forbidden-scope', 'Display scope belongs to another host');
    if (!this.options.checkScope(scope)) throw new UiRefusal('unavailable', 'Display conversation is unavailable');
  }
  private checkEpoch(id: string): void {
    if (!/^\d+:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id)) throw new UiRefusal('invalid-input', 'Display IDs must be EPOCH:UUID from ui context');
    if (id.split(':')[0] !== String(this.options.epoch())) throw new UiRefusal('expired', 'Display request epoch expired; inspect ui context');
  }
  latest(scope: ConversationScope, surfaceId: string) {
    this.checkScope(scope);
    return this.data.latest(scope, surfaceId);
  }
  read(subscription: DisplaySubscription, options?: { readonly items?: number; readonly bytes?: number }) {
    return this.options.readTransaction(() => this.pages.read(subscription, options));
  }
  execute(request: DisplayRequest): unknown {
    if (request.op === 'display-schema') return {
      version: '1.0', catalogId: A2UI_CATALOG_ID, scope: 'Exact ConversationScope from the turn or targets',
      limits: { ...a2uiLimits, actions: 10, actionWindowMs: 10_000 }, ...a2uiDocuments,
    };
    if (request.op === 'display-list') return this.read(request.subscription);
    const { scope, publicationId } = request;
    this.checkScope(scope);
    if (request.op === 'display-status') {
      const previous = this.data.receipt(scope, publicationId);
      if (previous) return previous.receipt;
      this.checkEpoch(publicationId);
      throw new UiRefusal('not-found', 'Display publication was not found');
    }
    const operations = request.op === 'display-remove'
      ? [{ version: '1.0', deleteSurface: { surfaceId: request.surfaceId } }] as const : request.operations;
    const { expectedRevision } = request;
    const inputDigest = displayDigest({ expectedRevision, operations });
    let changed = false;
    const receipt = this.options.transaction((): DisplayReceipt => {
      const existing = this.data.receipt(scope, publicationId);
      if (existing) {
        if (existing.inputDigest !== inputDigest) throw new UiRefusal('conflict', 'Display publication ID has different input');
        return existing.receipt;
      }
      this.checkEpoch(publicationId);
      const surfaceId = a2uiMessageSurface(operations[0]!);
      const previous = this.data.latest(scope, surfaceId);
      if ((previous?.revision ?? 0) !== expectedRevision) throw new UiRefusal('conflict', 'The display revision changed');
      const prior = previous ? decodeA2uiSnapshot(previous.event.content.a2ui_operations) : undefined;
      if (prior?.kind === 'deleted') throw new UiRefusal('conflict', 'Display surface ID has already been retired');
      let surface;
      try { surface = applyA2uiBatch(operations, prior); }
      catch (error) {
        if (error instanceof A2uiError) throw new UiRefusal(error.reason === 'limit' ? 'capacity' : 'invalid-input', error.message);
        throw error;
      }
      if (!previous) {
        const usage = this.data.usage(scope);
        if (usage.live >= a2uiLimits.liveSurfaces || usage.total >= a2uiLimits.lifetimeSurfaces) throw new UiRefusal('capacity', 'Display surface capacity reached');
      }
      const sequence = this.data.nextSequence(), position = previous?.position ?? sequence;
      const event: DisplayActivity = {
        type: 'ACTIVITY_SNAPSHOT', activityType: 'a2ui-surface', replace: true,
        messageId: 'a2ui:' + displayDigest([scope, surfaceId]),
        content: { a2ui_operations: copyJson([a2uiSnapshot(surface)]) },
      };
      ActivitySnapshotEventSchema.parse(event);
      const publication = { scope, publicationId, surfaceId, revision: expectedRevision + 1, position,
        sequence, publishedAtMs: Date.now(), digest: displayDigest(event), event };
      if (Buffer.byteLength(canonicalJson(publication)) > a2uiLimits.bytes) throw new UiRefusal('capacity', 'Encoded display publication exceeds its byte limit');
      const receipt = publicationReceipt(publication);
      this.options.capacity(Buffer.byteLength(canonicalJson(receipt)) + Buffer.byteLength(canonicalJson(scope)) + Buffer.byteLength(publicationId) + 80, 1);
      this.data.save(publication, inputDigest, surface.kind === 'live');
      changed = true;
      return receipt;
    });
    if (changed) this.options.notify();
    return receipt;
  }
  compactInTransaction(): void { this.data.compact(); }
  compacted(): void { this.pages.clear(); }
  close(): void { this.pages.clear(); }
}
