import type { ApplyReceipt, ExperienceBundle, UiOperationIdentity, UiProfileIdentity, WindowContext, DisplaySubscription } from '@openpane/core';
import type { ShellContext, ShellReleaseV1, ShellResource } from '@openpane/shell';
import type { ShellOperationResult } from './contracts.js';
import type { DisplayStorageTransaction, DisplayStorageSnapshot } from './display/storage.js';

export interface ShellProfileRow {
  readonly version: 2;
  readonly profile: UiProfileIdentity;
  readonly context: ShellContext;
  readonly requestEpoch: number;
  readonly builtinRecoveryGeneration: number;
  readonly compaction: { readonly fromEpoch: number; readonly toEpoch: number; readonly abandonWaits: boolean } | null;
  readonly retentionFloor: number;
  readonly previousHealthy: { readonly shellArtifactHash: string; readonly experienceHash: string | null };
  readonly healthy: { readonly shellArtifactHash: string; readonly experienceHash: string | null };
  readonly fault?: string | null;
  readonly completedRecovery: { readonly restoreId: string; readonly targetSnapshotDigest: string } | null;
}
export interface ShellContentRow {
  readonly hash: string;
  /** Verified release retained with its artifact for source-independent rollback. */
  readonly release?: ShellReleaseV1;
  readonly kind: 'executable' | 'experience';
  readonly bytes: Uint8Array;
  readonly dependencies: readonly string[];
  readonly createdAt: number;
}
export interface ShellOperationRow {
  readonly identity: UiOperationIdentity;
  readonly kind: 'select' | 'refresh' | 'restoreBuiltin' | 'prune' | 'action' | 'reset';
  readonly requestEpoch: number;
  readonly requestDigest: string;
  readonly result: ShellOperationResult;
  /** Reserved before admission; subsequent delivery updates cannot consume new capacity. */
  readonly reservedBytes: number;
}
export interface ShellDeliveryRow {
  readonly recoveryEpoch: number;
  readonly generation: number;
  readonly operationId: string;
  readonly slotId: string;
  readonly participant: ApplyReceipt['participants'][number];
  readonly paint: { readonly documentId: string; readonly incarnation: string; readonly context: ShellContext } | null;
}
export interface ShellPresenceRow {
  readonly recoveryEpoch: number;
  readonly documentId: string;
  readonly incarnation: string;
  readonly processId: string;
  readonly context: WindowContext;
  readonly display: DisplaySubscription | null;
  readonly visible: boolean;
  readonly nativePlacement: boolean;
  readonly presenceSequence: number;
  readonly seenAt: number;
  readonly painted: ShellContext | null;
}
export interface ShellPinRow {
  readonly owner: string;
  readonly hash: string;
  readonly kind: 'cached' | 'pending' | 'staging';
  readonly recoveryEpoch: number;
  readonly generation: number;
  readonly dependencies: readonly string[];
  readonly seenAt: number;
}
export interface ShellOutboxRow {
  readonly recoveryEpoch: number;
  readonly position: number;
  readonly kind: 'change' | 'reset';
  readonly context: ShellContext;
}
export type ShellProfileFence = { readonly recoveryEpoch: number; readonly sequence: number; readonly deliveryGeneration: number };
export interface ShellSnapshot {
  readonly profile: { get(): Promise<ShellProfileRow | null> };
  /** get throws ShellContentDamaged for malformed rows, never for I/O or admission
   * failures. listUnreferenced may enumerate damage by its independent key with
   * empty metadata so unprotected damage can be removed. */
  readonly content: { usage(): Promise<{ readonly entries: number; readonly bytes: number; readonly experiences: number }>; get(hash: string): Promise<ShellContentRow | null>; listUnreferenced(protectedHashes: readonly string[], limit: number): Promise<readonly ShellContentRow[]> };
  readonly operations: { list(recoveryEpoch: number, limit: number): Promise<readonly ShellOperationRow[]>; usage(): Promise<{ readonly entries: number; readonly bytes: number }>; get(recoveryEpoch: number, operationId: string): Promise<ShellOperationRow | null> };
  readonly deliveries: { list(recoveryEpoch: number, generation: number): Promise<readonly ShellDeliveryRow[]> };
  readonly presence: { highest(brokerInstance: string, label: string): Promise<number | null>; get(documentId: string): Promise<ShellPresenceRow | null>; list(limit: number): Promise<readonly ShellPresenceRow[]> };
  readonly pins: { list(limit: number): Promise<readonly ShellPinRow[]> };
  readonly outbox: { readAfter(recoveryEpoch: number, position: number, limit: number): Promise<readonly ShellOutboxRow[]> };
  readonly display: DisplayStorageSnapshot;
}
export interface ShellTransaction {
  readonly profile: ShellSnapshot['profile'] & { compareAndSet(expected: ShellProfileFence | null, next: ShellProfileRow): Promise<boolean> };
  readonly content: ShellSnapshot['content'] & { putVerified(row: ShellContentRow): Promise<void>; remove(hash: string): Promise<void> };
  readonly operations: ShellSnapshot['operations'] & {
    insert(row: ShellOperationRow): Promise<void>;
    updateDelivery(recoveryEpoch: number, operationId: string, result: ShellOperationResult): Promise<void>;
    remove(recoveryEpoch: number, operationId: string): Promise<void>;
    retireOrdinary(requestEpoch: number): Promise<void>;
  };
  readonly deliveries: ShellSnapshot['deliveries'] & { remove(recoveryEpoch: number, generation: number, slotId: string): Promise<void>; put(row: ShellDeliveryRow): Promise<void>; supersede(recoveryEpoch: number, generation: number): Promise<void>; retire(recoveryEpoch: number): Promise<void> };
  readonly presence: ShellSnapshot['presence'] & { recordHighest(brokerInstance: string, label: string, sequence: number): Promise<void>; put(row: ShellPresenceRow): Promise<void>; depart(documentId: string, incarnation: string): Promise<void> };
  readonly pins: ShellSnapshot['pins'] & { put(row: ShellPinRow): Promise<void>; release(owner: string, hash: string): Promise<void> };
  readonly outbox: ShellSnapshot['outbox'] & { append(row: ShellOutboxRow): Promise<void>; compact(recoveryEpoch: number, floor: number): Promise<void> };
  readonly display: DisplayStorageTransaction;
}
/** A transaction is profile-scoped and invalid after its callback settles.
 * All reads and writes use the same adapter queue; no callback retry is implicit.
 */
export interface ShellStore {
  transaction<T>(profile: UiProfileIdentity, run: (tx: ShellTransaction) => Promise<T>): Promise<T>;
  readSnapshot<T>(profile: UiProfileIdentity, run: (snapshot: ShellSnapshot) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export interface ShellVerifiedCandidate {
  readonly release: ShellReleaseV1;
  readonly resources: readonly ShellResource[];
  readonly shellArtifactHash: string;
  readonly experienceHash: string | null;
  readonly contents: readonly ShellContentRow[];
  readonly experience: ExperienceBundle | null;
}
