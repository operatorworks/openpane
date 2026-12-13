import type { EditorBinding } from '@openpane/core';
import type { OwnedViewStorage } from './view-state.js';
import * as carries from './draft-carry.js';
import * as origins from './native-editor-origin.js';
import { BrowserViewStorage } from './browser-storage.js';

/** Structural editor owner: adapters need no BrowserViewStorage subclass. */
export interface WindowViewStorage extends OwnedViewStorage {
  editorBinding(): EditorBinding | null;
  reserveHandoff: BrowserViewStorage['reserveHandoff'];
}
type BrowserFactory = typeof BrowserViewStorage;
export interface WindowStoragePort extends Pick<BrowserFactory, 'readLegacyDraft' | 'bindingForView' | 'locateEditor' | 'prepareCreationDraft' | 'transferClosed' | 'recoverBrowserHandoff' | 'recoverClosed'> {
  open(...args: Parameters<BrowserFactory['open']>): Promise<WindowViewStorage>;
  reopen(...args: Parameters<BrowserFactory['reopen']>): Promise<WindowViewStorage>;
  claimEditor(...args: Parameters<BrowserFactory['claimEditor']>): Promise<WindowViewStorage>;
  reopenForRecovery(...args: Parameters<BrowserFactory['reopenForRecovery']>): Promise<WindowViewStorage | null>;
  readonly session: Pick<Storage, 'getItem'>;
  readonly carries: typeof carries;
  readonly origins: typeof origins;
}
/** IndexedDB reference implementation, supplied by browser/native app entries. */
export const browserWindowStorage: WindowStoragePort = {
  carries, origins,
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
