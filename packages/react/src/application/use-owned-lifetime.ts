import { useEffect, useLayoutEffect, useRef } from 'react';

const owners = new WeakMap<object, number>();
/** Effect replay shares an owner; a real detach closes it after replay can retain it. */
export function useOwnedLifetime(owner: object, callbacks: { start(): void; close(): void; reload?: (() => void) | undefined }, enabled = true): void {
  const current = useRef(callbacks);
  useLayoutEffect(() => { current.current = callbacks; });
  useEffect(() => {
    if (!enabled) return;
    owners.set(owner, (owners.get(owner) ?? 0) + 1);
    const attached = current.current;
    attached.start();
    const close = () => attached.close();
    const hide = (event: PageTransitionEvent) => { if (!event.persisted || current.current.reload) close(); };
    const resume = (event: PageTransitionEvent) => { if (event.persisted) current.current.reload?.(); };
    window.addEventListener('pagehide', hide); window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', hide); window.removeEventListener('pageshow', resume);
      const remaining = (owners.get(owner) ?? 1) - 1;
      if (remaining) owners.set(owner, remaining); else owners.delete(owner);
      // Capture the detached owner's callback before a replacement render updates the ref.
      const detachedClose = attached.close;
      queueMicrotask(() => { if (!owners.has(owner)) detachedClose(); });
    };
  }, [owner, enabled]);
}
