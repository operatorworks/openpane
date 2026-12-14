import assert from 'node:assert/strict';
import test from 'node:test';
import { ServiceError } from '@openpane/core';
import { transcriptProjection } from '@openpane/core/conversation';
import { scope, empty, deferred, fixture } from './controller-fixture.mjs';
import { continuationNotice, earlierLabel } from '@openpane/react/application/continuation-copy';

const none = { predecessor: null, carried: null, closure: null, successor: null };
const carried = { carriedTurns: 2, omittedTurns: 1, uncertainTurns: 0, carriedBytes: 900, limitBytes: 65536 };
const segment = conversationId => ({ ...scope, conversationId });
const snapshotFor = (target, messages = []) => ({
  kind: 'snapshot',
  snapshot: { scope: target, projectionVersion: transcriptProjection.version, cursor: 1, document: { domain: { messages, currentRun: null }, receipts: {}, decisions: {} } },
});
const turn = () => new Promise(resolve => setImmediate(resolve));
async function eventually(predicate, turns = 200) {
  for (let count = 0; count < turns; count++) { if (predicate()) return; await turn(); }
  assert.fail('Condition was not reached');
}
function opened(f, route = scope) {
  f.views.set('original-view/host', { ...empty(), route });
  return f;
}

test('a kept closure masks only failed or stopped reads of its own scope', async t => {
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  await f.app.start(); await turn();
  assert.deepEqual(f.app.getSnapshot().observation.status, { kind: 'concluded', cause: 'cancelled' });
  for (const next of [async () => { throw new Error('Status read lost'); }, async () => ({ kind: 'stopped', reason: 'recovery-failed' })]) {
    f.behavior.observation = next;
    await f.app.open(scope); await turn();
    assert.deepEqual(f.app.getSnapshot().observation.status, { kind: 'concluded', cause: 'cancelled' });
  }
  f.behavior.observation = async () => ({ kind: 'observing' });
  await f.app.open(scope); await turn();
  assert.deepEqual(f.app.getSnapshot().observation.status, { kind: 'observing' });
});

test('opening any segment follows confirmed successors to the newest, then loads earlier segments one watch at a time', async t => {
  const first = segment('first'), second = segment('second'), third = segment('third'), reads = [];
  const views = {
    first: { ...none, closure: 'cancelled', successor: { kind: 'confirmed', scope: second } },
    second: { predecessor: first, carried, closure: 'exhausted', successor: { kind: 'confirmed', scope: third } },
    third: { predecessor: second, carried: { ...carried, omittedTurns: 0 }, closure: null, successor: null },
  };
  const f = opened(fixture(), first); t.after(() => f.app.dispose());
  f.behavior.continuation = async input => { reads.push([input.scope.conversationId, input.action]); return views[input.scope.conversationId] ?? none; };
  await f.app.start();
  assert.deepEqual(f.app.getSnapshot().active.scope, third);
  assert.deepEqual(f.views.get('original-view/host').route, third);
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.boundary));
  assert.deepEqual(f.app.getSnapshot().continuation.boundary, { closure: 'exhausted', carried: views.third.carried });
  assert.equal(f.app.getSnapshot().continuation.more, true);
  assert.deepEqual(f.app.getSnapshot().continuation.earlier, []);
  const actions = f.app.conversationActions(f.app.getSnapshot().active), closes = f.feedCloses();
  const loading = actions.loadEarlierSegment();
  await eventually(() => f.feeds.some(feed => feed.scope.conversationId === 'second'));
  const messages = [{ messageId: 'earlier', revision: 1, role: 'user', text: 'Text from the second segment', complete: true }];
  await f.feeds.find(feed => feed.scope.conversationId === 'second').receive(snapshotFor(second, messages));
  await loading;
  const loaded = f.app.getSnapshot().continuation;
  assert.deepEqual(loaded.earlier, [{ scope: second, messages, boundary: { closure: 'cancelled', carried } }]);
  assert.equal(loaded.more, true);
  assert.equal(f.feedCloses(), closes + 1);
  await f.app.open(second);
  assert.deepEqual(f.app.getSnapshot().active.scope, third);
  assert.deepEqual(reads.filter(([, action]) => action !== 'read'), []);
  assert.deepEqual(f.submitted, []);
});

test('Continue moves to the confirmed successor with the draft, never sends it and never starts twice', async t => {
  const after = segment('after');
  let starts = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.catalog = async cursor => cursor === null ? [segment('a'), scope, segment('z')] : [];
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    if (input.action === 'start') starts++;
    return { ...none, closure: 'cancelled', successor: starts ? { kind: 'confirmed', scope: after } : null };
  };
  await f.app.start();
  const before = f.app.getSnapshot().active;
  assert.equal(f.app.getSnapshot().continuation.arrived, null);
  await before.store.setDraft('Carried only as a draft');
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  assert.equal(f.app.getSnapshot().continuation.view.successor, null);
  await f.app.conversationActions(before).continueConversation();
  assert.equal(starts, 1);
  assert.deepEqual(f.app.getSnapshot().active.scope, after);
  assert.deepEqual(f.views.get('original-view/host').route, after);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Carried only as a draft');
  assert.equal(f.drafts.get('original-view/host/after').draft, 'Carried only as a draft');
  assert.equal(f.drafts.get('original-view/host/conversation').draft, '');
  assert.deepEqual(f.app.getSnapshot().catalog.items.map(item => item.scope.conversationId), ['a', 'after', 'z']);
  assert.equal(f.app.getSnapshot().continuation.arrived, 'continue');
  assert.deepEqual(f.submitted, []);
});

