import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ServiceConnectionLost } from '@openpane/core';
import { transcriptProjection } from '@openpane/core/conversation';
import { CONVERSATION_FEATURES, ConversationUnavailable, createSourceSessionGate, createConversationSource } from '@openpane/react/source';
import { createConversationStore } from '@openpane/react/store';
import { continuationNotice } from '@openpane/react/application/continuation-copy';
import { ContinuationChoices, ContinuationHistory } from '@openpane/react/application/ContinuationNotice';
import { CustomizationModules } from '@openpane/react/application/CustomizationModules';
import { deferred, empty, fixture, scope } from './controller-fixture.mjs';

const allAvailable = () => Object.fromEntries(CONVERSATION_FEATURES.map(feature => [feature, { kind: 'available', value: true }]));
const turn = () => new Promise(resolve => setImmediate(resolve));
async function eventually(predicate, turns = 200) {
  for (let count = 0; count < turns; count++) { if (predicate()) return; await turn(); }
  assert.fail('Condition was not reached');
}
const snapshotFor = (target, messages = []) => ({
  kind: 'snapshot',
  snapshot: { scope: target, projectionVersion: transcriptProjection.version, cursor: 1, document: { domain: { messages, currentRun: null }, receipts: {}, decisions: {} } },
});

test('async ServiceConnectionLost during start() storage acquisition stays unavailable until reconnect()', async t => {
  const gate = deferred();
  const f = fixture();
  t.after(() => f.app.dispose());
  f.behavior.acquire = () => gate.promise;
  const starting = f.app.start();
  await turn();
  f.connectionLost(new ServiceConnectionLost('Dropped during startup storage open'));
  assert.equal(f.app.getSnapshot().host.kind, 'unavailable');
  assert.equal(f.app.getSnapshot().error, 'Dropped during startup storage open');
  gate.resolve();
  await starting;
  assert.equal(f.app.getSnapshot().host.kind, 'unavailable');
  assert.equal(f.app.getSnapshot().error, 'Dropped during startup storage open');
  assert.equal(f.metadataCalls(), 0);
  await f.app.reconnect();
  assert.equal(f.app.getSnapshot().host.kind, 'ready');
  assert.equal(f.app.getSnapshot().error, '');
  assert.equal(f.metadataCalls(), 2);
});

test('store submit() and retry() queued behind an active save do not persist phantom commands after dispose()', async () => {
  const firstSave = deferred();
  const saved = [];
  let submits = 0;
  let nextId = 0;
  const port = {
    scope,
    async submit() { submits++; return { kind: 'rejected', reason: 'unexpected' }; },
    async receipt() { return null; },
    watch: () => ({ ended: new Promise(() => {}), close() {} }),
  };
  const drafts = {
    load: async () => null,
    save: async next => {
      saved.push(next);
      if (saved.length === 1) await firstSave.promise;
    },
    loadImage: async () => null,
  };
  const store = createConversationStore({ scope, port, projection: transcriptProjection, drafts, createCommandId: () => `cmd-${++nextId}` });
  await store.ready;
  const draftEdit = store.setDraft('Unsent message');
  const sendAttempt = store.send();
  const disposing = store.dispose();
  firstSave.resolve();
  await draftEdit;
  await assert.rejects(sendAttempt, /This conversation store has closed/);
  await disposing;
  assert.equal(submits, 0);
  assert.equal(saved.length, 1);
  assert.equal(nextId, 0);
  assert.deepEqual(saved[0].outbox, []);

  // Same check for retry() queued behind a draft save when dispose() runs.
  const retryGate = deferred();
  const retrySaved = [];
  let retrySubmits = 0;
  const existingCommand = { version: 1, scope, clientCommandId: 'existing-1', body: { kind: 'send', text: 'Retry me' } };
  const retryStore = createConversationStore({
    scope,
    port: { ...port, async submit() { retrySubmits++; return { kind: 'rejected', reason: 'unexpected' }; } },
    projection: transcriptProjection,
    drafts: {
      load: async () => ({ version: 3, scope, draft: '', draftRevision: 1, outbox: [{ command: existingCommand, draftRevision: null }], frontendSends: [], image: null }),
      save: async next => { retrySaved.push(next); if (retrySaved.length === 1) await retryGate.promise; },
      loadImage: async () => null,
    },
    createCommandId: () => 'unused',
  });
  await retryStore.ready;
  const pendingDraft = retryStore.setDraft('Draft before dispose');
  const retryAttempt = retryStore.retry('existing-1');
  const retryDisposing = retryStore.dispose();
  retryGate.resolve();
  await pendingDraft;
  await assert.rejects(retryAttempt, /This conversation store has closed/);
  await retryDisposing;
  assert.equal(retrySubmits, 0);
  assert.equal(retrySaved.length, 1);
});

test('createConversationSource gates continuation start on open while preserving read and check lookup', async () => {
  const actions = [];
  const connection = {
    async continuation(input) {
      actions.push(input.action);
      return { predecessor: null, carried: null, closure: 'cancelled', successor: null };
    },
  };
  const source = createConversationSource({
    connection,
    authority: { id: 'lane' },
    capabilities: { ...allAvailable(), open: { kind: 'denied', reason: 'Open denied' } },
    readDisplay: async () => [],
  });
  const session = source.session(source.authority);
  await assert.rejects(session.continuation({ scope, action: 'start' }), error => error instanceof ConversationUnavailable && error.feature === 'open' && error.message === 'Open denied');
  assert.deepEqual(actions, []);
  await session.continuation({ scope, action: 'read' });
  await session.continuation({ scope, action: 'check' });
  assert.deepEqual(actions, ['read', 'check']);
});

