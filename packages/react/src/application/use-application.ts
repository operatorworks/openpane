import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ApplicationController, ApplicationSnapshot } from './application-controller.js';

export function useApplication(supplied: ApplicationController, managedLifecycle = false): { readonly controller: ApplicationController; readonly snapshot: ApplicationSnapshot } {
  const [controller] = useState(() => { if (!supplied) throw new Error('An application controller is required'); return supplied; });
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => {
    if (managedLifecycle) return;
    void controller.start();
    const close = () => { void controller.dispose(); };
    const resume = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', resume);
    return () => { close(); window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', resume); };
  }, [controller, managedLifecycle]);
  return { controller, snapshot };
}
