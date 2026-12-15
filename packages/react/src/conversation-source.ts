import { applyDelivery, createDeliveryState, parseScope, sameScope } from '@openpane/core';
import type { ClientCommand, CommandBody, ConversationPort, ConversationScope, DisplayPublication, Feed, Receipt, SubmitResult } from '@openpane/core';
import { a2uiCommandId } from '@openpane/core/a2ui';
import { transcriptProjection } from '@openpane/core/conversation';
import type { Transcript, TranscriptEvent } from '@openpane/core/conversation';
import type { CancellationSignal, CapabilityResult } from '@openpane/shell';
import { SERVICE_CATALOG_PAGE } from '@openpane/contracts/service';
import type { A2uiActionRequest, A2uiActionResult, AgentDescriptor, ContinuationView, ConversationCatalogEntry, CatalogFilter, ConversationSearchPage, ServiceConnection } from '@openpane/contracts/service';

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
export class CommandNotDispatched extends ConversationUnavailable {
  constructor(feature: ConversationFeature, reason: string, readonly originalError?: unknown) { super(feature, reason); }
}
export interface ConversationSourcePort extends ConversationPort<TranscriptEvent, Transcript> {
  /** Local admission before the one store creates an outbox/capture entry. */
  admit(body: CommandBody): void;
  /** Reports the backend dispatch boundary; refusal leaves the preparation owned by the caller. */
  dispatch?(command: ClientCommand, dispatched: () => void): Promise<SubmitResult>;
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
function validateReceipt(receipt: Receipt | null, scope: ConversationScope, id: string): Receipt | null {
  if (receipt && (!sameScope(receipt.scope, scope) || receipt.clientCommandId !== id)) throw new Error('Receipt identity mismatch');
  return receipt;
}
function validateDisplayAction(value: A2uiActionResult, scope: ConversationScope, requestId: string): A2uiActionResult {
  const submitted = value.kind === 'prior' ? value.result : value;
  if (submitted.kind === 'receipt') validateReceipt(submitted.receipt, scope, a2uiCommandId(value.kind === 'prior' ? value.requestId : requestId));
  return value;
}
function validateDisplayPublications(publications: readonly DisplayPublication[], scope: ConversationScope): readonly DisplayPublication[] {
  if (publications.some(publication => !sameScope(publication.scope, scope))) throw new Error('Display scope mismatch');
  return publications;
}
function validateContinuationView(view: ContinuationView, scope: ConversationScope): ContinuationView {
  if (view.predecessor !== null) {
    const predecessor = parseScope(view.predecessor);
    if (predecessor.hostId !== scope.hostId || sameScope(predecessor, scope)) throw new Error('Foreign continuation scope');
  }
  if (view.successor?.kind === 'confirmed') {
    const successor = parseScope(view.successor.scope);
    if (successor.hostId !== scope.hostId || sameScope(successor, scope)) throw new Error('Foreign continuation scope');
  }
  return view;
}
function raceSignals<T>(signals: readonly CancellationSignal[], operation: () => Promise<T>): Promise<T> {
  for (const signal of signals) checkSignal(signal);
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => { for (const signal of signals) signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new DOMException('Request cancelled', 'AbortError')); };
    for (const signal of signals) signal.addEventListener('abort', abort, { once: true });
    if (signals.some(signal => signal.aborted)) { abort(); return; }
    let pending: Promise<T>;
    try { pending = operation(); }
    catch (error) { cleanup(); reject(error); return; }
    Promise.resolve(pending).then(
      value => { cleanup(); resolve(value); },
      error => { cleanup(); reject(error); },
    );
  });
}