test('text typed while the move runs reaches the new composer even when the draft was empty at the click', async t => {
  const after = segment('after');
  let starts = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    if (input.action === 'start') starts++;
    return { ...none, closure: 'cancelled', successor: starts ? { kind: 'confirmed', scope: after } : null };
  };
  await f.app.start();
  const before = f.app.getSnapshot().active;
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  f.behavior.agentLookup = async value => {
    if (value.conversationId === 'after') void before.store.setDraft('Typed while it moves');
    return f.descriptor();
  };
  await f.app.conversationActions(before).continueConversation();
  assert.deepEqual(f.app.getSnapshot().active.scope, after);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Typed while it moves');
  assert.equal(f.drafts.get('original-view/host/conversation').draft, '');
  assert.deepEqual(f.submitted, []);
});

for (const via of ['open', 'reconnect']) test(`following a confirmed successor on ${via} moves the earlier draft once and never sends it`, async t => {
  const first = segment('first'), second = segment('second');
  let linked = false;
  const f = opened(fixture(), first); t.after(() => f.app.dispose());
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'second') return { predecessor: first, carried, closure: null, successor: null };
    if (input.scope.conversationId !== 'first') return none;
    return { ...none, closure: 'cancelled', successor: linked ? { kind: 'confirmed', scope: second } : null };
  };
  await f.app.start();
  const before = f.app.getSnapshot().active;
  assert.deepEqual(before.scope, first);
  await before.store.setDraft('Left on the first segment');
  if (via === 'open') await f.app.open(segment('elsewhere'));
  linked = true;
  await (via === 'open' ? f.app.open(first) : f.app.reconnect());
  assert.deepEqual(f.app.getSnapshot().active.scope, second);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Left on the first segment');
  assert.equal(f.drafts.get('original-view/host/first').draft, '');
  assert.equal(f.app.getSnapshot().continuation.arrived, null);
  // Once: with the new composer emptied, following the chain again must not bring the draft back.
  await f.app.getSnapshot().active.store.setDraft('');
  await f.app.open(first);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, '');
  assert.deepEqual(f.submitted, []);
});

test('a poll that fires while an earlier segment loads is armed again, so Continuing… still moves once the successor confirms', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const earlier = segment('earlier'), after = segment('after');
  let confirmed = false;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    const id = input.scope.conversationId;
    if (id === 'earlier') return { ...none, closure: 'cancelled', successor: { kind: 'confirmed', scope } };
    if (id === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    return { predecessor: earlier, carried, closure: 'cancelled', successor: confirmed ? { kind: 'confirmed', scope: after } : { kind: 'starting' } };
  };
  await f.app.start();
  await eventually(() => f.app.getSnapshot().continuation?.more === true);
  const loading = f.app.conversationActions(f.app.getSnapshot().active).loadEarlierSegment();
  await eventually(() => f.feeds.some(feed => feed.scope.conversationId === 'earlier'));
  t.mock.timers.tick(500); await turn(); await turn();
  confirmed = true;
  await f.feeds.find(feed => feed.scope.conversationId === 'earlier').receive(snapshotFor(earlier));
  await loading;
  assert.equal(f.app.getSnapshot().continuation.earlier.length, 1);
  assert.equal(f.app.getSnapshot().active.scope.conversationId, 'conversation');
  t.mock.timers.tick(4_000);
  await eventually(() => f.app.getSnapshot().active?.scope.conversationId === 'after');
});

test('a move that keeps failing stops after three tries though reads succeed; Check again only looks up', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const after = segment('after'), actions = [];
  let confirmed = false, lookups = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    actions.push(input.action);
    return { ...none, closure: 'cancelled', successor: confirmed ? { kind: 'confirmed', scope: after } : { kind: 'starting' } };
  };
  f.behavior.agentLookup = async value => {
    if (value.conversationId !== 'after') return f.descriptor();
    lookups++;
    throw new Error('The agent could not be read.');
  };
  await f.app.start();
  await eventually(() => f.app.getSnapshot().continuation?.view?.successor?.kind === 'starting');
  confirmed = true;
  for (let move = 1; move <= 3; move++) {
    t.mock.timers.tick(4_000);
    await eventually(() => lookups === move && !f.app.getSnapshot().busy && f.app.getSnapshot().continuation.action === null);
  }
  const reads = actions.length;
  t.mock.timers.tick(60_000); await turn(); await turn();
  assert.equal(lookups, 3);
  assert.equal(actions.length, reads);
  const stalled = f.app.getSnapshot().continuation;
  assert.equal(stalled.stalled, true);
  assert.deepEqual(continuationNotice(stalled), { status: 'OpenPane could not confirm this continuation yet.', disclosure: false, choices: ['Check again', 'Start a new chat'] });
  await f.app.conversationActions(f.app.getSnapshot().active).checkContinuation();
  assert.deepEqual(actions.slice(reads), ['check']);
  assert.equal(lookups, 4);
  assert.equal(f.app.getSnapshot().continuation.stalled, false);
  assert.equal(actions.includes('start'), false);
});

