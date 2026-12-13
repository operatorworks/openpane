import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { ApplicationController, ApplicationSnapshot } from './application-controller.js';

export function useApplication(supplied: ApplicationController, managedLifecycle = false, onReload?: (() => void) | undefined): { readonly controller: ApplicationController; readonly snapshot: ApplicationSnapshot } {
  if (!supplied) throw new Error('An application controller is required');
  const controller = supplied;
  const reload = useRef(onReload);
  useLayoutEffect(() => { reload.current = onReload; }, [onReload]);
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => {
    if (managedLifecycle) return;
    owners.set(controller, (owners.get(controller) ?? 0) + 1);
    void controller.start();
    const close = () => { void controller.dispose(); };
    const resume = (event: PageTransitionEvent) => { if (event.persisted) reload.current?.(); };
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', resume);
      const remaining = (owners.get(controller) ?? 1) - 1;
      if (remaining) owners.set(controller, remaining); else owners.delete(controller);
      queueMicrotask(() => { if (!owners.has(controller)) close(); });
    };
  }, [controller, managedLifecycle]);
  return { controller, snapshot };
}

const owners = new WeakMap<ApplicationController, number>();