/** Single backend-facing capability, cancellation, disposal and scope gate for one live source session. */
export interface SourceSessionGate {
  readonly connection: ConversationSession;
  require(feature: ConversationFeature, signal?: CancellationSignal): void;
  openPort(scope: ConversationScope, signal?: CancellationSignal): ConversationSourcePort;
  list(hostId: string, after: string | null, filter?: CatalogFilter, signal?: CancellationSignal): Promise<ConversationPage>;
  search(query: string, after: string | null, signal: CancellationSignal): Promise<ConversationSearchPage>;
  displayRead(scope: ConversationScope, signal: CancellationSignal): Promise<readonly DisplayPublication[]>;
  displayAction(scope: ConversationScope, action: Omit<A2uiActionRequest, 'scope'>, signal?: CancellationSignal): Promise<A2uiActionResult>;
  readTranscriptSnapshot(scope: ConversationScope, signal?: CancellationSignal): Promise<Transcript>;
}

/** Wraps any ConversationSource (standard or structural) so every backend-facing session operation
 * passes through one capability, cancellation, disposal and scope-validation boundary. */
export function createSourceSessionGate(source: ConversationSource, options: {
  readonly signal: CancellationSignal;
  readonly isDisposed: () => boolean;
}): SourceSessionGate {
  const sessionSignal = options.signal;
  const isDisposed = options.isDisposed;
  const rawSession = source.session(source.authority);
  function checkState(features: readonly ConversationFeature[], signal?: CancellationSignal): void {
    if (isDisposed()) throw new Error('This application has closed.');
    checkSignal(sessionSignal);
    if (signal) checkSignal(signal);
    for (const feature of features) {
      const capability = source.capabilities[feature];
      if (capability.kind !== 'available') throw new ConversationUnavailable(feature, capability.reason);
    }
  }
  function gateSync<T>(features: readonly ConversationFeature[], operation: () => T, signal?: CancellationSignal): T {
    checkState(features, signal);
    return operation();
  }
  async function gateAsync<T>(features: readonly ConversationFeature[], operation: () => Promise<T>, call?: { readonly signal?: CancellationSignal; readonly abortable?: boolean }): Promise<T> {
    checkState(features, call?.signal);
    const signals = call?.signal && call.signal !== sessionSignal ? [sessionSignal, call.signal] : [sessionSignal];
    try {
      const result = await (call?.abortable ? raceSignals(signals, operation) : operation());
      if (isDisposed()) throw new Error('This application has closed.');
      return result;
    } catch (error) {
      if (isDisposed()) throw new Error('This application has closed.');
      throw error;
    }
  }
  function wrapPort(expectedScope: ConversationScope, port: ConversationSourcePort, signal: CancellationSignal): ConversationSourcePort {
    const scope = Object.freeze(parseScope(expectedScope));
    if (!sameScope(port.scope, scope)) throw new Error('Conversation port scope mismatch');
    const admit = (body: CommandBody): void => {
      const feature = commandFeature(body.kind);
      checkState(feature ? [feature] : [], signal);
      port.admit?.(body);
    };
    async function dispatch(command: ClientCommand, dispatched: () => void = () => {}): Promise<SubmitResult> {
      if (!sameScope(command.scope, scope)) throw new Error('Command scope mismatch');
      const feature = commandFeature(command.body.kind);
      try { checkState(feature ? [feature] : [], signal); }
      catch (error) {
        if (error instanceof ConversationUnavailable) throw new CommandNotDispatched(error.feature, error.message);
        throw new CommandNotDispatched(feature ?? 'send', error instanceof Error ? error.message : 'Command cancelled', error);
      }
      // Once dispatched, cancellation cannot hide the admitted command outcome.
      const pending = port.submit(command);
      dispatched();
      const result = await pending;
      if (result.kind === 'receipt') validateReceipt(result.receipt, scope, command.clientCommandId);
      return result;
    }
    return {
      scope,
      admit,
      submit: command => dispatch(command),
      dispatch,
      receipt: id => gateAsync(['status'], async () => validateReceipt(await port.receipt(id), scope, id), { signal, abortable: true }),
      watch: (request, receive) => {
        checkState(['observe'], signal);
        let closed = false;
        const feed = port.watch(request, item => closed || isDisposed() || sessionSignal.aborted || signal.aborted ? Promise.resolve() : receive(item));
        const close = () => {
          if (closed) return;
          closed = true;
          sessionSignal.removeEventListener('abort', close);
          signal.removeEventListener('abort', close);
          feed.close();
        };
        sessionSignal.addEventListener('abort', close, { once: true });
        if (signal !== sessionSignal) signal.addEventListener('abort', close, { once: true });
        if (isDisposed() || sessionSignal.aborted || signal.aborted) close();
        const detach = () => {
          sessionSignal.removeEventListener('abort', close);
          signal.removeEventListener('abort', close);
        };
        void feed.ended.then(detach, detach);
        return { ended: feed.ended, close };
      },
    };
  }
  function openPort(expectedScope: ConversationScope, signal?: CancellationSignal): ConversationSourcePort {
    const activeSignal = signal ?? sessionSignal;
    return gateSync(['open'], () => {
      const scope = Object.freeze(parseScope(expectedScope));
      const admitted = source.open({ scope, authority: source.authority }, activeSignal);
      if (admitted.kind !== 'available') throw new ConversationUnavailable('open', admitted.reason);
      return wrapPort(scope, admitted.value, activeSignal);
    }, signal);
  }
  function list(hostId: string, after: string | null, filter?: CatalogFilter, signal?: CancellationSignal): Promise<ConversationPage> {
    const activeSignal = signal ?? sessionSignal;
    return gateAsync(['list'], async () => {
      const listed = await source.list({ hostId, authority: source.authority }, after, activeSignal, filter);
      if (listed.kind !== 'available') throw new ConversationUnavailable('list', listed.reason);
      return listed.value;
    }, { signal: activeSignal, abortable: true });
  }
  function search(query: string, after: string | null, signal: CancellationSignal): Promise<ConversationSearchPage> {
    return gateAsync(['list'], () => rawSession.search(query, after), { signal, abortable: true });
  }
  function displayRead(expectedScope: ConversationScope, signal: CancellationSignal): Promise<readonly DisplayPublication[]> {
    const scope = Object.freeze(parseScope(expectedScope));
    return gateAsync(['displayRead'], async () => {
      const result = await source.displayRead({ scope, authority: source.authority }, signal);
      if (result.kind !== 'available') throw new ConversationUnavailable('displayRead', result.reason);
      return validateDisplayPublications(result.value, scope);
    }, { signal, abortable: true });
  }
  function displayAction(expectedScope: ConversationScope, action: Omit<A2uiActionRequest, 'scope'>, signal?: CancellationSignal): Promise<A2uiActionResult> {
    const scope = Object.freeze(parseScope(expectedScope));
    const activeSignal = signal ?? sessionSignal;
    return gateAsync(['displayAction'], async () => {
      const result = await source.displayAction({ scope, authority: source.authority }, action, activeSignal);
      if (result.kind !== 'available') throw new ConversationUnavailable('displayAction', result.reason);
      return validateDisplayAction(result.value, scope, action.requestId);
    }, { signal: activeSignal, abortable: true });
  }
  async function readTranscriptSnapshot(expectedScope: ConversationScope, signal?: CancellationSignal): Promise<Transcript> {
    const scope = Object.freeze(parseScope(expectedScope));
    checkState(['open', 'observe'], signal);
    const port = openPort(scope, signal);
    checkState(['open', 'observe'], signal);
    let feed: Feed | null = null;
    let settled = false;
    let resolveSnapshot!: (transcript: Transcript) => void;
    let rejectSnapshot!: (error: unknown) => void;
    const snapshot = new Promise<Transcript>((resolve, reject) => {
      resolveSnapshot = value => { if (!settled) { settled = true; resolve(value); } };
      rejectSnapshot = error => { if (!settled) { settled = true; reject(error); } };
    });
    // A synchronous source can cancel or throw before watch returns.
    void snapshot.catch(() => {});
    const initial = createDeliveryState({ domain: transcriptProjection.initial(), receipts: {}, decisions: {} });
    const stop = () => {
      rejectSnapshot(isDisposed() ? new Error('This application has closed.') : new Error('Earlier segment load cancelled'));
      feed?.close();
    };
    sessionSignal.addEventListener('abort', stop, { once: true });
    if (signal && signal !== sessionSignal) signal.addEventListener('abort', stop, { once: true });
    if (sessionSignal.aborted || signal?.aborted) stop();
    try {
      try {
        feed = port.watch({ after: null, projectionVersion: transcriptProjection.version }, async item => {
          if (settled) return;
          try {
            const next = applyDelivery(initial, item, scope, transcriptProjection);
            resolveSnapshot(next.document.domain);
          } catch (error) {
            feed?.close();
            rejectSnapshot(error);
          }
        });
      } catch (error) { rejectSnapshot(error); }
      if (feed) {
        void feed.ended.then(end => rejectSnapshot(new Error(end.reason)), rejectSnapshot);
        if (settled) feed.close();
      }
      const transcript = await snapshot;
      if (isDisposed()) throw new Error('This application has closed.');
      return transcript;
    } finally {
      settled = true;
      sessionSignal.removeEventListener('abort', stop);
      if (signal && signal !== sessionSignal) signal.removeEventListener('abort', stop);
      feed?.close();
    }
  }
  const connection: ConversationSession = {
    conversationOutputs: scope => gateAsync([], () => rawSession.conversationOutputs(scope)),
    readOutput: (scope, id) => gateAsync([], () => rawSession.readOutput(scope, id)),
    frontendBinding: input => gateAsync([], () => rawSession.frontendBinding(input)),
    uploadImage: input => gateAsync([], () => rawSession.uploadImage(input)),
    readImage: (scope, id) => gateAsync([], () => rawSession.readImage(scope, id)),
    metadata: () => gateAsync([], () => rawSession.metadata()),
    catalog: (after = null, limit = SERVICE_CATALOG_PAGE, filter) => gateAsync(['list'], () => rawSession.catalog(after, limit, filter)),
    search: (query, after) => gateAsync(['list'], () => rawSession.search(query, after)),
    create: (scope, agent) => gateAsync(['open'], () => rawSession.create(scope, agent)),
    conversationPermissions: scope => gateAsync([], () => rawSession.conversationPermissions(scope)),
    providerObservation: input => gateAsync([], () => rawSession.providerObservation(input)),
    continuation(input) {
      const scope = Object.freeze(parseScope(input.scope));
      return gateAsync(input.action === 'start' ? ['open'] : [], async () => validateContinuationView(await rawSession.continuation({ ...input, scope }), scope));
    },
    abandon: (scope, id) => gateAsync([], () => rawSession.abandon(scope, id)),
    extensionCall: request => gateAsync([], () => rawSession.extensionCall(request)),
    reconcile(scope, id) {
      const captured = Object.freeze(parseScope(scope));
      return gateAsync(['status'], async () => validateReceipt(await rawSession.reconcile(captured, id), captured, id));
    },
    conversationAgent: scope => gateAsync([], () => rawSession.conversationAgent(scope)),
    conversation: scope => openPort(scope),
    a2uiAction: action => displayAction(action.scope, action),
  };
  return {
    connection,
    require: (feature, signal) => checkState([feature], signal),
    openPort,
    list,
    search,
    displayRead,
    displayAction,
    readTranscriptSnapshot,
  };
}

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
    async continuation(input) {
      const scope = Object.freeze(parseScope(input.scope));
      const run = async () => validateContinuationView(await connection.continuation({ ...input, scope }), scope);
      return input.action === 'start' ? requireAvailable('open', await enabledAsync('open', run)) : run();
    },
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
  function admit(body: CommandBody): void {
    const feature = commandFeature(body.kind);
    if (!feature) return;
    const capability = capabilities[feature];
    if (capability.kind !== 'available') throw new ConversationUnavailable(feature, capability.reason);
  }
  function wait<T>(signal: CancellationSignal, operation: () => Promise<T>): Promise<T> {
    return raceSignals([signal], operation);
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
    return enabledAsync('displayAction', () => wait(signal, async () => validateDisplayAction(await connection.a2uiAction(request), request.scope, request.requestId)));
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
      return enabledAsync('displayRead', () => wait(signal, async () => validateDisplayPublications(await readDisplay!(scope, signal), scope)));
    },
    displayAction,
  };
}
