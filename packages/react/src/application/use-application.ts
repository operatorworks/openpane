import { useCallback, useSyncExternalStore } from 'react';
import { useOwnedLifetime } from './use-owned-lifetime.js';
import type { ApplicationController, ApplicationSnapshot } from './application-controller.js';

export function useApplication(controller: ApplicationController, managedLifecycle = false, onReload?: (() => void) | undefined): { readonly controller: ApplicationController; readonly snapshot: ApplicationSnapshot } {
  const subscribe = useCallback((listener: () => void) => controller.subscribe(listener), [controller]);
  const getSnapshot = useCallback(() => controller.getSnapshot(), [controller]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useOwnedLifetime(controller, { start: () => { void controller.start(); }, close: () => { void controller.dispose(); }, reload: onReload }, !managedLifecycle);
  return { controller, snapshot };
}
