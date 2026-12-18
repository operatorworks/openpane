import { parseShellUiContext, type ShellContextVerifier } from '@openpane/shell';
import { localUiVerification } from './ui-verification.js';
import { createConversationSource, type ConversationSource, type ConversationCapabilities } from '@openpane/react/source';
import { DisplayClient } from '@openpane/react/application/display-client';
import { parseDisplayReply } from '@openpane/core';
import type { ConversationScope, DisplayPublication } from '@openpane/core';
import { requestLocalUi } from './ui-request.js';
import type { ServiceConnection } from '@openpane/contracts/service';
const capabilities: ConversationCapabilities = {
  list: { kind: 'available', value: true }, open: { kind: 'available', value: true }, observe: { kind: 'available', value: true },
  send: { kind: 'available', value: true }, decide: { kind: 'available', value: true }, cancel: { kind: 'available', value: true },
  status: { kind: 'available', value: true }, displayRead: { kind: 'available', value: true },
  displayAction: { kind: 'available', value: true },
};
export function localConversationSource(connection: ServiceConnection, requestUi: typeof requestLocalUi | null = requestLocalUi, verification: () => Promise<ShellContextVerifier> = localUiVerification): ConversationSource {
  return createConversationSource({ connection, ...(requestUi ? { readDisplay: (scope, signal) => { const abort = new AbortController(); const cancel = () => abort.abort(); signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) cancel(); return readDisplay(requestUi, scope, abort.signal, verification).finally(() => signal.removeEventListener('abort', cancel)); } } : {}), authority: { id: crypto.randomUUID() }, capabilities: { ...capabilities, displayRead: requestUi ? capabilities.displayRead : { kind: 'unsupported', reason: 'Display snapshots are unavailable through this native connection' } } });
}

async function readDisplay(requestUi: typeof requestLocalUi, scope: ConversationScope, signal: AbortSignal, verification: () => Promise<ShellContextVerifier>): Promise<readonly DisplayPublication[]> {
  const context = parseShellUiContext(await requestUi({ op: 'context' }, signal), await verification());
  if (context.hostId !== scope.hostId) throw new Error('Display source host mismatch');
  const client = new DisplayClient(); client.profile(context.profileId, context.hostId, context.context.revision.recoveryEpoch); client.select(scope);
  for (let page = 0; page < 128; page++) {
    signal.throwIfAborted();
    const subscription = client.subscription();
    if (!subscription) throw new Error('Display subscription is unavailable');
    const raw = await requestUi({ op: 'display-list', authority: context.context, subscription }, signal);
    const decoded = parseDisplayReply({ kind: 'page', page: raw }, subscription);
    const accepted = client.accept(decoded);
    const view = client.getSnapshot();
    if (view.kind === 'unavailable') throw new Error(view.reason);
    if (view.kind === 'ready') return view.publications;
    if (!accepted) throw new Error('Display reply identity mismatch');
  }
  throw new Error('Display snapshot exceeds the read bound');
}
