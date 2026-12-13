import { canonicalJson, parseScope, sameScope } from '@openpane/core';
import type { ClientCommand, ConversationPort, ConversationScope, DisplayPublication, Receipt, SubmitResult } from '@openpane/core';
import type { Transcript, TranscriptEvent } from '@openpane/core/conversation';
import type { CancellationSignal, CapabilityResult } from '@openpane/shell';
import type { A2uiActionRequest, A2uiActionResult, AgentDescriptor, ConversationCatalogEntry, ServiceConnection } from '@openpane/contracts/service';

/** Identifies the one backend execution lane, before a run exists. RunIdentity
 * continues to carry the backend's full run authority after admission. */
export interface ConversationAuthority { readonly id: string }
export interface ConversationTarget { readonly scope: ConversationScope; readonly authority: ConversationAuthority }
export type ConversationFeature = 'list' | 'open' | 'observe' | 'send' | 'decide' | 'cancel' | 'status' | 'displayRead' | 'displayAction';
export type ConversationCapabilities = Readonly<Record<ConversationFeature, CapabilityResult<true>>>;
export class ConversationUnavailable extends Error {
  readonly kind = 'unavailable';
  constructor(readonly feature: ConversationFeature, reason: string) { super(reason); }
}
export interface ConversationSource {
  readonly authority: ConversationAuthority;
  readonly capabilities: ConversationCapabilities;
  /** Qualified session for retained image, permission, continuation, search,
   * extension and command recovery operations. Every conversation call takes scope. */
  session(authority: ConversationAuthority): ServiceConnection;
  list(target: { readonly hostId: string; readonly authority: ConversationAuthority }, after: string | null, signal: CancellationSignal): Promise<CapabilityResult<readonly ConversationCatalogEntry[]>>;
  open(target: ConversationTarget, signal: CancellationSignal): CapabilityResult<ConversationPort<TranscriptEvent, Transcript>>;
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
  const features: readonly ConversationFeature[] = ['list', 'open', 'observe', 'send', 'decide', 'cancel', 'status', 'displayRead', 'displayAction'];
  for (const feature of features) {
    const capability = input.capabilities[feature];
    if (!capability || (capability.kind === 'available' ? capability.value !== true : !capability.reason?.trim())) throw new Error(`Invalid capability: ${feature}`);
  }
  if (input.capabilities.displayRead.kind === 'available' && !readDisplay) throw new Error('Display reads require a display reader');
  const authority = Object.freeze({ ...input.authority });
  const capabilities = Object.freeze(Object.fromEntries(Object.entries(input.capabilities).map(([key, value]) => [key, Object.freeze({ ...value })]))) as ConversationCapabilities;
  const qualify = (agent: AgentDescriptor): AgentDescriptor => ({ ...agent,
    ...(capabilities.open.kind !== 'available' ? { availability: { kind: 'unavailable' as const, reason: capabilities.open.reason } } : {}),
    commands: agent.commands.filter(command => capabilities[command === 'approve' ? 'decide' : command].kind === 'available'),
  });
  const overrides: Partial<ServiceConnection> = {
    async metadata() { const metadata = await connection.metadata(); return { ...metadata, agents: metadata.agents.map(qualify) }; },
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
  const session = new Proxy(connection, { get(connection, key) {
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
  function open(target: ConversationTarget, signal: CancellationSignal): CapabilityResult<ConversationPort<TranscriptEvent, Transcript>> {
    check(target, signal);
    return enabled('open', () => {
      const scope = Object.freeze(parseScope(target.scope));
      const port = connection.conversation(scope);
      return {
        scope,
        submit: async command => {
          if (!sameScope(command.scope, scope)) throw new Error('Command scope mismatch');
          const feature = command.body.kind === 'send' ? 'send' : command.body.kind === 'cancel' ? 'cancel' : 'decide';
          const capability = capabilities[feature];
          if (capability.kind !== 'available') return { kind: 'rejected', reason: capability.reason };
          return port.submit(command);
        },
        receipt: id => { const capability = capabilities.status; if (capability.kind !== 'available') throw new ConversationUnavailable('status', capability.reason); return port.receipt(id); },
        watch: (request, receive) => {
          checkSignal(signal);
          const capability = capabilities.observe;
          if (capability.kind !== 'available') throw new ConversationUnavailable('observe', capability.reason);
          const feed = port.watch(request, receive);
          const close = () => feed.close();
          signal.addEventListener('abort', close, { once: true });
          if (signal.aborted) close();
          void feed.ended.then(() => signal.removeEventListener('abort', close), () => signal.removeEventListener('abort', close));
          return feed;
        },
      };
    });
  }
  async function submit(feature: 'send' | 'decide' | 'cancel', target: ConversationTarget, command: ClientCommand, signal: CancellationSignal): Promise<CapabilityResult<SubmitResult>> {
    check(target, signal);
    if (!sameScope(target.scope, command.scope)) throw new Error('Command scope mismatch');
    const expected = command.body.kind === 'send' ? 'send' : command.body.kind === 'cancel' ? 'cancel' : 'decide';
    if (feature !== expected) throw new Error('Command operation mismatch');
    return enabledAsync(feature, () => connection.conversation(target.scope).submit(command));
  }
  return {
    authority, capabilities,
    session(expected) { checkAuthority(expected); return session; },
    async list(target, after, signal) {
      checkAuthority(target.authority); checkSignal(signal);
      return enabledAsync('list', async () => {
        const entries = await connection.catalog(after);
        checkSignal(signal);
        if (entries.some(entry => entry.scope.hostId !== target.hostId)) throw new Error('Catalog scope mismatch');
        return entries;
      });
    },
    open,
    send: (target, command, signal) => submit('send', target, command, signal),
    decide: (target, command, signal) => submit('decide', target, command, signal),
    cancel: (target, command, signal) => submit('cancel', target, command, signal),
    async status(target, id, signal) { check(target, signal); return enabledAsync('status', () => connection.reconcile(target.scope, id)); },
    async displayRead(target, signal) {
      check(target, signal);
      return enabledAsync('displayRead', () => readDisplay!(target.scope, signal));
    },
    async displayAction(target, action, signal) { check(target, signal); return enabledAsync('displayAction', () => connection.a2uiAction({ ...action, scope: target.scope })); },
  };
}