test('a Check again that fails after a move gave up keeps Check again and Start a new chat', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const after = segment('after');
  let confirmed = false, failing = false, lookups = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    if (failing) throw new Error('Service request timed out');
    return { ...none, closure: 'cancelled', successor: confirmed ? { kind: 'confirmed', scope: after } : { kind: 'starting' } };
  };
  f.behavior.agentLookup = async value => {
    if (value.conversationId !== 'after') return f.descriptor();
    lookups++;
    throw new Error('The agent could not be read.');
  };
  await f.app.start();
  await eventually(() => f.app.getSnapshot().continuation?.view?.successor?.kind === 'starting');
  confirmed = true;
  for (let move = 1; move <= 3; move++) {
    t.mock.timers.tick(4_000);
    await eventually(() => lookups === move && !f.app.getSnapshot().busy && f.app.getSnapshot().continuation.action === null);
  }
  assert.equal(f.app.getSnapshot().continuation.stalled, true);
  const giveUp = { status: 'OpenPane could not confirm this continuation yet.', disclosure: false, choices: ['Check again', 'Start a new chat'] };
  failing = true;
  await f.app.conversationActions(f.app.getSnapshot().active).checkContinuation();
  assert.equal(f.app.getSnapshot().continuation.view.successor.kind, 'confirmed');
  assert.equal(f.app.getSnapshot().continuation.stalled, true);
  assert.deepEqual(continuationNotice(f.app.getSnapshot().continuation), giveUp);
  t.mock.timers.tick(60_000); await turn(); await turn();
  assert.equal(lookups, 3);
});

test('failing reads on a closed chat stop after six tries and leave Check again and Start a new chat', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const actions = [];
  let failing = true;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'failed' });
  f.behavior.continuation = async input => {
    actions.push(input.action);
    if (failing) throw new ServiceError('unavailable', 'Service request timed out');
    return { ...none, closure: 'failed' };
  };
  await f.app.start();
  for (let tick = 0; tick < 10; tick++) { await turn(); await turn(); t.mock.timers.tick(4_000); }
  await eventually(() => f.app.getSnapshot().continuation?.stalled === true);
  t.mock.timers.tick(60_000); await turn(); await turn();
  // One read by the walk to the newest segment, then six by the closed chat's record.
  assert.equal(actions.length, 7);
  const giveUp = { status: 'OpenPane could not confirm this continuation yet.', disclosure: false, choices: ['Check again', 'Start a new chat'] };
  assert.equal(f.app.getSnapshot().continuation.view, null);
  assert.deepEqual(continuationNotice(f.app.getSnapshot().continuation), giveUp);
  const actionsFor = f.app.conversationActions(f.app.getSnapshot().active);
  await actionsFor.checkContinuation();
  assert.deepEqual(actions.slice(7), ['check', 'read']);
  assert.equal(f.app.getSnapshot().continuation.error, 'Service request timed out');
  assert.deepEqual(continuationNotice(f.app.getSnapshot().continuation), giveUp);
  failing = false;
  await actionsFor.checkContinuation();
  assert.deepEqual(actions.slice(9), ['check']);
  assert.equal(actions.includes('start'), false);
  assert.deepEqual(continuationNotice(f.app.getSnapshot().continuation).choices, ['Continue', 'Start a new chat']);
});

test('a loop of continuation links ends the walk with an error instead of reopening without end', async t => {
  const next = { a: segment('b'), b: segment('c'), c: segment('a') };
  let reads = 0;
  const f = opened(fixture(), segment('a')); t.after(() => f.app.dispose());
  f.behavior.continuation = async input => { reads++; return { ...none, closure: 'cancelled', successor: { kind: 'confirmed', scope: next[input.scope.conversationId] } }; };
  await f.app.start();
  assert.equal(f.app.getSnapshot().active, null);
  assert.equal(f.app.getSnapshot().error, 'The continuations of this chat form a loop, so its newest conversation cannot be opened.');
  assert.equal(reads, 3);
});