test('structural source open/list/status denials and search cancellation are enforced before backend calls', async t => {
  let searchCalls = 0, reconcileCalls = 0, agentLookups = 0, continuationCalls = 0;
  const openCapabilities = { ...allAvailable(), open: { kind: 'denied', reason: 'Open denied' }, list: { kind: 'denied', reason: 'List denied' }, status: { kind: 'denied', reason: 'Status denied' } };
  const f = fixture({
    createSource: conn => ({
      authority: { id: 'structural' },
      capabilities: openCapabilities,
      session: () => ({
        ...conn,
        search: async (...args) => { searchCalls++; return conn.search(...args); },
        reconcile: async (...args) => { reconcileCalls++; return conn.reconcile(...args); },
        conversationAgent: async () => { agentLookups++; return null; },
        continuation: async (...args) => { continuationCalls++; return conn.continuation(...args); },
      }),
      open: () => ({ kind: 'denied', reason: 'Open denied' }),
      list: async () => ({ kind: 'denied', reason: 'List denied' }),
      displayRead: async () => ({ kind: 'available', value: [] }),
      displayAction: async () => ({ kind: 'denied', reason: 'Action denied' }),
    }),
  });
  t.after(() => f.app.dispose());
  await f.app.start();
  const openResult = await f.app.open(scope);
  assert.deepEqual(openResult, { kind: 'refused', reason: 'Open denied' });
  assert.equal(continuationCalls, 0);
  assert.equal(agentLookups, 0);
  assert.equal(f.app.getSnapshot().savedViewNotice, '');

  await assert.rejects(f.app.search('query', null, new AbortController().signal), error => error instanceof ConversationUnavailable && error.feature === 'list' && error.message === 'List denied');
  assert.equal(searchCalls, 0);

  // Switch list to available and verify pre-aborted & mid-flight abort settle immediately.
  openCapabilities.list = { kind: 'available', value: true };
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(f.app.search('query', null, preAborted.signal), /Search connection changed/);
  assert.equal(searchCalls, 0);

  const neverResolves = deferred();
  f.behavior.search = () => neverResolves.promise;
  const inflight = new AbortController();
  const pendingSearch = f.app.search('query', null, inflight.signal);
  assert.equal(searchCalls, 1);
  inflight.abort();
  await assert.rejects(pendingSearch, /Search connection changed/);

  // Reconcile denial on a structural source with an active conversation.
  openCapabilities.open = { kind: 'available', value: true };
  const f2 = fixture({
    createSource: conn => ({
      authority: { id: 'structural-2' },
      capabilities: { ...allAvailable(), status: { kind: 'denied', reason: 'Status denied' } },
      session: () => ({
        ...conn,
        reconcile: async (...args) => { reconcileCalls++; return conn.reconcile(...args); },
      }),
      open: target => ({ kind: 'available', value: { ...conn.conversation(target.scope), admit() {} } }),
      list: async () => ({ kind: 'available', value: { entries: [], after: null } }),
      displayRead: async () => ({ kind: 'available', value: [] }),
      displayAction: async () => ({ kind: 'denied', reason: 'Action denied' }),
    }),
  });
  t.after(() => f2.app.dispose());
  f2.views.set('original-view/host', { ...empty(), route: scope });
  await f2.app.start();
  await f2.app.conversationActions(f2.app.getSnapshot().active).reconcile('cmd-1');
  assert.equal(reconcileCalls, 0);
  assert.equal(f2.app.getSnapshot().error, 'Status denied');
});

test('denying open after a concluded chat is active blocks Continue without backend calls while preserving Check again', async t => {
  const actions = [];
  const capabilities = allAvailable();
  const f = fixture({
    createSource: conn => ({
      authority: { id: 'mutable' },
      get capabilities() { return capabilities; },
      session: () => ({
        ...conn,
        continuation: async input => {
          actions.push(input.action);
          return { predecessor: null, carried: null, closure: 'cancelled', successor: null };
        },
      }),
      open: target => capabilities.open.kind === 'available'
        ? { kind: 'available', value: { ...conn.conversation(target.scope), admit() {} } }
        : capabilities.open,
      list: async () => ({ kind: 'available', value: { entries: [], after: null } }),
      displayRead: async () => ({ kind: 'available', value: [] }),
      displayAction: async () => ({ kind: 'denied', reason: 'No action' }),
    }),
  });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  await f.app.start();
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  const readsBefore = actions.length;

  capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  const active = f.app.getSnapshot().active;
  await f.app.conversationActions(active).continueConversation();
  assert.equal(actions.length, readsBefore, 'Continue makes zero backend calls when open is denied');
  assert.equal(f.app.getSnapshot().active, active);
  assert.equal(f.app.getSnapshot().error, 'Opening denied');
  assert.equal(f.app.getSnapshot().continuation.error, 'Opening denied');

  await f.app.conversationActions(active).checkContinuation();
  assert.deepEqual(actions.slice(readsBefore), ['check'], 'Check again preserves status-only lookup');
});

