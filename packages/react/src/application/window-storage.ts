import type { EditorBinding } from '@openpane/core';
import type { OwnedViewStorage } from './view-state.js';
import * as carries from './draft-carry.js';
import * as origins from './native-editor-origin.js';
import { BrowserViewStorage } from './browser-storage.js';

import type { SavedDraftRecovery, ViewReopenOptions } from './view-state.js';
import type { ConversationScope } from '@openpane/core';
import type { EditorClaim, EditorRecoveryGrant, HandoffPlan } from './editor-bindings.js';
import type { DraftCarry } from './draft-carry-records.js';
import type { EditingBinding, NativeEditorOrigin } from './native-editor-origin-records.js';

/** Opaque adapter token. A non-null next token differs from the input token. */
export type CarryCursor = string;
/** Structural editor owner: adapters need no BrowserViewStorage subclass.
 * drafts().commit must atomically apply a DraftTransfer and mark its matching
 * carry applied; a successful draft write alone is not a successful transfer. */
export interface WindowViewStorage extends OwnedViewStorage {
  editorBinding(): EditorBinding | null;
  reserveHandoff(plan: HandoffPlan): Promise<EditorBinding>;
}
export interface WindowStoragePort {
  readLegacyDraft(viewId: string, hostId: string, selectedScope?: ConversationScope): Promise<SavedDraftRecovery | null>;
  bindingForView(viewId: string): Promise<EditorBinding | null>;
  locateEditor(scope: ConversationScope, preferredViewId?: string): Promise<{ readonly binding: EditorBinding | null; readonly legacyViewIds: readonly string[] }>;
  prepareCreationDraft(target: { readonly scope: ConversationScope; readonly viewId: string; readonly label: string; readonly transitionId: string; readonly agentId: string }, text: string, assertCurrent?: () => void): Promise<void>;
  transferClosed(plan: HandoffPlan): Promise<EditorBinding>;
  recoverBrowserHandoff(binding: Extract<EditorBinding, { readonly kind: 'handoff-reserved' }>, label: string): Promise<EditorBinding>;
  recoverClosed(grant: EditorRecoveryGrant): Promise<EditorBinding>;
  open(onFailure: (error: unknown) => void, sessionKey?: string): Promise<WindowViewStorage>;
  reopen(viewId: string, onFailure: (error: unknown) => void, options?: ViewReopenOptions): Promise<WindowViewStorage>;
  claimEditor(claim: EditorClaim, onFailure: (error: unknown) => void): Promise<WindowViewStorage>;
  reopenForRecovery(viewId: string, onFailure: (error: unknown) => void): Promise<WindowViewStorage | null>;
  readonly session: { getItem(key: string): string | null };
  readonly carries: {
    keptDraft(source: ConversationScope, target: ConversationScope): Promise<boolean>;
    sourceCarries(scope: ConversationScope): Promise<readonly DraftCarry[]>;
    targetCarries(scope: ConversationScope): Promise<readonly DraftCarry[]>;
    hostCarries(hostId: string, after?: CarryCursor | null): Promise<{ readonly carries: readonly DraftCarry[]; readonly after: CarryCursor | null; readonly unreadable: number }>;
    bindDraftCarry(source: ConversationScope, requestId: string, target: ConversationScope): Promise<void>;
    offerDraftCarry(input: { readonly source: ConversationScope; readonly sourceViewId: string; readonly requestId: string; readonly writerGeneration: number; readonly emptyOnly?: true; readonly expected: { readonly text: string; readonly revision: number } }): Promise<void>;
    refuseDraftCarry(carry: DraftCarry, options?: { readonly unboundOnly?: boolean }): Promise<void>;
    retryDraftCarry(source: ConversationScope, requestId: string, sourceViewId: string, writerGeneration: number): Promise<void>;
    cancelDraftCarry(carry: Pick<DraftCarry, 'source' | 'requestId'>): Promise<boolean>;
    removeRetainedCarry(carry: DraftCarry): Promise<void>;
    pruneDraftCarryHistory(epoch: number, pendingRequestIds?: readonly string[]): Promise<number>;
  };
  readonly origins: {
    nativeEditorOrigin(binding: EditorBinding): Promise<NativeEditorOrigin | null>;
    recordNativeEditorOrigin(binding: EditingBinding, label: string): Promise<void>;
  };
}
// JSON alone loses Date/binary IDB key identity at damaged-row page boundaries.
function encodeCarryKey(key: IDBValidKey): unknown {
  if (typeof key === 'number' && !Number.isFinite(key)) return { infinity: key > 0 ? 1 : -1 };
  if (key instanceof Date) return { date: key.getTime() };
  if (key instanceof ArrayBuffer || ArrayBuffer.isView(key)) {
    const bytes = key instanceof ArrayBuffer ? new Uint8Array(key) : new Uint8Array(key.buffer, key.byteOffset, key.byteLength);
    return { binary: [...bytes] };
  }
  return Array.isArray(key) ? key.map(encodeCarryKey) : key;
}
function decodeCarryKey(value: unknown): IDBValidKey {
  if (typeof value === 'string' || typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(decodeCarryKey);
  if (value && typeof value === 'object') {
    if ('infinity' in value && (value.infinity === 1 || value.infinity === -1)) return value.infinity * Infinity;
    if ('date' in value && typeof value.date === 'number' && Number.isFinite(value.date)) return new Date(value.date);
    if ('binary' in value && Array.isArray(value.binary) && value.binary.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) return new Uint8Array(value.binary).buffer;
  }
  throw new Error('Invalid carry cursor');
}
/** IndexedDB reference implementation, supplied by browser/native app entries. */
export const browserWindowStorage: WindowStoragePort = {
  carries: { ...carries, async hostCarries(hostId, after = null) {
    const key = after === null ? null : decodeCarryKey(JSON.parse(after));
    const page = await carries.hostCarries(hostId, key);
    return { ...page, after: page.after === null ? null : JSON.stringify(encodeCarryKey(page.after)) };
  } }, origins,
  open: (...args) => BrowserViewStorage.open(...args),
  reopen: (...args) => BrowserViewStorage.reopen(...args),
  claimEditor: (...args) => BrowserViewStorage.claimEditor(...args),
  reopenForRecovery: (...args) => BrowserViewStorage.reopenForRecovery(...args),
  readLegacyDraft: (...args) => BrowserViewStorage.readLegacyDraft(...args),
  bindingForView: (...args) => BrowserViewStorage.bindingForView(...args),
  locateEditor: (...args) => BrowserViewStorage.locateEditor(...args),
  prepareCreationDraft: (...args) => BrowserViewStorage.prepareCreationDraft(...args),
  transferClosed: (...args) => BrowserViewStorage.transferClosed(...args),
  recoverBrowserHandoff: (...args) => BrowserViewStorage.recoverBrowserHandoff(...args),
  recoverClosed: (...args) => BrowserViewStorage.recoverClosed(...args),
  session: { getItem: key => sessionStorage.getItem(key) },
};
export function isWindowViewStorage(storage: OwnedViewStorage): storage is WindowViewStorage {
  return 'editorBinding' in storage && typeof storage.editorBinding === 'function'
    && 'reserveHandoff' in storage && typeof storage.reserveHandoff === 'function';
}