test('an earlier segment that cannot load says so and offers Show earlier messages again', async t => {
  const first = segment('first'), second = segment('second');
  const f = opened(fixture(), second); t.after(() => f.app.dispose());
  f.behavior.continuation = async input => input.scope.conversationId === 'second'
    ? { predecessor: first, carried, closure: null, successor: null }
    : { ...none, closure: 'cancelled', successor: input.scope.conversationId === 'first' ? { kind: 'confirmed', scope: second } : null };
  await f.app.start();
  await eventually(() => f.app.getSnapshot().continuation?.more === true);
  assert.equal(earlierLabel(f.app.getSnapshot().continuation), 'Show earlier messages');
  const loading = f.app.conversationActions(f.app.getSnapshot().active).loadEarlierSegment();
  assert.equal(earlierLabel(f.app.getSnapshot().continuation), 'Loading earlier messages…');
  await eventually(() => f.feeds.some(feed => feed.scope.conversationId === 'first'));
  f.feeds.find(feed => feed.scope.conversationId === 'first').finish({ reason: 'The conversation feed ended.' });
  await loading;
  const failed = f.app.getSnapshot().continuation;
  assert.equal(failed.earlierError, 'Earlier messages could not load. The conversation feed ended.');
  assert.deepEqual(failed.earlier, []);
  assert.equal(earlierLabel(failed), 'Show earlier messages');
});

test('a timed-out start is not a failure while a later read shows starting; polling moves once it confirms', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const after = segment('after');
  let confirmed = false, starts = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'failed' });
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === 'after') return { predecessor: scope, carried, closure: null, successor: null };
    if (input.action === 'start') { starts++; throw new ServiceError('unavailable', 'Service request timed out'); }
    return { ...none, closure: 'failed', successor: starts === 0 ? null : confirmed ? { kind: 'confirmed', scope: after } : { kind: 'starting' } };
  };
  await f.app.start();
  const before = f.app.getSnapshot().active;
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  await f.app.conversationActions(before).continueConversation();
  assert.deepEqual(f.app.getSnapshot().continuation.view.successor, { kind: 'starting' });
  assert.equal(f.app.getSnapshot().continuation.error, '');
  assert.equal(f.app.getSnapshot().error, '');
  t.mock.timers.tick(500); await turn(); await turn();
  assert.equal(f.app.getSnapshot().active, before);
  confirmed = true;
  t.mock.timers.tick(1000);
  await eventually(() => f.app.getSnapshot().active?.scope.conversationId === 'after');
  assert.equal(starts, 1);
});

test('an invalid start shows the host reason and never polls or retries', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let starts = 0, reads = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  f.behavior.continuation = async input => {
    if (input.action === 'start') { starts++; throw new ServiceError('invalid', 'Only a concluded provider conversation without frontend tool activity can be continued.'); }
    reads++;
    return { ...none, closure: 'cancelled' };
  };
  await f.app.start();
  await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  const active = f.app.getSnapshot().active;
  await f.app.conversationActions(active).continueConversation();
  const settled = reads;
  t.mock.timers.tick(30_000); await turn(); await turn();
  assert.equal(reads, settled);
  assert.equal(f.app.getSnapshot().continuation.error, 'Only a concluded provider conversation without frontend tool activity can be continued.');
  assert.equal(f.app.getSnapshot().continuation.action, null);
  assert.equal(f.app.getSnapshot().continuation.view.successor, null);
  assert.equal(f.app.getSnapshot().active, active);
  assert.equal(starts, 1);
});

test('Start a new chat uses the ordinary create flow with the same agent and moves only the draft, with text typed while it runs', async t => {
  let starts = 0;
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.captured.set(scope.conversationId, f.descriptor('other'));
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'exhausted' });
  f.behavior.continuation = async input => { if (input.action !== 'read') starts++; return { ...none, closure: 'exhausted' }; };
  await f.app.start();
  const before = f.app.getSnapshot().active;
  assert.equal(before.agent.id, 'other');
  await before.store.setDraft('My own context');
  f.behavior.create = async () => { void before.store.setDraft('My own context, typed while it opens'); };
  await f.app.conversationActions(before).startNewChat();
  assert.equal(f.created.length, 1);
  assert.deepEqual(f.selected, ['other']);
  assert.deepEqual(f.app.getSnapshot().active.scope, f.created[0]);
  assert.equal(f.app.getSnapshot().continuation.arrived, 'new-chat');
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'My own context, typed while it opens');
  assert.equal(f.drafts.get('original-view/host/conversation').draft, '');
  assert.equal(starts, 0);
  assert.deepEqual(f.submitted, []);
});