test('earlier-segment feed rejects foreign-scope snapshots and respects observe capability', async t => {
  const prior = { ...scope, conversationId: 'prior' };
  const unrelated = { ...scope, conversationId: 'unrelated' };
  const f = fixture();
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId
    ? { predecessor: prior, carried: null, closure: null, successor: null }
    : { predecessor: null, carried: null, closure: 'cancelled', successor: { kind: 'confirmed', scope } };
  await f.app.start();
  await eventually(() => f.app.getSnapshot().continuation?.more === true);
  const closesBefore = f.feedCloses();
  const loading = f.app.conversationActions(f.app.getSnapshot().active).loadEarlierSegment();
  await eventually(() => f.feeds.some(feed => feed.scope.conversationId === 'prior'));
  const feed = f.feeds.find(item => item.scope.conversationId === 'prior');
  await feed.receive(snapshotFor(unrelated, [{ messageId: 'm1', revision: 1, role: 'assistant', text: 'Foreign history', complete: true }]));
  await loading;
  assert.deepEqual(f.app.getSnapshot().continuation.earlier, []);
  assert.match(f.app.getSnapshot().continuation.earlierError, /Host scope mismatch/);
  assert.equal(f.feedCloses(), closesBefore + 1);

  // When observe is unsupported, loadEarlierSegment makes no watch calls.
  let watchCalls = 0;
  const f2 = fixture({
    createSource: conn => ({
      authority: { id: 'no-observe' },
      capabilities: { ...allAvailable(), observe: { kind: 'unsupported', reason: 'No live observation' } },
      session: () => conn,
      open: target => ({ kind: 'available', value: { ...conn.conversation(target.scope), admit() {}, watch: (...args) => { watchCalls++; return conn.conversation(target.scope).watch(...args); } } }),
      list: async () => ({ kind: 'available', value: { entries: [], after: null } }),
      displayRead: async () => ({ kind: 'available', value: [] }),
      displayAction: async () => ({ kind: 'denied', reason: 'No action' }),
    }),
  });
  t.after(() => f2.app.dispose());
  f2.views.set('original-view/host', { ...empty(), route: scope });
  f2.behavior.continuation = f.behavior.continuation;
  await f2.app.start();
  await eventually(() => f2.app.getSnapshot().continuation?.more === true);
  await f2.app.conversationActions(f2.app.getSnapshot().active).loadEarlierSegment();
  assert.equal(watchCalls, 0);
  assert.match(f2.app.getSnapshot().continuation.earlierError, /No live observation/);
});

test('ContinuationChoices, ContinuationHistory and CustomizationModules reflect open/observe/send capability denials', () => {
  const baseContinuation = {
    view: { predecessor: null, carried: null, closure: 'cancelled', successor: null },
    action: null,
    error: '',
    placement: null,
    stalled: false,
    arrived: null,
    boundary: { closure: 'cancelled', carried: null },
    earlier: [],
    earlierError: '',
    more: true,
  };
  const noop = async () => {};
  const openDeniedActions = {
    capabilities: { ...allAvailable(), open: { kind: 'denied', reason: 'Opening disabled by policy' } },
    continueConversation: noop,
    checkContinuation: noop,
    startNewChat: noop,
    loadEarlierSegment: noop,
  };
  const choicesHtml = renderToStaticMarkup(React.createElement(ContinuationChoices, { continuation: baseContinuation, actions: openDeniedActions, enabled: true }));
  assert.match(choicesHtml, /Opening disabled by policy/);
  assert.match(choicesHtml, /<button[^>]*disabled=""[^>]*>Continue<\/button>/);
  assert.match(choicesHtml, /<button[^>]*disabled=""[^>]*>Start a new chat<\/button>/);

  // Check again stays enabled when open is denied.
  const checkContinuation = { ...baseContinuation, view: { predecessor: null, carried: null, closure: 'cancelled', successor: { kind: 'unconfirmed' } } };
  const checkHtml = renderToStaticMarkup(React.createElement(ContinuationChoices, { continuation: checkContinuation, actions: openDeniedActions, enabled: true }));
  assert.match(checkHtml, /<button[^>]*>Check again<\/button>/);
  assert.doesNotMatch(checkHtml, /<button[^>]*disabled=""[^>]*>Check again<\/button>/);
  assert.match(checkHtml, /<button[^>]*disabled=""[^>]*>Try again<\/button>/);

  const observeDeniedActions = {
    ...openDeniedActions,
    capabilities: { ...allAvailable(), observe: { kind: 'unsupported', reason: 'No live observation' } },
  };
  const historyHtml = renderToStaticMarkup(React.createElement(ContinuationHistory, { continuation: baseContinuation, actions: observeDeniedActions, enabled: true, assistant: 'Assistant' }));
  assert.match(historyHtml, /No live observation/);
  assert.match(historyHtml, /<button[^>]*disabled=""[^>]*>Show earlier messages<\/button>/);

  const snapshot = {
    draft: '',
    outbox: [],
    submitting: [],
    connection: { kind: 'connected' },
    document: { receipts: {}, decisions: {}, domain: { messages: [], currentRun: null } },
  };
  const active = {
    scope,
    viewId: 'view-1',
    store: { getSnapshot: () => snapshot, subscribe: () => () => {} },
    agent: { id: 'a1', label: 'Agent', commands: ['send'], availability: { kind: 'ready' } },
  };
  const sendDeniedActions = {
    presentation: { assistant: 'Assistant', placeholder: 'Message', live: false },
    capabilities: { ...allAvailable(), send: { kind: 'denied', reason: 'Read-only source' } },
    commands: { send: noop, approve: noop, cancel: noop, revokePermission: noop },
    permissions: { read: noop },
  };
  const owner = {
    kind: 'ready',
    namespace: 'review',
    lifetime: 'life-1',
    generation: {},
    fail() {},
    presentation: {
      modules: [{
        id: 'mod-1',
        label: 'Review',
        component: () => React.createElement('p', null, 'Module body'),
        actions: [{ id: 'act-1', label: 'Review the plan', run: async () => ({ kind: 'rejected', reason: 'nope' }) }],
      }],
    },
  };
  const modulesHtml = renderToStaticMarkup(React.createElement(CustomizationModules, { owner, active, actions: sendDeniedActions, enabled: true, surface: 'all' }));
  assert.match(modulesHtml, /<fieldset disabled="" class="customization-modules" data-openpane-part="customization-modules">/);
  assert.match(modulesHtml, /Read-only source/);
});

