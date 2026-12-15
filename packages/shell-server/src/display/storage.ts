import type { ClientCommand, ConversationScope, DisplayPublication, DisplayReceipt, Receipt, UiOperationIdentity } from '@openpane/core';

/** Receipts are retained independently of mutable history. insertPublication
 * atomically writes history, receipt, surface pointer and global head. All
 * publication reads validate those identities and the canonical event digest;
 * receipt reads remain available when history is damaged. compact removes only
 * superseded history/receipts and never changes the global head. */
export interface DisplayReceiptRow { readonly receipt: DisplayReceipt; readonly inputDigest: string }
export interface DisplaySurfaceRow { readonly scope: ConversationScope; readonly surfaceId: string; readonly sequence: number; readonly live: boolean }
export interface DisplayPublicationRow { readonly publication: DisplayPublication; readonly inputDigest: string; readonly live: boolean; readonly bytes: number }
export interface DisplayActionRow {
  readonly operationIdentity: UiOperationIdentity;
  readonly recoveryEpoch: number;
  readonly scope: ConversationScope;
  readonly actionId: string;
  readonly surfaceId: string;
  readonly componentId: string;
  readonly revision: number;
  readonly actor: string;
  readonly digest: string;
  readonly command: ClientCommand;
  readonly result: Receipt | null;
  readonly bytes: number;
  readonly createdAt: number;
}
/** Durable issuance identity, separate from publication and selection counters.
 * An adapter never issues cursors; the service writes these rows transactionally.
 */
export interface DisplayLeaseRow {
  readonly id: string;
  readonly scope: ConversationScope;
  readonly subscriptionId: string;
  readonly recoveryEpoch: number;
  readonly requestEpoch: number;
  readonly highWater: number;
  readonly afters: readonly number[];
  readonly sequences: readonly number[];
  readonly complete: boolean;
  readonly expiresAt: number;
}
export interface DisplayStorageSnapshot {
  lease(id: string): Promise<DisplayLeaseRow | null>;
  leases(scope: ConversationScope, subscriptionId: string, limit: number): Promise<readonly DisplayLeaseRow[]>;
  head(): Promise<number>;
  usage(scope: ConversationScope): Promise<{ readonly live: number; readonly total: number }>;
  metadataUsage(): Promise<{ readonly entries: number; readonly bytes: number; readonly historyBytes: number; readonly tombstoneBytes: number }>;
  receipt(scope: ConversationScope, id: string): Promise<DisplayReceiptRow | null>;
  latest(scope: ConversationScope, surfaceId: string): Promise<DisplayPublicationRow | null>;
  publication(scope: ConversationScope, sequence: number): Promise<DisplayPublicationRow | null>;
  after(scope: ConversationScope, sequence: number, limit: number): Promise<readonly DisplayPublicationRow[]>;
  snapshot(scope: ConversationScope, highWater: number, after: number, limit: number): Promise<readonly DisplayPublicationRow[]>;
  action(scope: ConversationScope, actionId: string): Promise<DisplayActionRow | null>;
  controlAction(scope: ConversationScope, surfaceId: string, componentId: string, revision: number): Promise<DisplayActionRow | null>;
  actionCount(scope: ConversationScope, after: number): Promise<number>;
}
export interface DisplayStorageTransaction extends DisplayStorageSnapshot {
  putLease(row: DisplayLeaseRow): Promise<void>;
  removeExpiredLeases(now: number): Promise<void>;
  insertPublication(row: DisplayPublicationRow, expectedSurfaceRevision: number): Promise<boolean>;
  insertAction(row: DisplayActionRow): Promise<void>;
  bindAction(scope: ConversationScope, actionId: string, result: Receipt): Promise<void>;
  compact(): Promise<void>;
  retireLeases(): Promise<void>;
}