for (const action of ['continueConversation', 'startNewChat']) test(`${action} retains its exact pending placement and settles a later refusal`, async t => {
  let separate = false, pending;
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!separate) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    pending = { kind: 'pending', scope: request.scope, reason: 'Waiting for assigned editor' }; return pending;
  } } }));
  t.after(() => f.app.dispose());
  const successor = segment('successor');
  f.behavior.observation = async () => ({ kind: 'concluded', cause: 'cancelled' });
  let started = false;
  f.behavior.continuation = async input => {
    if (input.action === 'start') started = true;
    return input.scope.conversationId === scope.conversationId ? { ...none, closure: 'cancelled', successor: started ? { kind: 'confirmed', scope: successor } : null } : none;
  };
  await f.app.start(); await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  const original = f.app.getSnapshot().active; separate = true;
  await f.app.conversationActions(original)[action]();
  assert.ok(pending); assert.equal(f.app.getSnapshot().lastPlacement, pending);
  assert.equal(f.app.getSnapshot().active, original);
  assert.equal(f.app.settlePlacement(pending, { kind: 'refused', reason: 'Destination could not open' }), true);
  assert.equal(f.app.getSnapshot().lastPlacement.kind, 'refused');
  assert.equal(f.app.getSnapshot().error, 'Destination could not open');
  if (action === 'continueConversation') assert.equal(f.app.getSnapshot().continuation.error, 'Destination could not open');
});

for (const kind of ['detached', 'pending', 'refused']) test(`automatic continuation keeps its ${kind} outcome after source quiesce`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const successor = segment('quiesced-successor'); let ready = false, placements = 0, outcome;
  const restoredRead = deferred();
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!ready) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    placements++;
    await owner.quiesce();
    outcome = kind === 'detached' ? { kind, scope: request.scope, label: 'successor-child' }
      : kind === 'pending' ? { kind, scope: request.scope, reason: 'Waiting for successor editor' }
        : { kind, reason: 'Successor transfer refused' };
    return outcome;
  } } }));
  t.after(() => f.app.dispose());
  const confirmed = { ...none, closure: 'cancelled', successor: { kind: 'confirmed', scope: successor } };
  f.behavior.continuation = async input => {
    if (input.scope.conversationId !== scope.conversationId) return none;
    if (ready && placements) return restoredRead.promise;
    return ready ? confirmed : { ...none, closure: 'cancelled', successor: { kind: 'starting' } };
  };
  await f.app.start(); await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  await f.app.getSnapshot().active.store.setDraft('Preserve the source composer');
  ready = true;
  t.mock.timers.tick(1000);
  await eventually(() => outcome && !f.app.getSnapshot().busy);
  assert.equal(f.app.getSnapshot().continuation.error, kind === 'detached' ? 'Continuation opened in its own window.' : outcome.reason);
  const notice = continuationNotice(f.app.getSnapshot().continuation);
  if (kind !== 'refused') {
    assert.equal(notice.status, kind === 'detached' ? 'Continuation opened in its own window.' : outcome.reason);
    assert.deepEqual(notice.choices, [], 'a pending or completed placement offers no disabled recovery action');
  }
  restoredRead.resolve(confirmed);
  for (let count = 0; count < 10; count++) { t.mock.timers.tick(4000); await turn(); }
  assert.equal(placements, 1, 'automatic reads never place the already handled successor again');
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Preserve the source composer');
  if (kind === 'pending') {
    assert.equal(f.app.settlePlacement(outcome, { kind: 'refused', reason: 'Successor editor unavailable' }), true);
    assert.equal(f.app.getSnapshot().continuation.error, 'Successor editor unavailable');
  }
  if (kind === 'refused') assert.equal(f.app.getSnapshot().continuation.stalled, true);
  assert.deepEqual(f.submitted, []);
});

test('an older continuation settles without replacing a newer pending chat request',async t=>{
  let separate=false,started=false;const pending=[];
  const f=opened(fixture({placement:{async acquire(request,owner){if(!separate)return{kind:'inline',view:{kind:'owned',viewId:owner.storage.viewId}};const result={kind:'pending',scope:request.scope,reason:'Waiting for main'};pending.push(result);return result;}}}));t.after(()=>f.app.dispose());
  const successor=segment('successor');f.behavior.observation=async()=>({kind:'concluded',cause:'cancelled'});
  f.behavior.continuation=async input=>{if(input.action==='start')started=true;return input.scope.conversationId===scope.conversationId?{...none,closure:'cancelled',successor:started?{kind:'confirmed',scope:successor}:null}:none;};
  await f.app.start();await eventually(()=>Boolean(f.app.getSnapshot().continuation?.view));const original=f.app.getSnapshot().active;separate=true;
  await f.app.conversationActions(original).continueConversation();await f.app.conversationActions(original).startNewChat();assert.equal(pending.length,2);
  assert.equal(f.app.settlePlacement(pending[0],{kind:'refused',reason:'First destination refused'}),true);assert.equal(f.app.getSnapshot().lastPlacement,pending[1]);assert.equal(f.app.getSnapshot().continuation.error,'First destination refused');
  await f.app.conversationActions(original).continueConversation();assert.equal(pending.length,3);assert.deepEqual(f.created,[]);
});

