import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { serviceFixture } from '../support/shell-server.mjs';

async function fixture(t, options) { const f = await serviceFixture(options); t.after(() => f.close()); return f; }
test('selection CAS, exact replay and shared operation namespace survive committed snapshots', async t => {
  const f = await fixture(t), before = await f.service.context(f.profile), identity = f.identity();
  const request = { identity, expectedSequence: before.revision.sequence, candidate: f.candidate() };
  const [a, b] = await Promise.allSettled([f.service.select(request), f.service.select({ ...request, identity: f.identity() })]);
  assert.equal(a.status, 'fulfilled'); assert.equal(b.status, 'rejected');
  assert.deepEqual(await f.service.select(request), a.value);
  assert.deepEqual(await f.service.status(identity), a.value);
  await assert.rejects(f.service.refresh({ identity, expectedSequence: before.revision.sequence }), error => error.reason === 'conflict');
  assert.equal((await f.service.context(f.profile)).revision.sequence, 1);
});
for (const point of ['content', 'profile', 'operation', 'outbox', 'commit']) test(`selection rolls back every record after ${point} failure`, async t => {
  const f = await fixture(t), before = structuredClone(f.state), request = { identity: f.identity(), expectedSequence: 0, candidate: f.candidate() };
  f.fail(point); await assert.rejects(f.service.select(request), /Injected/); f.fail(null);
  assert.deepEqual(f.state, before);
  assert.equal((await f.service.select(request)).receipt.sequence, 1);
});
test('refresh retains the exact signed selection and advances durable delivery/feed position', async t => {
  const f = await fixture(t), before = await f.service.context(f.profile), controller = new AbortController();
  const feed = f.service.watch({ kind: 'current', profile: f.profile }, controller.signal);
  assert.equal((await feed.next()).value.kind, 'snapshot');
  const result = await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  assert.deepEqual(result.context.revision, before.revision);
  assert.equal(result.context.cursor.position, before.cursor.position + 1);
  const event = (await feed.next()).value; assert.equal(event.kind, 'change'); assert.deepEqual(event.context, result.context);
  controller.abort(); assert.equal((await feed.next()).done, true);
});
test('only current visible paint can earn an acknowledgement in the frozen incarnation cohort', async t => {
  const f = await fixture(t), visible = f.presence(), hidden = f.presence('hidden', false);
  await f.service.present(visible); await f.service.present(hidden);
  const result = await f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate() });
  const ack = presence => ({ ...Object.fromEntries(['installationId', 'profileId', 'recoveryEpoch', 'sequence', 'shellArtifactHash', 'experienceHash'].map(key => [key, result.context.revision[key]])), deliveryGeneration: result.context.cursor.deliveryGeneration,
    documentId: presence.documentId, incarnation: presence.incarnation, visual: 'painted', placement: 'inline' });
  await assert.rejects(f.service.acknowledge(ack(visible)), /paint/);
  await assert.rejects(f.service.recordPaint({ context: result.context, documentId: hidden.documentId, incarnation: hidden.incarnation }), /visible/);
  await f.service.recordPaint({ context: result.context, documentId: visible.documentId, incarnation: visible.incarnation });
  const pending = await f.service.acknowledge(ack(visible));
  assert.equal(pending.receipt.outcome.kind, 'pending');
  const late = f.presence('late'); await f.service.present(late);
  await f.service.recordPaint({ context: result.context, documentId: late.documentId, incarnation: late.incarnation });
  await assert.rejects(f.service.acknowledge(ack(late)), /frozen/);
  await f.service.present({ ...hidden, visible: true, presenceSequence: 2 });
  await f.service.recordPaint({ context: result.context, documentId: hidden.documentId, incarnation: hidden.incarnation });
  assert.equal((await f.service.acknowledge(ack(hidden))).receipt.outcome.kind, 'committed');
});
test('compaction expires ordinary replay while preserving reserved builtin exact replay', async t => {
  const f = await fixture(t), ordinary = { identity: f.identity(), expectedSequence: 0 };
  await f.service.refresh(ordinary);
  const reserved = { identity: { ...f.identity(), operationId: 'recovery:1:00000000-0000-0000-0000-000000000001' }, expectedSequence: 0, expectedBuiltinRecoveryGeneration: 1 };
  const restored = await f.service.restoreBuiltin(reserved);
  assert.equal((await f.service.compact({ expectedRecoveryEpoch: 1, profile: f.profile, expectedRequestEpoch: 1, abandonWaits: false })).requestEpoch, 2);
  await assert.rejects(f.service.status(ordinary.identity), error => error.reason === 'stale');
  assert.deepEqual(await f.service.restoreBuiltin(reserved), restored);
  await assert.rejects(f.service.restoreBuiltin({ ...reserved, identity: { ...reserved.identity, operationId: 'recovery:1:00000000-0000-0000-0000-000000000002' } }), error => error.reason === 'stale');
  const newIdentity = { ...f.identity(), operationId: '2:00000000-0000-0000-0000-000000000003' };
  await f.service.refresh({ identity: newIdentity, expectedSequence: restored.context.revision.sequence });
});
test('selection signing failure cannot commit content, head, replay or outbox', async t => {
  const f = await fixture(t), before = structuredClone(f.state), original = f.options.signer.sign;
  f.options.signer.sign = () => { throw new Error('Signer refused'); };
  await assert.rejects(f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate() }), /Signer refused/);
  f.options.signer.sign = original; assert.deepEqual(f.state, before);
});
test('reserved builtin restore remains available after ordinary operation capacity fills', async t => {
  const f = await fixture(t);
  f.options.limits.operations = 1;
  await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  await assert.rejects(f.service.refresh({ identity: f.identity(), expectedSequence: 0 }), error => error.reason === 'limit');
  const result = await f.service.restoreBuiltin({ identity: { ...f.identity(), operationId: 'recovery:1:00000000-0000-0000-0000-000000000001' }, expectedSequence: 0, expectedBuiltinRecoveryGeneration: 1 });
  assert.equal(result.context.revision.experienceHash, null); assert.equal(result.context.revision.sequence, 1);
});
test('restart retires unfinished documents, preserves exact replay and starts with a coherent watch snapshot', async t => {
  const f = await fixture(t); await f.service.present(f.presence());
  const request = { identity: f.identity(), expectedSequence: 0, candidate: f.candidate() };
  const selected = await f.service.select(request);
  assert.equal(selected.receipt.outcome.kind, 'pending');
  await f.restart();
  const replayed = await f.service.select(request);
  assert.deepEqual(replayed.context, selected.context); assert.equal(replayed.delivery.participants[0].visual.kind, 'departed');
  const controller = new AbortController(), feed = f.service.watch({ kind: 'resume', context: selected.context }, controller.signal);
  const event = (await feed.next()).value;
  assert.equal(event.kind, 'snapshot'); assert.deepEqual(event.context, selected.context);
  controller.abort(); await feed.return();
});
test('shared argv preserves supplied authority and refuses maintenance restore and implicit restamping', async t => {
  const f = await fixture(t), { decodeUiArgv } = await import('../../packages/shell-server/dist/argv.js'), context = await f.service.context(f.profile);
  const operation = f.identity();
  const args = ['experience', 'refresh', '--request-id', operation.operationId, '--expected-revision', '0', '--ui-context-json', JSON.stringify(context)];
  const decoded = decodeUiArgv(args);
  assert.equal(decoded.identity.recoveryEpoch, context.revision.recoveryEpoch);
  assert.equal(decoded.identity.operationId, operation.operationId);
  assert.throws(() => decodeUiArgv(args.slice(0, -2)), /ui-context-json/);
  assert.throws(() => decodeUiArgv(['maintenance', 'restore', '--snapshot', 'fixture']), /Unknown option|Unsupported/);
});
async function experience(id, chats = 'inline') {
  const { createExperienceBundle } = await import('@openpane/shell/experience');
  return createExperienceBundle({ schemaVersion: 2, id, label: id, theme: { density: 'comfortable', mode: 'system', light: {}, dark: {} },
    presentation: { home: { kind: 'stack', panes: ['conversations', 'conversation'] }, transcript: 'bubbles', navigation: 'rail', chats,
      chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } }, stylesheet: null, assets: [] }, null, []);
}
const acknowledgement = (context, presence, placement = 'inline') => ({ ...Object.fromEntries(['installationId', 'profileId', 'recoveryEpoch', 'sequence', 'shellArtifactHash', 'experienceHash'].map(key => [key, context.revision[key]])),
  deliveryGeneration: context.cursor.deliveryGeneration, documentId: presence.documentId, incarnation: presence.incarnation, visual: 'painted', placement });
