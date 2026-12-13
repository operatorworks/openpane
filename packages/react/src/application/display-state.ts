import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { parseWindowContext, sameScope } from '@openpane/core';
import type { ConversationScope, DisplayPublication } from '@openpane/core';
import type { UiTransport } from './ui-connection.js';
import { NO_DISPLAY } from './display-client.js';
import type { DisplayView } from './display-client.js';

export const DisplayTransportContext = createContext<UiTransport | null>(null);
const noSubscription = () => () => {};
export function useDisplayScope(scope: ConversationScope | null): void {
  const transport = useContext(DisplayTransportContext);
  useEffect(() => { transport?.selectScope(scope); return () => transport?.selectScope(null); }, [transport, scope?.hostId, scope?.conversationId]);
}
export function useDisplayView(scope: ConversationScope, source?: { readonly readable: boolean; readonly read?: (signal: AbortSignal) => Promise<readonly DisplayPublication[]> }): { readonly view: DisplayView; readonly refresh: () => void; readonly documentIncarnation: string | null } {
  const transport = useContext(DisplayTransportContext);
  const hasReader = Boolean(source?.read);
  const readable = source?.readable ?? true;
  const reader = useRef(source?.read); reader.current = source?.read;
  const [snapshot, setSnapshot] = useState<DisplayView>(NO_DISPLAY);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (transport) { transport.selectScope(readable ? scope : null); return () => transport.selectScope(null); }
    if (!readable || !reader.current) { setSnapshot(NO_DISPLAY); return; }
    const abort = new AbortController();
    setSnapshot({ kind: 'loading', scope, publications: [], subscriptionId: '' });
    void reader.current(abort.signal).then(publications => {
      if (!abort.signal.aborted) setSnapshot({ kind: 'ready', scope, publications, subscriptionId: '' });
    }, error => { if (!abort.signal.aborted) setSnapshot({ kind: 'unavailable', scope, publications: [], subscriptionId: null, reason: error instanceof Error ? error.message : 'Surface read failed' }); });
    return () => abort.abort();
  }, [transport, readable, hasReader, scope.hostId, scope.conversationId, refresh]);
  const subscribe = useMemo(() => transport ? (listener: () => void) => transport.subscribe(listener) : noSubscription, [transport]);
  const live = useSyncExternalStore(subscribe, () => transport?.getSnapshot().displayView ?? NO_DISPLAY, () => NO_DISPLAY);
  const view = !readable ? NO_DISPLAY : transport ? live : snapshot;
  const context = useSyncExternalStore(subscribe, () => transport?.getSnapshot().deliveryContext ?? null, () => null);
  const window = useMemo(() => context ? parseWindowContext(JSON.parse(context)) : null, [context]);
  return {
    view: view.kind !== 'none' && sameScope(view.scope, scope) ? view : NO_DISPLAY,
    refresh: () => { if (transport) transport.refreshDisplay(); else setRefresh(value => value + 1); },
    documentIncarnation: window?.hostId === scope.hostId ? window.documentIncarnation : null,
  };
}