for(const removed of [false,true])test(`inline continuation copies a whole phrase and ${removed?'retains the source if its copy is removed':'clears only after the copy is saved'}`,async t=>{
  const f=opened(fixture());t.after(()=>f.app.dispose());const successor=segment('successor');let started=false;
  f.behavior.continuation=async input=>{if(input.action==='start')started=true;return input.scope.conversationId===scope.conversationId?{...none,closure:'cancelled',successor:started?{kind:'confirmed',scope:successor}:null}:none;};
  f.behavior.observation=async()=>({kind:'concluded',cause:'cancelled'});await f.app.start();await eventually(()=>Boolean(f.app.getSnapshot().continuation?.view));
  const original=f.app.getSnapshot().active;await original.store.setDraft('note');f.drafts.set('original-view/host/successor',{version:3,scope:successor,draft:'notebook',draftRevision:1,outbox:[],frontendSends:[],image:null});
  let changed=false;f.behavior.write=async()=>{const active=f.app.getSnapshot().active;if(removed&&!changed&&active&&active.scope.conversationId==='successor'&&active.store.getSnapshot().draft==='note\n\nnotebook'){changed=true;await active.store.setDraft('');}};
  await f.app.conversationActions(original).continueConversation();
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft,removed?'':'note\n\nnotebook');assert.equal(f.drafts.get('original-view/host/conversation').draft,removed?'note':'');assert.deepEqual(f.submitted,[]);
});

test('restart after a copy preserves both drafts until the user can review the saved predecessor',async t=>{
  const f=opened(fixture());f.storage.catalogViewId='original-view';t.after(()=>f.app.dispose());const successor=segment('successor');let started=false;
  const continuation=async input=>{if(input.action==='start')started=true;return input.scope.conversationId===scope.conversationId?{...none,closure:'cancelled',successor:started?{kind:'confirmed',scope:successor}:null}:none;};
  f.behavior.continuation=continuation;f.behavior.observation=async()=>({kind:'concluded',cause:'cancelled'});await f.app.start();await eventually(()=>Boolean(f.app.getSnapshot().continuation?.view));
  const original=f.app.getSnapshot().active;await original.store.setDraft('note');f.drafts.set('original-view/host/successor',{version:3,scope:successor,draft:'notebook',draftRevision:1,outbox:[],frontendSends:[],image:null});
  const entered=Promise.withResolvers(),release=Promise.withResolvers();let held=false;
  f.behavior.write=async()=>{const active=f.app.getSnapshot().active;if(!held&&active?.scope.conversationId==='successor'&&active.store.getSnapshot().draft==='note\n\nnotebook'){held=true;entered.resolve();await release.promise;}};
  const moving=f.app.conversationActions(original).continueConversation();
  try{
    await entered.promise;assert.equal(f.views.get('original-view/host').route.conversationId,'conversation');
    const restarted=fixture();restarted.storage.catalogViewId='original-view';t.after(()=>restarted.app.dispose());for(const[key,value]of f.views)restarted.views.set(key,structuredClone(value));for(const[key,value]of f.drafts)restarted.drafts.set(key,structuredClone(value));restarted.behavior.continuation=continuation;
    await restarted.app.start();assert.equal(restarted.app.getSnapshot().active.scope.conversationId,'successor');assert.equal(restarted.app.getSnapshot().active.store.getSnapshot().draft,'note\n\nnotebook');assert.equal(restarted.drafts.get('original-view/host/conversation').draft,'note');assert.equal(restarted.app.getSnapshot().savedDraftRecovery.text,'note');assert.deepEqual(restarted.submitted,[]);
  }finally{release.resolve();await moving;}
});

test('a replacement creation with a lost reply retains its source draft reference across controller restart', async t => {
  const f = opened(fixture()); await f.app.start();
  const before = f.app.getSnapshot().active; await before.store.setDraft('Carry after the lost create reply');
  f.behavior.create = async () => { throw new Error('Creation reply lost'); };
  await f.app.conversationActions(before).startNewChat();
  const saved = f.app.getSnapshot().saved;
  assert.deepEqual(saved.pendingCreation.carryFrom, scope); assert.equal(saved.route.conversationId, scope.conversationId);
  const views = [...f.views], drafts = [...f.drafts]; await f.app.dispose();
  const restored = fixture(); for (const entry of views) restored.views.set(...entry); for (const entry of drafts) restored.drafts.set(...entry);
  t.after(() => restored.app.dispose()); await restored.app.start(); await restored.app.recoverCreation();
  assert.equal(restored.app.getSnapshot().active.scope.conversationId, saved.pendingCreation.scope.conversationId);
  assert.equal(restored.app.getSnapshot().active.store.getSnapshot().draft, 'Carry after the lost create reply');
  assert.equal(restored.drafts.get(`original-view/host/${scope.conversationId}`).draft, '');
  assert.equal(restored.app.getSnapshot().active.store.getSnapshot().outbox.length, 0);
  assert.equal(restored.app.getSnapshot().saved.pendingCreation, null);
});