test('late native placement requires exact reserved binding and independent child paint', async t => {
  const f = await fixture(t), main = { ...f.presence(), nativePlacement: true };
  await f.service.present(main);
  const result = await f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate(await experience('separate', 'separate')) });
  const transition = result.delivery.participants.find(item => item.slot.kind === 'transition').slot;
  await f.service.recordPaint({ context: result.context, documentId: 'main', incarnation: 'main' });
  await f.service.acknowledge(acknowledgement(result.context, main));
  const scope = { hostId: 'fixture', conversationId: 'conversation' }, target = { scope, viewId: 'child', label: 'child', nativeTransitionId: 'binding', bindingRevision: 2 };
  await f.service.reservePlacement({ context: result.context, documentId: 'main', incarnation: 'main', operationId: result.receipt.identity.operationId, transitionId: transition.transitionId, target });
  const child = { ...f.presence('child'), context: { ...f.presence('child').context, role: 'chat', scope }, placement: { nativeTransitionId: 'binding', bindingRevision: 2 } };
  await f.service.relay({ main: { ...main, presenceSequence: 2 }, children: [child], departed: [] });
  await assert.rejects(f.service.acknowledge(acknowledgement(result.context, child, 'placed')), /paint/);
  await f.service.recordPaint({ context: result.context, documentId: 'child', incarnation: 'child' });
  const final = await f.service.acknowledge(acknowledgement(result.context, child, 'placed'));
  assert.equal(final.delivery.participants.find(item => item.slot.kind === 'transition').placement.kind, 'ready');
  assert.equal(final.receipt.outcome.kind, 'committed');
});
test('superseded unpainted content remains pinned until its document paints a replacement', async t => {
  const f = await fixture(t); await f.service.present(f.presence());
  const first = await f.service.select({ identity: f.identity(), expectedSequence: 0, candidate: f.candidate(await experience('first')) });
  const second = await f.service.select({ identity: f.identity(), expectedSequence: 1, candidate: f.candidate(await experience('second')) });
  const retained = await f.service.prune({ identity: f.identity(), keep: 0 });
  assert(!retained.removed.includes(first.context.revision.experienceHash));
  await f.service.recordPaint({ context: second.context, documentId: 'main', incarnation: 'main' });
  const removed = await f.service.prune({ identity: f.identity(), keep: 0 });
  assert(removed.removed.includes(first.context.revision.experienceHash));
  assert(!removed.removed.includes(second.context.revision.experienceHash));
});

