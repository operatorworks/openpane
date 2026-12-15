import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { parseWindowContext, sameScope } from '@openpane/core';
import type { ConversationScope, DisplayPublication, UiProfileIdentity } from '@openpane/core';
import type { UiTransport } from './ui-connection.js';
import { NO_DISPLAY } from './display-client.js';
import type { DisplayView } from './display-client.js';

export const DisplayTransportContext = createContext<UiTransport | null>(null);
const noSubscription = () => () => {};
export function useDisplayScope(scope: ConversationScope | null): void {
  const transport = useContext(DisplayTransportContext);
  useEffect(() => { transport?.selectScope(scope); return () => transport?.selectScope(null); }, [transport, scope?.hostId, scope?.conversationId]);
}
function scopedDisplayView(view: DisplayView, scope: ConversationScope): DisplayView {
  if (view.kind === 'none' || !sameScope(view.scope, scope)) return NO_DISPLAY;
  if (view.publications.some(publication => !sameScope(publication.scope, scope))) {
    return { kind: 'unavailable', scope, publications: [], subscriptionId: null, reason: 'Display scope mismatch' };
  }
  return view;
}
export function useDisplayView(scope: ConversationScope, source?: { readonly owner?: object; readonly explicit?: boolean; readonly readable: boolean; readonly read?: (signal: AbortSignal) => Promise<readonly DisplayPublication[]> }): { readonly view: DisplayView; readonly refresh: () => void; readonly documentIncarnation: string | null; readonly authority: (UiProfileIdentity & { readonly recoveryEpoch: number; readonly requestEpoch: number }) | null } {
  const ambient = useContext(DisplayTransportContext);
  const transport = source?.explicit ? null : ambient;
  const owner = source?.owner ?? source?.read;
  const hasReader = Boolean(source?.read);
  const readable = source?.readable ?? true;
  const reader = useRef(source?.read); reader.current = source?.read;
  const [snapshot, setSnapshot] = useState<{ owner: unknown; view: DisplayView }>({ owner: null, view: NO_DISPLAY });
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const commit = (view: DisplayView) => setSnapshot({ owner, view });
    if (transport) { transport.selectScope(readable ? scope : null); return () => transport.selectScope(null); }
    const read = reader.current;
    if (!readable || !read) { commit(NO_DISPLAY); return; }
    const abort = new AbortController();
    commit({ kind: 'loading', scope, publications: [], subscriptionId: '' });
    void (async () => {
      try {
        const publications = await read(abort.signal);
        if (abort.signal.aborted) return;
        commit(scopedDisplayView({ kind: 'ready', scope, publications, subscriptionId: '' }, scope));
      } catch (error) {
        if (!abort.signal.aborted) commit({ kind: 'unavailable', scope, publications: [], subscriptionId: null, reason: error instanceof Error ? error.message : 'Surface read failed' });
      }
    })();
    return () => abort.abort();
  }, [transport, readable, hasReader, owner, scope.hostId, scope.conversationId, refresh]);
  const subscribe = useMemo(() => transport ? (listener: () => void) => transport.subscribe(listener) : noSubscription, [transport]);
  const live = useSyncExternalStore(subscribe, () => transport?.getSnapshot().displayView ?? NO_DISPLAY, () => NO_DISPLAY);
  const view = !readable ? NO_DISPLAY : transport ? live : snapshot.owner === owner ? snapshot.view : NO_DISPLAY;
  const context = useSyncExternalStore(subscribe, () => transport?.getSnapshot().deliveryContext ?? null, () => null);
  const state = useSyncExternalStore(subscribe, () => transport?.getSnapshot().state ?? null, () => null);
  const window = useMemo(() => context ? parseWindowContext(JSON.parse(context)) : null, [context]);
  return {
    view: scopedDisplayView(view, scope),
    refresh: () => { if (transport) transport.refreshDisplay(); else setRefresh(value => value + 1); },
    authority: state ? { installationId: state.context.revision.installationId, profileId: state.context.revision.profileId, recoveryEpoch: state.context.revision.recoveryEpoch, requestEpoch: state.requestEpoch } : null,
    documentIncarnation: window?.hostId === scope.hostId ? window.documentIncarnation : null,
  };
}
