import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ServiceConnectionLost } from '@openpane/core';
import { transcriptProjection } from '@openpane/core/conversation';
import { CONVERSATION_FEATURES, ConversationUnavailable, createConversationSource } from '@openpane/react/source';
import { createConversationStore } from '@openpane/react/store';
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
  assert.match(modulesHtml, /<fieldset disabled="" class="customization-modules">/);
  assert.match(modulesHtml, /Read-only source/);
});
