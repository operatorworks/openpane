import { canonicalJson, parseScope, sameScope } from '@openpane/core';
import type { ClientCommand, CommandBody, ConversationPort, ConversationScope, DisplayPublication, Receipt, SubmitResult } from '@openpane/core';
import type { Transcript, TranscriptEvent } from '@openpane/core/conversation';
import type { CancellationSignal, CapabilityResult } from '@openpane/shell';
import { SERVICE_CATALOG_PAGE } from '@openpane/contracts/service';
import type { A2uiActionRequest, A2uiActionResult, AgentDescriptor, ConversationCatalogEntry, ServiceConnection } from '@openpane/contracts/service';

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
export interface ConversationSource {
  readonly authority: ConversationAuthority;
  readonly capabilities: ConversationCapabilities;
  /** Qualified session for retained image, permission, continuation, search,
   * extension and command recovery operations. Every conversation call takes scope. */
  session(authority: ConversationAuthority): ServiceConnection;
  list(target: { readonly hostId: string; readonly authority: ConversationAuthority }, after: string | null, signal: CancellationSignal): Promise<CapabilityResult<readonly ConversationCatalogEntry[]>>;
  open(target: ConversationTarget, signal: CancellationSignal): CapabilityResult<ConversationSourcePort>;
  send(target: ConversationTarget, command: ClientCommand, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  decide(target: ConversationTarget, command: ClientCommand, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  cancel(target: ConversationTarget, command: ClientCommand, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>>;
  status(target: ConversationTarget, commandId: string, signal: CancellationSignal): Promise<CapabilityResult<Receipt | null>>;
  displayRead(target: ConversationTarget, signal: CancellationSignal): Promise<CapabilityResult<readonly DisplayPublication[]>>;
  displayAction(target: ConversationTarget, action: Omit<A2uiActionRequest, 'scope'>, signal: CancellationSignal): Promise<CapabilityResult<A2uiActionResult>>;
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
    return [feature, Object.freeze({ ...capability })];
  }))) as ConversationCapabilities;
  if (capabilities.displayRead.kind === 'available' && !readDisplay) throw new Error('Display reads require a display reader');
  const authority = Object.freeze({ ...input.authority });
  const qualify = (agent: AgentDescriptor): AgentDescriptor => ({ ...agent,
    ...(capabilities.open.kind !== 'available' ? { availability: { kind: 'unavailable' as const, reason: capabilities.open.reason } } : {}),
    frontendOffers: capabilities.send.kind === 'available' ? agent.frontendOffers : 'unsupported',
    commands: agent.commands.filter(command => capabilities[command === 'approve' ? 'decide' : command].kind === 'available'),
  });
  let sessionHost: string | null = null;
  const overrides: Partial<ServiceConnection> = {
    async metadata() { const metadata = await connection.metadata(); sessionHost = metadata.hostId; return { ...metadata, agents: metadata.agents.map(qualify) }; },
    async catalog(after, limit, filter) {
      const result = await enabledAsync('list', async () => {
        const hostId = sessionHost ?? (await connection.metadata()).hostId;
        const entries = await connection.catalog(after, limit, filter);
        if (entries.some(entry => entry.scope.hostId !== hostId)) throw new Error('Catalog scope mismatch');
        return entries;
      });
      if (result.kind !== 'available') throw new ConversationUnavailable('list', result.reason);
      return result.value;
    },
    async reconcile(scope, id) {
      const result = await enabledAsync('status', () => connection.reconcile(Object.freeze(parseScope(scope)), id));
      if (result.kind !== 'available') throw new ConversationUnavailable('status', result.reason);
      return result.value;
    },
    async conversationAgent(scope) { const agent = await connection.conversationAgent(scope); return agent ? qualify(agent) : null; },
    conversation(scope) {
      const result = open({ scope, authority }, new AbortController().signal);
      if (result.kind !== 'available') throw new ConversationUnavailable('open', result.reason);
      return result.value;
    },
    async a2uiAction(action) {
      const result = await enabledAsync('displayAction', () => connection.a2uiAction(action));
      if (result.kind !== 'available') throw new ConversationUnavailable('displayAction', result.reason);
      return result.value;
    },
  };
  const methods = new Map<PropertyKey, unknown>();
  const session = new Proxy({} as ServiceConnection, { get(_facade, key) {
    if (Object.hasOwn(overrides, key)) return Reflect.get(overrides, key);
    if (methods.has(key)) return methods.get(key);
    const value: unknown = Reflect.get(connection, key, connection);
    if (typeof value !== 'function') return value;
    const method = value.bind(connection); methods.set(key, method); return method;
  } });
  function checkAuthority(expected: ConversationAuthority): void {
    if (canonicalJson(expected) !== canonicalJson(authority)) throw new Error('Conversation execution authority mismatch');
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
          return port.submit(command);
        },
        receipt: id => { const capability = capabilities.status; if (capability.kind !== 'available') throw new ConversationUnavailable('status', capability.reason); return port.receipt(id); },
        watch: (request, receive) => {
          checkSignal(signal);
          const capability = capabilities.observe;
          if (capability.kind !== 'available') throw new ConversationUnavailable('observe', capability.reason);
          const feed = port.watch(request, receive);
          let closed = false;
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
  function commandFeature(body: CommandBody): 'send' | 'decide' | 'cancel' | null {
    switch (body.kind) {
      case 'send': return 'send';
      case 'approve': return 'decide';
      case 'cancel': return 'cancel';
      case 'revoke-permission': return null; // Retained permission operation, not an approval.
    }
  }
  function admit(body: CommandBody): void {
    const feature = commandFeature(body);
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
    const expected = commandFeature(command.body);
    if (feature !== expected) throw new Error('Command operation mismatch');
    const scope = Object.freeze(parseScope(target.scope));
    return enabledAsync(feature, () => wait(signal, () => {
      const port = connection.conversation(scope);
      if (!sameScope(port.scope, scope)) throw new Error('Conversation port scope mismatch');
      return port.submit(command);
    }));
  }
  return {
    authority, capabilities,
    session(expected) { checkAuthority(expected); return session; },
    async list(target, after, signal) {
      checkAuthority(target.authority); checkSignal(signal);
      const hostId = target.hostId;
      return enabledAsync('list', () => wait(signal, async () => {
        const entries = await connection.catalog(after, SERVICE_CATALOG_PAGE);
        checkSignal(signal);
        if (entries.some(entry => entry.scope.hostId !== hostId)) throw new Error('Catalog scope mismatch');
        return entries;
      }));
    },
    open,
    send: (target, command, signal) => submit('send', target, command, signal),
    decide: (target, command, signal) => submit('decide', target, command, signal),
    cancel: (target, command, signal) => submit('cancel', target, command, signal),
    async status(target, id, signal) { check(target, signal); const scope = Object.freeze(parseScope(target.scope)); return enabledAsync('status', () => wait(signal, () => connection.reconcile(scope, id))); },
    async displayRead(target, signal) {
      check(target, signal);
      const scope = Object.freeze(parseScope(target.scope));
      return enabledAsync('displayRead', () => wait(signal, () => readDisplay!(scope, signal)));
    },
    async displayAction(target, action, signal) { check(target, signal); const request = { ...action, scope: Object.freeze(parseScope(target.scope)) }; return enabledAsync('displayAction', () => wait(signal, () => connection.a2uiAction(request))); },
  };
}
