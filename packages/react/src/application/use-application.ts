import { useSyncExternalStore } from 'react';
import { useOwnedLifetime } from './use-owned-lifetime.js';
import type { ApplicationController, ApplicationSnapshot } from './application-controller.js';

export function useApplication(controller: ApplicationController, managedLifecycle = false, onReload?: (() => void) | undefined): { readonly controller: ApplicationController; readonly snapshot: ApplicationSnapshot } {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useOwnedLifetime(controller, { start: () => { void controller.start(); }, close: () => { void controller.dispose(); }, reload: onReload }, !managedLifecycle);
  return { controller, snapshot };
}