function gateFixture(overrides = {}) {
  const session = new AbortController(), call = new AbortController();
  const capabilities = allAvailable();
  let disposed = false, admissions = 0, submissions = 0;
  const port = { scope, admit() { admissions++; }, async submit() { submissions++; return { kind: 'rejected', reason: 'fixture' }; },
    watch() { return { ended: new Promise(() => {}), close() {} }; }, ...overrides };
  const source = { authority: { id: 'fixture' }, capabilities, session: () => ({}), open: () => ({ kind: 'available', value: port }) };
  const gate = createSourceSessionGate(source, { signal: session.signal, isDisposed: () => disposed });
  return { gate, source, session, call, capabilities, dispose() { disposed = true; session.abort(); }, admissions: () => admissions, submissions: () => submissions };
}

for (const failure of ['dispose', 'open-abort', 'throw', 'feed-end']) test(`snapshot settles synchronous ${failure} without an unhandled rejection`, async () => {
  const f = gateFixture({ watch() {
    if (failure === 'dispose') f.dispose();
    if (failure === 'dispose' || failure === 'throw') throw new Error('Watch failed');
    return { ended: Promise.resolve({ reason: 'Feed ended' }), close() {} };
  } });
  if (failure === 'open-abort') {
    const open = f.source.open;
    f.source.open = () => { f.call.abort(); return open(); };
  }
  await assert.rejects(f.gate.readTranscriptSnapshot(scope, f.call.signal),
    failure === 'dispose' ? /This application has closed/ : failure === 'open-abort' ? /Observation or request cancelled/ : failure === 'throw' ? /Watch failed/ : /Feed ended/);
  await turn(); // node:test also fails on any unhandledRejection after the caller catches.
});

for (const cancellation of ['port', 'session', 'disposed']) for (const kind of ['send', 'revoke-permission']) test(`${cancellation} cancellation blocks ${kind} admission and dispatch`, async () => {
  const f = gateFixture();
  const port = f.gate.openPort(scope, f.call.signal);
  if (cancellation === 'port') f.call.abort();
  else if (cancellation === 'session') f.session.abort();
  else f.dispose();
  const body = kind === 'send' ? { kind, text: 'message' } : { kind, permissionId: 'permission' };
  assert.throws(() => port.admit(body), /cancelled|closed/);
  await assert.rejects(port.submit({ version: 1, scope, clientCommandId: 'command', body }), /cancelled|closed/);
  assert.equal(f.admissions(), 0);
  assert.equal(f.submissions(), 0);
});

test('store admits a structural source once per send and retry while dispatch rechecks capability', async t => {
  let admissions = 0, submissions = 0;
  const f = gateFixture({ admit() { if (++admissions > 1) throw new Error('admission already completed'); },
    async submit() { submissions++; throw new Error('Reply lost'); } });
  const store = createConversationStore({ scope, port: f.gate.openPort(scope), projection: transcriptProjection,
    drafts: { load: async () => null, save: async () => {}, loadImage: async () => null }, createCommandId: () => 'command' });
  t.after(() => store.dispose());
  await store.ready;
  await store.setDraft('Message');
  await assert.rejects(store.send(), /Reply lost/);
  assert.equal(admissions, 1);
  assert.equal(submissions, 1);
  admissions = 0;
  await assert.rejects(store.retry('command'), /Reply lost/);
  assert.equal(admissions, 1);
  assert.equal(submissions, 2);
  const port = f.gate.openPort(scope);
  admissions = 0;
  port.admit({ kind: 'send', text: 'Message' });
  f.capabilities.send = { kind: 'denied', reason: 'Sending denied' };
  await assert.rejects(port.submit({ version: 1, scope, clientCommandId: 'second', body: { kind: 'send', text: 'Message' } }), /Sending denied/);
  assert.equal(admissions, 1);
  assert.equal(submissions, 2);
});

test('cancellation after dispatch preserves the admitted outcome', async () => {
  const result = deferred();
  const f = gateFixture({ submit: () => result.promise });
  const pending = f.gate.openPort(scope, f.call.signal).submit({ version: 1, scope, clientCommandId: 'command', body: { kind: 'send', text: 'Message' } });
  f.call.abort(); f.session.abort();
  result.resolve({ kind: 'rejected', reason: 'Admitted outcome' });
  assert.deepEqual(await pending, { kind: 'rejected', reason: 'Admitted outcome' });
});

test('open refusal after saving a creation reservation releases it and preserves the prepared draft', async t => {
  const capabilities = allAvailable();
  const f = fixture({ createSource: conn => ({ authority: { id: 'mutable' }, capabilities, session: () => conn,
    open: target => ({ kind: 'available', value: { ...conn.conversation(target.scope), admit() {} } }),
    list: async () => ({ kind: 'available', value: { entries: [], after: null } }) }) });
  t.after(() => f.app.dispose());
  await f.app.start();
  const draft = { version: 3, scope, draft: 'Prepared text', draftRevision: 1, outbox: [], frontendSends: [], image: null };
  f.drafts.set('original-view/host/conversation', draft);
  const lease = f.leases[0], saveView = lease.saveView.bind(lease);
  t.mock.method(lease, 'saveView', async (host, saved) => {
    await saveView(host, saved);
    if (saved.pendingCreation) capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  });
  assert.deepEqual(await f.app.createReserved(scope, 'default'), { kind: 'refused', reason: 'Opening denied' });
  assert.equal(f.created.length, 0);
  assert.equal(f.views.get('original-view/host').pendingCreation, null);
  assert.equal(f.drafts.get('original-view/host/conversation'), draft);
  assert.equal(f.app.getSnapshot().savedDraftRecovery.text, 'Prepared text');
  assert.equal(f.app.getSnapshot().savedViewNotice, '');
  capabilities.open = { kind: 'available', value: true };
  t.mock.restoreAll();
  assert.equal((await f.app.create('default')).kind, 'inline');
  assert.equal(f.created.length, 1);
});