test('exported service conformance passes the async adapter and rejects dropped outbox writes', async t => {
  const { runShellServiceConformance } = await import('@openpane/shell-server/conformance');
  for (const broken of [false, true]) {
    const f = await serviceFixture({}, { dropOutbox: broken }); t.after(() => f.close());
    const run = () => runShellServiceConformance({ profile: f.profile, service: f.service, candidate: f.candidate(), identity: f.identity, async reopen() { await f.restart(); return f.service; } });
    if (broken) await assert.rejects(run(), /conformance failed/); else await run();
  }
});

test('FIX1 prior process pins expire after restart',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());await f.service.present(f.presence());await f.service.select({identity:f.identity(),expectedSequence:0,candidate:f.candidate()});
 await f.restart();f.options.clock.now=()=>1000000;await f.service.prune({identity:f.identity(),keep:0});
 assert.equal(f.state.values().next().value.pins.size,0);
});
test('FIX1 source selection authorizes before builder and replays without builder',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());let calls=0,denied=true;
 f.options.authorization.authorize=async()=>{if(denied)throw new Error('Denied');};f.options.build.build=async()=>{calls++;if(calls>1)throw new Error('source gone');return f.candidate();};
 const req={identity:f.identity(),expectedSequence:0,sourceReference:'opaque'};
 await assert.rejects(f.service.select(req),/Denied/);assert.equal(calls,0);denied=false;const first=await f.service.select(req);assert.deepEqual(await f.service.select(req),first);assert.equal(calls,1);
});
test('FIX1 retained hash selection needs no source',async t=>{
 const f=await serviceFixture();t.after(()=>f.close());const bundle=(await import('../application/experience-test-support.mjs')).experienceBundle({id:'hash-rollback'});
 const first=await f.service.select({identity:f.identity(),expectedSequence:0,candidate:f.candidate(bundle)});
 await f.service.restoreBuiltin({identity:{...f.identity(),operationId:`recovery:1:${randomUUID()}`},expectedSequence:1,expectedBuiltinRecoveryGeneration:1});
 const back=await f.service.select({identity:f.identity(),expectedSequence:2,shellArtifactHash:first.context.revision.shellArtifactHash,experienceHash:bundle.digest});assert.equal(back.context.revision.experienceHash,bundle.digest);
});

test('FIX2 late paint respects ordinary pin capacity and prune accepts recovery headroom', async t=>{
 const f=await fixture(t);f.options.limits={...f.options.limits,pins:2};
 for(const name of ['one','two'])await f.service.present(f.presence(name));
 const selected=await f.service.refresh({identity:f.identity(),expectedSequence:0});
 await f.service.present(f.presence('three'));
 await assert.rejects(f.service.recordPaint({context:selected.context,documentId:'three',incarnation:'three'}),e=>e.reason==='limit');
 const restored=await f.service.restoreBuiltin({identity:{...f.identity(),operationId:`recovery:1:${randomUUID()}`},expectedSequence:0,expectedBuiltinRecoveryGeneration:1});
 assert.ok([...f.state.values()][0].pins.size>2);
 await f.service.prune({identity:f.identity(),keep:0});
 await f.service.recordPaint({context:restored.context,documentId:'one',incarnation:'one'});
});
