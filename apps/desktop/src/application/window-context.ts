import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { parseDesktopWindowContext } from '@openpane/react/application/window-context';
import type { DesktopWindowContext } from '@openpane/react/application/window-context';
export async function loadWindowContext(): Promise<DesktopWindowContext> {
  if (!isTauri()) return { role: 'browser', capability: 'inline' };
  const value: unknown = await invoke('desktop_window', { command: { kind: 'context', nonce: crypto.randomUUID() } });
  return parseDesktopWindowContext(value);
}
export class DesktopWindowPort {
  constructor(readonly context: Exclude<DesktopWindowContext, { readonly role: 'browser' }>) {}
  request = (command: object): Promise<unknown> => invoke('desktop_window', { command: { ...command, incarnation: this.context.documentIncarnation } });
  listen = (event: 'openpane-ui-wakeup' | 'openpane-ui-cache' | 'openpane-placement-intent' | 'openpane-close-requested', handler: () => void): Promise<() => void> => listen(event, handler, { target: { kind: 'WebviewWindow', label: this.context.label } });
}
