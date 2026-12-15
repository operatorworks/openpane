import type { ClientCommand, ConversationScope, DisplayPublication, DisplayReceipt, Receipt } from '@openpane/core';

export interface DisplayPublicationRow { readonly publication: DisplayPublication; readonly inputDigest: string; readonly live: boolean; readonly bytes: number }
export interface DisplayActionRow {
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
export interface DisplayStorageSnapshot {
  head(): Promise<number>;
  usage(scope: ConversationScope): Promise<{ readonly live: number; readonly total: number }>;
  metadataUsage(): Promise<{ readonly entries: number; readonly bytes: number; readonly historyBytes: number; readonly tombstoneBytes: number }>;
  receipt(scope: ConversationScope, id: string): Promise<{ readonly receipt: DisplayReceipt; readonly inputDigest: string } | null>;
  latest(scope: ConversationScope, surfaceId: string): Promise<DisplayPublicationRow | null>;
  publication(scope: ConversationScope, sequence: number): Promise<DisplayPublicationRow | null>;
  after(scope: ConversationScope, sequence: number, limit: number): Promise<readonly DisplayPublicationRow[]>;
  snapshot(scope: ConversationScope, highWater: number, after: number, limit: number): Promise<readonly DisplayPublicationRow[]>;
  action(scope: ConversationScope, actionId: string): Promise<DisplayActionRow | null>;
  controlAction(scope: ConversationScope, surfaceId: string, componentId: string, revision: number): Promise<DisplayActionRow | null>;
  actionCount(scope: ConversationScope, after: number): Promise<number>;
}
export interface DisplayStorageTransaction extends DisplayStorageSnapshot {
  insertPublication(row: DisplayPublicationRow, expectedSurfaceRevision: number): Promise<boolean>;
  insertAction(row: DisplayActionRow): Promise<void>;
  bindAction(scope: ConversationScope, actionId: string, result: Receipt): Promise<void>;
  compact(): Promise<void>;
  retireLeases(): Promise<void>;
}
