import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { parseWindowContext, sameScope } from '@openpane/contracts';
import type { ConversationScope } from '@openpane/contracts';
import type { UiTransport } from './ui-connection.js';
import { NO_DISPLAY } from './display-client.js';
import type { DisplayView } from './display-client.js';

export const DisplayTransportContext = createContext<UiTransport | null>(null);
const noSubscription = () => () => {};
export function useDisplayScope(scope: ConversationScope | null): void {
  const transport = useContext(DisplayTransportContext);
  useEffect(() => { transport?.selectScope(scope); return () => transport?.selectScope(null); }, [transport, scope?.hostId, scope?.conversationId]);
}
export function useDisplayView(scope: ConversationScope): { readonly view: DisplayView; readonly refresh: () => void; readonly documentIncarnation: string | null } {
  const transport = useContext(DisplayTransportContext);
  const subscribe = transport?.subscribe ?? noSubscription;
  const view = useSyncExternalStore(subscribe, () => transport?.getSnapshot().displayView ?? NO_DISPLAY, () => NO_DISPLAY);
  const context = useSyncExternalStore(subscribe, () => transport?.getSnapshot().deliveryContext ?? null, () => null);
  const window = useMemo(() => context ? parseWindowContext(JSON.parse(context)) : null, [context]);
  return {
    view: view.kind !== 'none' && sameScope(view.scope, scope) ? view : NO_DISPLAY,
    refresh: () => transport?.refreshDisplay(),
    documentIncarnation: window?.hostId === scope.hostId ? window.documentIncarnation : null,
  };
}
