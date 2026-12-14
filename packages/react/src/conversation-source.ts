import { parseScope, sameScope } from '@openpane/core';
import type { ClientCommand, CommandBody, ConversationPort, ConversationScope, DisplayPublication, Receipt, SubmitResult } from '@openpane/core';
import type { Transcript, TranscriptEvent } from '@openpane/core/conversation';
import type { CancellationSignal, CapabilityResult } from '@openpane/shell';
import { SERVICE_CATALOG_PAGE } from '@openpane/contracts/service';
import type { A2uiActionRequest, A2uiActionResult, AgentDescriptor, ConversationCatalogEntry, CatalogFilter, ServiceConnection } from '@openpane/contracts/service';

/** Identifies the one backend execution lane, before a run exists. RunIdentity
 * continues to carry the backend's full run authority after admission. */
export interface ConversationAuthority { readonly id: string }
export interface ConversationTarget { readonly scope: ConversationScope; readonly authority: ConversationAuthority }
export const CONVERSATION_FEATURES = Object.freeze(['list', 'open', 'observe', 'send', 'decide', 'cancel', 'status', 'displayRead', 'displayAction'] as const);
export type ConversationFeature = typeof CONVERSATION_FEATURES[number];
export type ConversationCapabilities = Readonly<Record<ConversationFeature, CapabilityResult<true>>>;
export class ConversationUnavailable extends Error {
  readonly kind = 'unavailable';
  constructor(readonly feature: ConversationFeature, reason: string) { super(reason); }
}
export interface ConversationSourcePort extends ConversationPort<TranscriptEvent, Transcript> {
  /** Local admission before the one store creates an outbox/capture entry. */
  admit(body: CommandBody): void;
}
export type CommandFor<K extends CommandBody['kind']> = ClientCommand & { readonly body: Extract<CommandBody, { readonly kind: K }> };
export interface ConversationPage { readonly entries: readonly ConversationCatalogEntry[]; readonly after: string | null }
export interface ConversationSession extends ServiceConnection {
  conversation(scope: ConversationScope): ConversationSourcePort;
}
export interface ConversationSource {
  readonly authority: ConversationAuthority;
  readonly capabilities: ConversationCapabilities;
  /** Qualified session for retained image, permission, continuation, search,
   * extension and command recovery operations. Every conversation call takes scope. */
  session(authority: ConversationAuthority): ConversationSession;
  list(target: { readonly hostId: string; readonly authority: ConversationAuthority }, after: string | null, signal: CancellationSignal, filter?: CatalogFilter): Promise<CapabilityResult<ConversationPage>>;
  open(target: ConversationTarget, signal: CancellationSignal): CapabilityResult<ConversationSourcePort>;
  send(target: ConversationTarget, command: CommandFor<'send'>, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  decide(target: ConversationTarget, command: CommandFor<'approve'>, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  cancel(target: ConversationTarget, command: CommandFor<'cancel'>, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  status(target: ConversationTarget, commandId: string, signal: CancellationSignal): Promise<CapabilityResult<Receipt | null>>;
  displayRead(target: ConversationTarget, signal: CancellationSignal): Promise<CapabilityResult<readonly DisplayPublication[]>>;
  displayAction(target: ConversationTarget, action: Omit<A2uiActionRequest, 'scope'>, signal: CancellationSignal): Promise<CapabilityResult<A2uiActionResult>>;
}
export function commandFeature(kind: CommandBody['kind']): 'send' | 'decide' | 'cancel' | null {
  switch (kind) {
    case 'send': return 'send';
    case 'approve': return 'decide';
    case 'cancel': return 'cancel';
    case 'revoke-permission': return null; // Retained permission operation, not an approval.
  }
}

const available = <T>(value: T): CapabilityResult<T> => ({ kind: 'available', value });
function checkSignal(signal: CancellationSignal): void { if (signal.aborted) throw new DOMException('Observation or request cancelled', 'AbortError'); }
/** Adapts an existing service; it never creates a journal or retries a command.
 * Command identity/body come from the existing store and are forwarded intact. */
export function createConversationSource(input: {
  readonly connection: ServiceConnection;
  readonly authority: ConversationAuthority;
  readonly capabilities: ConversationCapabilities;
  readonly readDisplay?: (scope: ConversationScope, signal: CancellationSignal) => Promise<readonly DisplayPublication[]>;
}): ConversationSource {
  const connection = input.connection, readDisplay = input.readDisplay;
  if (!input.authority.id.trim()) throw new Error('Execution authority is required');
  const features = CONVERSATION_FEATURES;
  const capabilities = Object.freeze(Object.fromEntries(features.map(feature => {
    const capability = input.capabilities[feature];
    if (!capability || !['available', 'unsupported', 'denied', 'unavailable'].includes(capability.kind) || (capability.kind === 'available' ? capability.value !== true : !capability.reason?.trim())) throw new Error(`Invalid capability: ${feature}`);
    return [feature, Object.freeze(capability.kind === 'available' ? { kind: capability.kind, value: capability.value } : { kind: capability.kind, reason: capability.reason })];
  }))) as ConversationCapabilities;
  if (capabilities.displayRead.kind === 'available' && !readDisplay) throw new Error('Display reads require a display reader');
  const authority = Object.freeze({ id: input.authority.id });
  const qualify = (agent: AgentDescriptor): AgentDescriptor => ({ ...agent,
    ...(capabilities.open.kind !== 'available' ? { availability: { kind: 'unavailable' as const, reason: capabilities.open.reason } } : {}),
    frontendOffers: capabilities.send.kind === 'available' ? agent.frontendOffers : 'unsupported',
    commands: agent.commands.filter(command => { const feature = commandFeature(command); return feature === null || capabilities[feature].kind === 'available'; }),
  });
  function requireAvailable<T>(feature: ConversationFeature, result: CapabilityResult<T>): T {
    if (result.kind !== 'available') throw new ConversationUnavailable(feature, result.reason);
    return result.value;
  }
  async function catalog(hostId: string | null, after: string | null, limit: number, filter?: CatalogFilter, signal?: CancellationSignal) {
    return enabledAsync('list', async () => {
      const metadata = await connection.metadata();
      if (hostId !== null && metadata.hostId !== hostId) throw new Error('Catalog host mismatch');
      if (signal) checkSignal(signal);
      const entries = await connection.catalog(after, limit, filter);
      if (entries.some(entry => entry.scope.hostId !== metadata.hostId)) throw new Error('Catalog scope mismatch');
      return entries;
    });
  }
  const session: ConversationSession = {
    conversationOutputs: scope => connection.conversationOutputs(scope),
    readOutput: (scope, id) => connection.readOutput(scope, id),
    frontendBinding: input => connection.frontendBinding(input),
    uploadImage: input => connection.uploadImage(input),
    readImage: (scope, id) => connection.readImage(scope, id),
    async metadata() { const metadata = await connection.metadata(); return { ...metadata, agents: metadata.agents.map(qualify) }; },
    async catalog(after = null, limit = SERVICE_CATALOG_PAGE, filter) { return requireAvailable('list', await catalog(null, after, limit, filter)); },
    async search(query, after) { return requireAvailable('list', await enabledAsync('list', () => connection.search(query, after))); },
    async create(scope, agent) { return requireAvailable('open', await enabledAsync('open', () => connection.create(scope, agent))); },
    conversationPermissions: scope => connection.conversationPermissions(scope),
    providerObservation: input => connection.providerObservation(input),
    continuation: input => connection.continuation(input),
    abandon: (scope, id) => connection.abandon(scope, id),
    extensionCall: request => connection.extensionCall(request),
    async reconcile(scope, id) {
      const captured = Object.freeze(parseScope(scope));
      return requireAvailable('status', await enabledAsync('status', async () => validateReceipt(await connection.reconcile(captured, id), captured, id)));
    },
    async conversationAgent(scope) { const agent = await connection.conversationAgent(scope); return agent ? qualify(agent) : null; },
    conversation(scope) { return requireAvailable('open', open({ scope, authority }, new AbortController().signal)); },
    async a2uiAction(action) { return requireAvailable('displayAction', await displayAction({ scope: action.scope, authority }, action, new AbortController().signal)); },
  };
  function checkAuthority(expected: ConversationAuthority): void {
    if (expected.id !== authority.id) throw new Error('Conversation execution authority mismatch');
  }
  function check(target: ConversationTarget, signal: CancellationSignal): void {
    checkAuthority(target.authority); parseScope(target.scope); checkSignal(signal);
  }
  function enabled<T>(feature: ConversationFeature, operation: () => T): CapabilityResult<T> {
    const capability = capabilities[feature];
    return capability.kind === 'available' ? available(operation()) : capability;
  }
  async function enabledAsync<T>(feature: ConversationFeature, operation: () => Promise<T>): Promise<CapabilityResult<T>> {
    const capability = capabilities[feature];
    return capability.kind === 'available' ? available(await operation()) : capability;
  }
  function open(target: ConversationTarget, signal: CancellationSignal): CapabilityResult<ConversationSourcePort> {
    check(target, signal);
    return enabled('open', () => {
      const scope = Object.freeze(parseScope(target.scope));
      const port = connection.conversation(scope);
      if (!sameScope(port.scope, scope)) throw new Error('Conversation port scope mismatch');
      return {
        scope,
        admit,
        submit: async command => {
          if (!sameScope(command.scope, scope)) throw new Error('Command scope mismatch');
          admit(command.body);
          const result = await port.submit(command);
          if (result.kind === 'receipt') validateReceipt(result.receipt, scope, command.clientCommandId);
          return result;
        },
        receipt: async id => { const capability = capabilities.status; if (capability.kind !== 'available') throw new ConversationUnavailable('status', capability.reason); return validateReceipt(await port.receipt(id), scope, id); },
        watch: (request, receive) => {
          checkSignal(signal);
          const capability = capabilities.observe;
          if (capability.kind !== 'available') throw new ConversationUnavailable('observe', capability.reason);
          let closed = false;
          const feed = port.watch(request, item => closed || signal.aborted ? Promise.resolve() : receive(item));
          const close = () => {
            if (closed) return;
            closed = true; signal.removeEventListener('abort', close); feed.close();
          };
          signal.addEventListener('abort', close, { once: true });
          if (signal.aborted) close();
          void feed.ended.then(() => signal.removeEventListener('abort', close), () => signal.removeEventListener('abort', close));
          return { ended: feed.ended, close };
        },
      };
    });
  }
  function validateReceipt(receipt: Receipt | null, scope: ConversationScope, id: string): Receipt | null {
    if (receipt && (!sameScope(receipt.scope, scope) || receipt.clientCommandId !== id)) throw new Error('Receipt identity mismatch');
    return receipt;
  }
  function admit(body: CommandBody): void {
    const feature = commandFeature(body.kind);
    if (!feature) return;
    const capability = capabilities[feature];
    if (capability.kind !== 'available') throw new ConversationUnavailable(feature, capability.reason);
  }
  function wait<T>(signal: CancellationSignal, operation: () => Promise<T>): Promise<T> {
    checkSignal(signal);
    return new Promise((resolve, reject) => {
      const abort = () => reject(new DOMException('Request cancelled', 'AbortError'));
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) { abort(); signal.removeEventListener('abort', abort); return; }
      let pending: Promise<T>;
      try { pending = operation(); }
      catch (error) { signal.removeEventListener('abort', abort); reject(error); return; }
      Promise.resolve(pending).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }
  async function submit(feature: 'send' | 'decide' | 'cancel', target: ConversationTarget, command: ClientCommand, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>> {
    check(target, signal);
    if (!sameScope(target.scope, command.scope)) throw new Error('Command scope mismatch');
    const expected = commandFeature(command.body.kind);
    if (feature !== expected) throw new Error('Command operation mismatch');
    const capability = capabilities[feature];
    if (capability.kind !== 'available') return capability;
    const opened = open(target, signal);
    if (opened.kind !== 'available') return opened;
    checkSignal(signal);
    // Once dispatched, cancellation cannot hide the admitted command outcome.
    return available(await opened.value.submit(command));
  }
  async function status(target: ConversationTarget, id: string, signal: CancellationSignal): Promise<CapabilityResult<Receipt | null>> {
    check(target, signal); const scope = Object.freeze(parseScope(target.scope));
    const capability = capabilities.status;
    if (capability.kind !== 'available') return capability;
    const opened = open({ scope, authority }, signal);
    if (opened.kind !== 'available') return opened;
    return available(await wait(signal, () => opened.value.receipt(id)));
  }
  async function displayAction(target: ConversationTarget, action: Omit<A2uiActionRequest, 'scope'>, signal: CancellationSignal): Promise<CapabilityResult<A2uiActionResult>> {
    check(target, signal); const request = { ...action, scope: Object.freeze(parseScope(target.scope)) };
    return enabledAsync('displayAction', () => wait(signal, () => connection.a2uiAction(request)));
  }
  return {
    authority, capabilities,
    session(expected) { checkAuthority(expected); return session; },
    async list(target, after, signal, filter) {
      checkAuthority(target.authority); checkSignal(signal);
      if (typeof target.hostId !== 'string' || !target.hostId.trim()) throw new Error('Catalog host identity is required');
      const listed = await wait(signal, () => catalog(target.hostId, after, SERVICE_CATALOG_PAGE, filter, signal));
      if (listed.kind !== 'available') return listed;
      const entries = listed.value;
      return available({ entries, after: entries.length === SERVICE_CATALOG_PAGE ? entries.at(-1)?.scope.conversationId ?? null : null });
    },
    open,
    send: (target, command, signal) => submit('send', target, command, signal),
    decide: (target, command, signal) => submit('decide', target, command, signal),
    cancel: (target, command, signal) => submit('cancel', target, command, signal),
    status,
    async displayRead(target, signal) {
      check(target, signal);
      const scope = Object.freeze(parseScope(target.scope));
      return enabledAsync('displayRead', () => wait(signal, async () => {
        const publications = await readDisplay!(scope, signal);
        if (publications.some(publication => !sameScope(publication.scope, scope))) throw new Error('Display scope mismatch');
        return publications;
      }));
    },
    displayAction,
  };
}