test('confirmed successor check publishes open refusal without chain reads or automatic retries', async t => {
  const capabilities = allAvailable(), calls = [];
  let confirmed = false;
  const f = fixture({ createSource: conn => ({ authority: { id: 'mutable' }, capabilities, session: () => conn,
    open: target => ({ kind: 'available', value: { ...conn.conversation(target.scope), admit() {} } }),
    list: async () => ({ kind: 'available', value: { entries: [], after: null } }) }) });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  f.behavior.continuation = async input => {
    calls.push([input.scope.conversationId, input.action]);
    return { predecessor: null, carried: null, closure: 'cancelled', successor: confirmed && input.scope.conversationId !== 'successor' ? { kind: 'confirmed', scope: { ...scope, conversationId: 'successor' } } : null };
  };
  await f.app.start();
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  confirmed = true;
  const before = calls.length, active = f.app.getSnapshot().active;
  await f.app.conversationActions(active).checkContinuation();
  assert.deepEqual(calls.slice(before), [[scope.conversationId, 'check']]);
  assert.equal(f.app.getSnapshot().continuation.error, 'Opening denied');
  assert.equal(f.app.getSnapshot().continuation.stalled, true);
  assert.equal(f.app.getSnapshot().error, 'Opening denied');
  assert.equal(f.app.getSnapshot().active, active);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.deepEqual(calls.slice(before), [[scope.conversationId, 'check']]);
  assert.deepEqual(continuationNotice(f.app.getSnapshot().continuation).choices, ['Check again', 'Start a new chat']);
  capabilities.open = { kind: 'available', value: true };
  await f.app.conversationActions(active).checkContinuation();
  assert.equal(f.app.getSnapshot().active.scope.conversationId, 'successor');
});

const mutableFixture = options => {
  const capabilities = allAvailable();
  const f = fixture({ ...options, createSource: conn => ({ authority: { id: 'mutable' }, capabilities, session: () => conn,
    open: target => ({ kind: 'available', value: { ...conn.conversation(target.scope), admit() {} } }),
    list: async () => ({ kind: 'available', value: { entries: [], after: null } }) }) });
  return { ...f, capabilities };
};

test('recovery keeps an earlier creation reservation when placement revokes open', async t => {
  const f = mutableFixture({ placement: { acquire: async () => {
    f.capabilities.open = { kind: 'denied', reason: 'Opening temporarily unavailable' };
    return { kind: 'inline', view: { kind: 'owned', viewId: 'original-view' } };
  } } });
  t.after(() => f.app.dispose());
  const pendingCreation = { scope, agentId: 'default' };
  f.views.set('original-view/host', { ...empty(), pendingCreation });
  await f.app.start();
  assert.equal((await f.app.recoverCreation()).kind, 'pending');
  assert.deepEqual(f.views.get('original-view/host').pendingCreation, pendingCreation);
  assert.equal(f.views.get('original-view/host').route, null);
  assert.equal(f.created.length, 0);
});

test('open rechecks admission after a deferred agent lookup', async t => {
  const f = mutableFixture();
  t.after(() => f.app.dispose());
  await f.app.start();
  const lookup = deferred(), entered = deferred();
  f.behavior.agentLookup = () => { entered.resolve(); return lookup.promise; };
  const opening = f.app.open(scope);
  await entered.promise;
  f.capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  lookup.resolve(f.descriptor());
  assert.deepEqual(await opening, { kind: 'refused', reason: 'Opening denied' });
  assert.equal(f.feeds.length, 0);
  assert.equal(f.app.getSnapshot().active, null);
  assert.equal(f.views.get('original-view/host')?.route ?? null, null);
  f.capabilities.open = { kind: 'available', value: true };
  assert.equal((await f.app.open(scope)).kind, 'inline');
});

for (const captured of [false, true]) for (const retry of [false, true]) test(`${captured ? 'captured' : 'plain'} dispatch refusal ${retry ? 'preserves an uncertain retry' : 'removes a fresh journal entry'}`, async t => {
  const f = gateFixture();
  const command = { version: captured ? 2 : 1, scope, clientCommandId: 'command', body: { kind: 'send', text: 'Message', ...(captured ? { frontend: { platform: 'desktop', tools: [{ activationId: 'original', definition: { name: 'fixture__echo', description: 'Original' } }] } } : {}) } };
  const reference = { command, ownerId: 'owner', state: 'retained' };
  const released = [];
  let saved;
  const store = createConversationStore({ scope, port: f.gate.openPort(scope), projection: transcriptProjection,
    drafts: { load: async () => retry ? { version: 3, scope, draft: '', draftRevision: 0, outbox: [{ command, draftRevision: null }], frontendSends: captured ? [reference] : [], image: null } : null,
      save: async next => { saved = next; f.capabilities.send = { kind: 'denied', reason: 'Sending denied' }; }, loadImage: async () => null }, createCommandId: () => 'command',
    frontend: captured ? { capture: () => ({ ownerId: 'owner', offer: command.body.frontend, commit: () => true, release() {} }),
      canRetry: () => true, rejected: async id => { released.push(id); await store.frontendJournal.unavailable(id); } } : undefined });
  t.after(() => store.dispose());
  await store.ready;
  const result = await (retry ? store.retry('command') : store.send(command.body.text));
  assert.deepEqual(result, { kind: 'rejected', reason: 'Sending denied' });
  assert.equal(f.submissions(), 0);
  assert.equal(store.getSnapshot().outbox.length, retry ? 1 : 0);
  assert.equal(saved.outbox.length, retry ? 1 : 0);
  assert.deepEqual(released, captured && !retry ? ['command'] : []);
  assert.equal(saved.frontendSends.length, captured ? 1 : 0);
  if (captured) assert.equal(saved.frontendSends[0].state, retry ? 'retained' : 'unavailable-pending');
});