test('opening a predecessor leaves its unsent text in place when the newest composer already contains other text', async t => {
  const f = opened(fixture()); t.after(() => f.app.dispose()); let follow = false; const successor = segment('occupied-successor');
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId && follow ? { ...none, successor: { kind: 'confirmed', scope: successor } } : none;
  await f.app.start(); await f.app.getSnapshot().active.store.setDraft('note');
  f.drafts.set('original-view/host/occupied-successor', { version: 3, scope: successor, draft: 'notebook', draftRevision: 1, outbox: [], frontendSends: [], image: null });
  follow = true; const placement = await f.app.open(scope); assert.equal(placement.kind, 'inline');
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'notebook'); assert.equal(f.drafts.get('original-view/host/conversation').draft, 'note'); assert.equal(f.app.getSnapshot().savedDraftRecovery.kind, 'continued'); assert.equal(f.app.getSnapshot().savedDraftRecovery.text, 'note'); assert.deepEqual(f.submitted, []);
});

test('opening a predecessor drains a successor edit before deciding whether its composer is empty', async t => {
  const successor = segment('editing-successor'), f = fixture(); t.after(() => f.app.dispose());
  f.views.set('original-view/host', { ...empty(), route: successor });
  f.drafts.set('original-view/host/conversation', { version: 3, scope, draft: 'Earlier unsent text', draftRevision: 1, outbox: [], frontendSends: [], image: null });
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId ? { ...none, successor: { kind: 'confirmed', scope: successor } } : none;
  await f.app.start(); const active = f.app.getSnapshot().active;
  let release, entered; const gate = new Promise(resolve => { release = resolve; }), saving = new Promise(resolve => { entered = resolve; }); let held = false;
  f.behavior.write = async () => { if (!held) { held = true; entered(); await gate; } };
  const edit = active.store.setDraft('Newer successor edit'); await saving;
  const opening = f.app.open(scope); await turn(); release(); await Promise.all([edit, opening]);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Newer successor edit');
  assert.equal(f.app.getSnapshot().savedDraftRecovery.text, 'Earlier unsent text'); assert.equal(f.drafts.get('original-view/host/conversation').draft, 'Earlier unsent text');
});

for (const failure of ['placement-throws', 'post-acquire-view-read']) test(`quiesced continuation ${failure} keeps the automatic move bound`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let ready = false, placements = 0, failRead = false;
  const successor = segment('bounded-successor');
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!ready) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    placements++; await owner.quiesce();
    if (failure === 'placement-throws') throw new Error('Placement failed after quiesce');
    failRead = true; return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
  } } }));
  t.after(() => f.app.dispose());
  f.behavior.read = async () => { if (failRead) { failRead = false; throw new Error('Destination view transaction interrupted'); } };
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId
    ? { ...none, closure: 'cancelled', successor: ready ? { kind: 'confirmed', scope: successor } : { kind: 'starting' } } : none;
  await f.app.start(); await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  await f.app.getSnapshot().active.store.setDraft('Keep source across bounded failures'); ready = true;
  for (let n = 0; n < 20; n++) { t.mock.timers.tick(4000); await turn(); await turn(); }
  assert.equal(placements, 3, 'only three automatic placement attempts are admitted');
  assert.equal(f.app.getSnapshot().continuation.stalled, true);
  assert.ok(continuationNotice(f.app.getSnapshot().continuation).choices.includes('Check again'));
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Keep source across bounded failures');
  assert.deepEqual(f.submitted, []);
});

test('explicit carry survives a quiesced install failure and later automatic retry into an occupied draft', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let started = false, placements = 0, failRead = false;
  const successor = segment('occupied-successor');
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!started) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    placements++;
    if (placements === 1) { await owner.quiesce(); failRead = true; }
    return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
  } } }));
  t.after(() => f.app.dispose());
  f.behavior.read = async () => { if (failRead) { failRead = false; throw new Error('Destination view transaction interrupted'); } };
  f.behavior.continuation = async input => {
    if (input.action === 'start') started = true;
    return input.scope.conversationId === scope.conversationId
      ? { ...none, closure: 'cancelled', successor: started ? { kind: 'confirmed', scope: successor } : null } : none;
  };
  f.drafts.set('original-view/host/occupied-successor', { version: 3, scope: successor, draft: 'Destination text', draftRevision: 1, image: null, outbox: [], frontendSends: [] });
  await f.app.start(); await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  await f.app.getSnapshot().active.store.setDraft('Source text');
  await f.app.conversationActions(f.app.getSnapshot().active).continueConversation();
  t.mock.timers.tick(4000);
  await eventually(() => f.app.getSnapshot().active?.scope.conversationId === successor.conversationId && !f.app.getSnapshot().busy);
  assert.equal(placements, 2);
  assert.equal(f.app.getSnapshot().active.store.getSnapshot().draft, 'Source text\n\nDestination text');
  assert.equal(f.drafts.get('original-view/host/conversation').draft, '');
  assert.deepEqual(f.submitted, []);
});

