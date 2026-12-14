import { useCallback, useSyncExternalStore } from 'react';
import type { ClientView, ConversationStore } from './types.js';

export function useConversation<P>(store: ConversationStore<P>): ClientView<P> {
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const getSnapshot = useCallback(() => store.getSnapshot(), [store]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