for (const reserved of [false, true]) for (const handoff of ['owned', 'released', 'published']) test(`${reserved ? 'reserved' : 'ordinary'} open refuses revoked admission during ${handoff} inline placement`, async t => {
  let armed = false;
  const entered = deferred(), release = deferred();
  const f = mutableFixture({ placement: { async acquire(request, owner) {
    if (!armed) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    if (handoff !== 'owned') await owner.release();
    entered.resolve(); await release.promise;
    return handoff === 'owned' ? { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } }
      : { kind: 'inline', view: { kind: 'acquired', storage: await f.storage.reopen('destination', () => {}) } };
  } } });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  await f.app.start();
  const target = { ...scope, conversationId: 'target' };
  armed = true;
  const unsubscribe = f.app.subscribe(() => {
    if (handoff === 'published' && f.app.getSnapshot().saved.route === null && f.leases.some(lease => lease.viewId === 'destination' && !lease.closed)) f.capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  });
  t.after(unsubscribe);
  const opening = reserved ? f.app.openReserved(target) : f.app.open(target);
  await entered.promise;
  if (handoff !== 'published') f.capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  release.resolve();
  assert.deepEqual(await opening, { kind: 'refused', reason: 'Opening denied' });
  if (handoff === 'owned') assert.deepEqual(f.app.getSnapshot().active.scope, scope);
  else assert.equal(f.app.getSnapshot().active, null);
  assert.deepEqual(f.app.getSnapshot().saved.route, scope);
  assert.deepEqual(f.views.get('original-view/host').route, scope);
  assert.equal(f.views.get('destination/host')?.route ?? null, null);
  assert.equal(f.feeds.filter(feed => feed.scope.conversationId === 'target').length, 0);
  armed = false; unsubscribe();
  f.capabilities.open = { kind: 'available', value: true };
  assert.equal((await f.app.open(target)).kind, 'inline');
});

for (const earlierStart of [false, true]) test(`refused continuation start ${earlierStart ? 'retains earlier dispatched' : 'does not record new'} draft carry consent`, async t => {
  const f = mutableFixture(); t.after(() => f.app.dispose());
  const successor = { ...scope, conversationId: 'succ-1' };
  f.views.set('original-view/host', { ...empty(), route: scope });
  let confirmed = false, starts = 0;
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'succ-1') return { predecessor: scope, carried: null, closure: null, successor: null };
    if (input.action === 'start') starts++;
    return { predecessor: null, carried: null, closure: 'cancelled', successor: confirmed ? { kind: 'confirmed', scope: successor } : { kind: 'unconfirmed' } };
  };
  await f.app.start();
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  const active = f.app.getSnapshot().active, actions = f.app.conversationActions(active);
  await active.store.setDraft('Earlier draft');
  f.drafts.set('original-view/host/succ-1', { version: 3, scope: successor, draft: 'Existing successor draft', draftRevision: 1, outbox: [], frontendSends: [], image: null });
  if (earlierStart) await actions.continueConversation();
  const unsubscribe = f.app.subscribe(() => {
    if (f.app.getSnapshot().continuation?.action === 'start') f.capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  });
  await actions.continueConversation(); unsubscribe();
  assert.equal(starts, earlierStart ? 1 : 0);
  assert.equal(f.app.getSnapshot().continuation.error, 'Opening denied');
  f.capabilities.open = { kind: 'available', value: true }; confirmed = true;
  await actions.checkContinuation();
  assert.deepEqual(f.app.getSnapshot().active.scope, successor);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, earlierStart ? 'Earlier draft\n\nExisting successor draft' : 'Existing successor draft');
  assert.equal(f.drafts.get('original-view/host/conversation').draft, earlierStart ? '' : 'Earlier draft');
});

for (const captured of [false, true]) for (const retry of [false, true]) for (const cancellation of ['dispose', 'port']) test(`${captured ? 'captured' : 'plain'} ${retry ? 'saved retry survives' : 'fresh command is removed after'} ${cancellation} during outbox save`, async () => {
  const saving = deferred(), release = deferred(), f = gateFixture();
  const command = { version: captured ? 2 : 1, scope, clientCommandId: 'command', body: { kind: 'send', text: 'Message', ...(captured ? { frontend: { platform: 'desktop', tools: [{ activationId: 'original', definition: { name: 'fixture__echo', description: 'Original' } }] } } : {}) } };
  const reference = { command, ownerId: 'owner', state: 'retained' }, released = [];
  let saved, storageClosed = false, first = true;
  const store = createConversationStore({ scope, port: f.gate.openPort(scope, f.call.signal), projection: transcriptProjection,
    drafts: { load: async () => retry ? { version: 3, scope, draft: '', draftRevision: 0, outbox: [{ command, draftRevision: null }], frontendSends: captured ? [reference] : [], image: null } : null,
      save: async next => { assert.equal(storageClosed, false); if (first) { first = false; saving.resolve(); await release.promise; } saved = next; }, loadImage: async () => null }, createCommandId: () => 'command',
    frontend: captured ? { capture: () => ({ ownerId: 'owner', offer: command.body.frontend, commit: () => true, release() { released.push('command'); } }),
      canRetry: () => true, rejected: async id => { released.push(id); await store.frontendJournal.unavailable(id); } } : undefined });
  await store.ready;
  const sending = retry ? store.retry('command') : store.send('Message');
  const rejected = assert.rejects(sending, cancellation === 'dispose' ? /store has closed/ : { name: 'AbortError' });
  await saving.promise;
  const disposing = cancellation === 'dispose' ? store.dispose().then(() => { storageClosed = true; }) : null;
  if (cancellation === 'port') f.call.abort();
  release.resolve(); await rejected; await disposing;
  assert.equal(f.submissions(), 0);
  assert.equal(store.getSnapshot().outbox.length, retry ? 1 : 0);
  assert.equal(saved.outbox.length, retry ? 1 : 0);
  assert.deepEqual(released, captured && !retry ? ['command'] : []);
  if (captured && !retry && cancellation === 'dispose') assert.deepEqual(saved.frontendSends, []);
  else if (captured) assert.equal(saved.frontendSends[0].state, retry ? 'retained' : 'unavailable-pending');
  await store.dispose();
});