test('late predecessor reply yields to the exact pending successor placement', async t => {
  let sourceReads = 0, placements = 0, pending;
  const predecessorRead = deferred(), predecessorEntered = deferred(), predecessor = segment('held-predecessor'), successor = segment('held-successor');
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (request.scope.conversationId === scope.conversationId) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    placements++; pending = { kind: 'pending', scope: request.scope, reason: 'Waiting for exact placement' }; return pending;
  } } }));
  t.after(() => f.app.dispose());
  f.behavior.continuation = async input => {
    if (input.scope.conversationId === predecessor.conversationId) { predecessorEntered.resolve(); return predecessorRead.promise; }
    if (input.scope.conversationId !== scope.conversationId) return none;
    return ++sourceReads === 1 ? { ...none, successor: { kind: 'starting' } }
      : { predecessor, carried: null, closure: 'cancelled', successor: { kind: 'confirmed', scope: successor } };
  };
  await f.app.start(); await predecessorEntered.promise;
  await f.app.conversationActions(f.app.getSnapshot().active).checkContinuation();
  const first = pending; assert.equal(placements, 1);
  predecessorRead.resolve(none); await turn(); await turn();
  assert.equal(placements, 1, 'the resumed background read cannot place over the pending result');
  assert.equal(f.app.getSnapshot().lastPlacement, first);
  assert.equal(f.app.settlePlacement(first, { kind: 'refused', reason: 'First placement unavailable' }), true);
});

test('settled successor refusal exposes a working Check again action', async t => {
  let started = false, placements = 0, pending;
  const successor = segment('retryable-successor');
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!started) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    placements++; pending = { kind: 'pending', scope: request.scope, reason: 'Waiting for successor' }; return pending;
  } } }));
  t.after(() => f.app.dispose());
  f.behavior.continuation = async input => {
    if (input.action === 'start') started = true;
    return input.scope.conversationId === scope.conversationId
      ? { ...none, closure: 'cancelled', successor: started ? { kind: 'confirmed', scope: successor } : null } : none;
  };
  await f.app.start(); await eventually(() => Boolean(f.app.getSnapshot().continuation?.view));
  await f.app.conversationActions(f.app.getSnapshot().active).continueConversation();
  assert.equal(f.app.settlePlacement(pending, { kind: 'refused', reason: 'Destination declined' }), true);
  assert.ok(continuationNotice(f.app.getSnapshot().continuation).choices.includes('Check again'));
  await f.app.conversationActions(f.app.getSnapshot().active).checkContinuation();
  assert.equal(placements, 2);
});

for (const placement of ['detached', 'pending']) test(`restored source history remains usable after ${placement} successor placement`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const predecessor = segment('history-predecessor'), successor = segment('history-successor');
  let ready = false, outcome;
  const f = opened(fixture({ placement: { async acquire(request, owner) {
    if (!ready) return { kind: 'inline', view: { kind: 'owned', viewId: owner.storage.viewId } };
    await owner.quiesce();
    outcome = placement === 'detached' ? { kind: 'detached', scope: request.scope, label: 'history-child' }
      : { kind: 'pending', scope: request.scope, reason: 'Waiting for history child' };
    return outcome;
  } } }));
  t.after(() => f.app.dispose());
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId
    ? { predecessor, carried, closure: 'cancelled', successor: ready ? { kind: 'confirmed', scope: successor } : { kind: 'starting' } } : none;
  await f.app.start(); await eventually(() => f.app.getSnapshot().continuation?.more);
  ready = true; t.mock.timers.tick(1000);
  await eventually(() => outcome && !f.app.getSnapshot().busy);
  assert.equal(f.app.getSnapshot().continuation.more, true);
  const loading = f.app.conversationActions(f.app.getSnapshot().active).loadEarlierSegment();
  await turn();
  const feed = f.feeds.find(item => item.scope.conversationId === predecessor.conversationId);
  assert.ok(feed, 'the advertised earlier history opens a transcript feed');
  if (placement === 'pending') assert.equal(f.app.settlePlacement(outcome, { kind: 'detached', scope: successor, label: 'history-child' }), true);
  const messages = [{ messageId: 'earlier-history', revision: 1, role: 'user', text: 'Earlier source history', complete: true }];
  await feed.receive(snapshotFor(predecessor, messages));
  await loading;
  assert.equal(f.app.getSnapshot().continuation.action, null);
  assert.deepEqual(f.app.getSnapshot().continuation.earlier, [{ scope: predecessor, messages, boundary: null }]);
  assert.deepEqual(f.submitted, []);
});

test('disposal closes and settles an earlier-segment watch awaiting its first snapshot', async t => {
  const f = opened(fixture()); t.after(() => f.app.dispose());
  f.behavior.continuation = async input => input.scope.conversationId === scope.conversationId ? { ...none, predecessor: segment('previous'), carried } : none;
  await f.app.start(); await eventually(() => f.app.getSnapshot().continuation?.more);
  let settled = false;
  const loading = f.app.conversationActions(f.app.getSnapshot().active).loadEarlierSegment().then(() => { settled = true; });
  await eventually(() => f.feeds.some(feed => feed.scope.conversationId === 'previous'));
  const closes = f.feedCloses(); await f.app.dispose(); await turn();
  assert.ok(f.feedCloses() >= closes + 2, 'active and earlier watches close');
  assert.equal(settled, true); await loading;
});