test('fresh creation keeps the catalog route until backend dispatch is admitted', async t => {
  let armed = false;
  const f = mutableFixture({ placement: { async acquire(request, owner) {
    if (!armed) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    const storage = await f.storage.reopen('inline-editor', () => {}), save = storage.saveView.bind(storage);
    storage.saveView = async (host, value) => { await save(host, value); if (value.pendingCreation) f.capabilities.open = { kind: 'denied', reason: 'Opening denied' }; };
    return { kind: 'inline', view: { kind: 'acquired', storage } };
  } } });
  Object.defineProperty(f.storage, 'catalogViewId', { get: () => 'original-view' });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  await f.app.start(); armed = true;
  assert.deepEqual(await f.app.create('default'), { kind: 'refused', reason: 'Opening denied' });
  assert.equal(f.created.length, 0);
  assert.deepEqual(f.views.get('original-view/host').route, scope);
  assert.deepEqual(f.views.get('inline-editor/host'), empty());
});

for (const prior of [false, true]) for (const mismatch of ['scope', 'command', 'none']) test(`${prior ? 'prior' : 'direct'} display action validates receipt ${mismatch} identity`, async () => {
  const f = gateFixture();
  const requestId = 'current-request', priorId = 'prior-request';
  const receipt = { scope: mismatch === 'scope' ? { ...scope, conversationId: 'another-chat' } : scope,
    clientCommandId: mismatch === 'command' ? 'foreign-command' : `a2ui:${prior ? priorId : requestId}`, state: { kind: 'completed' } };
  const result = { kind: 'receipt', receipt }, value = prior ? { kind: 'prior', requestId: priorId, result } : result;
  f.source.displayAction = async () => ({ kind: 'available', value });
  const action = f.gate.displayAction(scope, { requestId });
  if (mismatch === 'none') assert.deepEqual(await action, value);
  else await assert.rejects(action, /Receipt identity mismatch/);
});

test('disposal does not wait for a fresh command already dispatched with an uncertain reply', async () => {
  const reply = deferred(), entered = deferred();
  const f = gateFixture({ submit() { entered.resolve(); return reply.promise; } });
  let saved;
  const store = createConversationStore({ scope, port: f.gate.openPort(scope), projection: transcriptProjection,
    drafts: { load: async () => null, save: async next => { saved = next; }, loadImage: async () => null }, createCommandId: () => 'command' });
  await store.ready;
  const sending = store.send('Message');
  const rejected = assert.rejects(sending, /store has closed/);
  await entered.promise; await store.dispose();
  assert.equal(saved.outbox.length, 1);
  reply.resolve({ kind: 'rejected', reason: 'Late outcome' }); await rejected;
  assert.equal(saved.outbox.length, 1);
});

test('application disposal drains a fresh outbox removal before closing its owned storage', async () => {
  const f = fixture(), saving = deferred(), release = deferred();
  await f.app.start(); await f.app.open(scope);
  f.behavior.write = async () => { saving.resolve(); await release.promise; };
  const store = f.app.getSnapshot().active.store;
  const sending = store.send('Unsent message');
  const rejected = assert.rejects(sending, /store has closed/);
  await saving.promise;
  const disposing = f.app.dispose();
  assert.equal(f.leases[0].closed, false);
  release.resolve(); await rejected; await disposing;
  assert.equal(f.submitted.length, 0);
  assert.equal(store.getSnapshot().outbox.length, 0);
  assert.equal(f.drafts.get('original-view/host/conversation').outbox.length, 0);
  assert.equal(f.leases.every(lease => lease.closed), true);
});

test('a creation dispatched before a lost reply keeps catalog navigation to its saved editor', async t => {
  const f = mutableFixture({ placement: { async acquire(request, owner) {
    if (!request.creation) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    return { kind: 'inline', view: { kind: 'acquired', storage: await f.storage.reopen('inline-editor', () => {}) } };
  } } });
  Object.defineProperty(f.storage, 'catalogViewId', { get: () => 'original-view' });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  await f.app.start();
  f.behavior.create = async () => { throw new Error('Create reply lost'); };
  f.behavior.navigation = async () => { assert.equal(f.created.length, 1); };
  const result = await f.app.create('default');
  assert.equal(result.kind, 'pending');
  assert.deepEqual(f.views.get('original-view/host').route, result.scope);
  assert.deepEqual(f.views.get('inline-editor/host').pendingCreation, { scope: result.scope, agentId: 'default' });
});

test('open restores inline placement when admission is revoked while the destination store hydrates', async t => {
  const target = { ...scope, conversationId: 'target' };
  const f = mutableFixture({ placement: { async acquire(request, owner) {
    return request.scope.conversationId === 'target'
      ? { kind: 'inline', view: { kind: 'acquired', storage: await f.storage.reopen('destination', () => {}) } }
      : { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
  } } });
  t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: scope });
  await f.app.start();
  f.behavior.load = async (selected, viewId) => {
    if (viewId === 'destination' && selected.conversationId === 'target') f.capabilities.open = { kind: 'denied', reason: 'Opening denied' };
  };
  assert.deepEqual(await f.app.open(target), { kind: 'refused', reason: 'Opening denied' });
  assert.equal(f.app.getSnapshot().active, null);
  assert.deepEqual(f.app.getSnapshot().saved.route, scope);
  assert.equal(f.views.get('destination/host')?.route ?? null, null);
  assert.equal(f.feeds.filter(feed => feed.scope.conversationId === 'target').length, 0);
  f.behavior.load = async () => {};
  f.capabilities.open = { kind: 'available', value: true };
  assert.equal((await f.app.open(target)).kind, 'inline');
});

for (const acquired of [false, true]) for (const previousRoute of [null, scope]) test(`open revoked during catalog navigation restores ${previousRoute ? 'previous' : 'empty'} route and ${acquired ? 'acquired' : 'owned'} placement`, async t => {
  const entered = deferred(), release = deferred(), target = { ...scope, conversationId: 'target' };
  const f = mutableFixture({ placement: { async acquire(request, owner) {
    return acquired && request.scope.conversationId === 'target'
      ? { kind: 'inline', view: { kind: 'acquired', storage: await f.storage.reopen('destination', () => {}) } }
      : { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
  } } });
  t.after(async () => { release.resolve(); await f.app.dispose(); });
  f.storage.catalogViewId = 'original-view';
  f.views.set('original-view/host', { ...empty(), route: previousRoute });
  await f.app.start();
  const calls = [];
  f.behavior.continuation = async input => { calls.push(input.scope); return { predecessor: null, carried: null, closure: null, successor: null }; };
  f.behavior.observation = async input => { calls.push(input.scope); return { kind: 'not-applicable' }; };
  f.behavior.navigation = async (_host, selected) => { if (selected.conversationId === 'target') { entered.resolve(); await release.promise; } };
  const opening = f.app.open(target); await entered.promise;
  const callsBeforeRefusal = calls.length;
  f.capabilities.open = { kind: 'denied', reason: 'Opening denied' }; release.resolve();
  assert.deepEqual(await opening, { kind: 'refused', reason: 'Opening denied' });
  assert.deepEqual(f.views.get('original-view/host').route, previousRoute);
  assert.deepEqual(f.app.getSnapshot().saved.route, previousRoute);
  assert.deepEqual(f.app.getSnapshot().active?.scope ?? null, acquired ? null : previousRoute);
  assert.equal(f.views.get('destination/host')?.route ?? null, null);
  assert.equal(f.feeds.filter(feed => feed.scope.conversationId === 'target').length, 0);
  assert.equal(calls.slice(callsBeforeRefusal).filter(selected => selected.conversationId === 'target').length, 0);
  f.capabilities.open = { kind: 'available', value: true };
  assert.equal((await f.app.open(target)).kind, 'inline');
});

for (const captured of [false, true]) test(`disposal drains ${captured ? 'captured' : 'plain'} pre-dispatch cancellation cleanup after submitting publication`, async t => {
  const cleanup = deferred(), release = deferred(), f = gateFixture();
  const offer = { platform: 'desktop', tools: [{ activationId: 'original', definition: { name: 'fixture__echo', description: 'Original' } }] };
  let saved, closed = false, disposed = false, disposing, notifications = 0;
  const store = createConversationStore({ scope, port: f.gate.openPort(scope, f.call.signal), projection: transcriptProjection,
    drafts: { load: async () => null, loadImage: async () => null, save: async next => {
      assert.equal(closed, false);
      if (saved?.outbox.length && !next.outbox.length) { cleanup.resolve(); await release.promise; }
      saved = next;
    } }, createCommandId: () => 'command',
    frontend: captured ? { capture: () => ({ ownerId: 'owner', offer, commit: () => true, release() {} }), canRetry: () => true,
      rejected: id => store.frontendJournal.unavailable(id) } : undefined });
  t.after(async () => { release.resolve(); await store.dispose(); });
  await store.ready;
  store.subscribe(() => {
    if (++notifications !== 2) return;
    f.call.abort();
    queueMicrotask(() => { disposing = store.dispose().then(() => { disposed = true; closed = true; }); });
  });
  const rejected = assert.rejects(store.send('Message'), { name: 'AbortError' });
  await cleanup.promise; await turn();
  assert.equal(f.submissions(), 0);
  assert.equal(disposed, false);
  assert.equal(saved.outbox.length, 1);
  release.resolve(); await rejected; await disposing;
  assert.equal(disposed, true); assert.deepEqual(saved.outbox, []);
  if (captured) assert.equal(saved.frontendSends[0].state, 'unavailable-pending');
});

for (const api of ['adapter', 'session']) for (const prior of [false, true]) for (const mismatch of ['scope', 'command', 'none']) test(`${api} ${prior ? 'prior' : 'direct'} display action validates receipt ${mismatch}`, async () => {
  const requestId = 'current-request', priorId = 'prior-request';
  const receipt = { scope: mismatch === 'scope' ? { ...scope, conversationId: 'another-chat' } : scope,
    clientCommandId: mismatch === 'command' ? 'foreign-command' : `a2ui:${prior ? priorId : requestId}`, state: { kind: 'completed' } };
  const result = { kind: 'receipt', receipt }, value = prior ? { kind: 'prior', requestId: priorId, result } : result;
  const source = createConversationSource({ connection: { a2uiAction: async () => value }, authority: { id: 'fixture' }, capabilities: allAvailable(), readDisplay: async () => [] });
  const action = api === 'adapter'
    ? source.displayAction({ scope, authority: source.authority }, { requestId }, new AbortController().signal)
    : source.session(source.authority).a2uiAction({ scope, requestId });
  if (mismatch !== 'none') await assert.rejects(action, /Receipt identity mismatch/);
  else assert.deepEqual(await action, api === 'adapter' ? { kind: 'available', value } : value);
});
