import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { serviceFixture } from '../support/shell-server.mjs';
import { create, scope as originalScope, update } from '../a2ui/transport-fixture.mjs';
const scope = { ...originalScope, hostId: 'fixture' };
async function fixture(t) {
  const f = await serviceFixture(); t.after(() => f.close());
  const publication = () => ({ identity: f.identity(), scope, expectedRevision: 0, operations: [create()] });
  return { ...f, publication };
}
test('display CAS, body replay and history are independent of selection and rollback atomically', async t => {
  const f = await fixture(t), request = f.publication(), before = await f.service.context(f.profile);
  const published = await f.service.publishDisplay(request);
  assert.deepEqual(await f.service.publishDisplay(request), published);
  assert.deepEqual(await f.service.context(f.profile), before);
  await assert.rejects(f.service.publishDisplay({ ...request, operations: [update()] }), error => error.reason === 'conflict');
  await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  assert.deepEqual((await f.service.latestDisplay(f.profile, scope, published.surfaceId)).revision, 1);
  const snapshot = structuredClone(f.state);
  f.fail('publication'); await assert.rejects(f.service.publishDisplay({ ...request, identity: f.identity(), expectedRevision: 1, operations: [update()] }), /Injected/); f.fail(null);
  assert.deepEqual(f.state, snapshot);
  const subscription = { identity: { ...f.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null };
  const page = await f.service.readDisplay(f.profile, 1, subscription);
  assert.equal(page.publications.length, 1); assert.equal(page.publications[0].revision, 1);
  await f.service.publishDisplay({ ...request, identity: f.identity(), expectedRevision: 1, operations: [update()] });
  const changes = await f.service.readDisplay(f.profile, 1, { ...subscription, cursor: page.next });
  assert.equal(changes.changes.length, 1); assert.equal(changes.changes[0].publication.revision, 2);
});
test('lost action response reconciles original reservation and command without sending again', async t => {
  const f = await fixture(t); const published = await f.service.publishDisplay(f.publication());
  const presence = { ...f.presence(), display: { identity: { ...f.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null } };
  await f.service.present(presence);
  const identity = { ...f.identity(), scope, surfaceId: published.surfaceId, surfaceRevision: 1, actionId: randomUUID() };
  const request = { identity, componentId: 'submit', value: 'Edited', documentId: 'main', incarnation: 'main', subscriptionId: 'sub' };
  let receipt = null, sends = 0;
  const conversation = { async receipt() { return receipt; }, async submit(command, admission) {
    await admission.withAdmission(() => { sends++; receipt = { scope, clientCommandId: command.clientCommandId, hostOperationId: 'fixture-operation', sequence: 1, state: { kind: 'pending' } }; });
    throw new Error('Lost reply');
  } };
  await assert.rejects(f.service.action(request, conversation), /Lost reply/);
  assert.equal(sends, 1);
  const recovered = await f.service.action(request, conversation);
  assert.equal(recovered.action.kind, 'receipt'); assert.equal(sends, 1);
  await f.service.refresh({ identity: f.identity(), expectedSequence: 0 });
  await f.service.action(request, conversation); assert.equal(sends, 1);
});
test('publication changed during async action recheck cannot cross synchronous conversation admission', async t => {
  const f = await fixture(t); const published = await f.service.publishDisplay(f.publication());
  await f.service.present({ ...f.presence(), display: { identity: { ...f.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null } });
  const request = { identity: { ...f.identity(), scope, surfaceId: published.surfaceId, surfaceRevision: 1, actionId: randomUUID() }, componentId: 'submit', value: 'Edited', documentId: 'main', incarnation: 'main', subscriptionId: 'sub' };
  let admitted = false;
  const conversation = { async receipt() { return null; }, async submit(_command, admission) {
    await f.service.publishDisplay({ ...f.publication(), expectedRevision: 1, operations: [update()] });
    return admission.withAdmission(() => { admitted = true; throw new Error('Unexpected admission'); });
  } };
  await assert.rejects(f.service.action(request, conversation), /revision changed/);
  assert.equal(admitted, false);
});
test('journal survives SQL rollback before dispatch and unresolved retries never submit', async t => {
  const f = await fixture(t), published = await f.service.publishDisplay(f.publication());
  await f.service.present({ ...f.presence(), display: { identity: { ...f.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'sub', cursor: null } });
  const request = { identity: { ...f.identity(), scope, surfaceId: published.surfaceId, surfaceRevision: 1, actionId: randomUUID() }, componentId: 'submit', value: 'Edited', documentId: 'main', incarnation: 'main', subscriptionId: 'sub' };
  let sends = 0;
  const conversation = { async receipt() { return null; }, async submit() { sends++; throw new Error('Must not submit'); } };
  f.fail('operation'); await assert.rejects(f.service.action(request, conversation), /Injected operation/); f.fail(null);
  for (const retry of [request, { ...request, identity: { ...f.identity(), ...request.identity, operationId: f.identity().operationId, actionId: randomUUID() } }]) {
    const result = await f.service.action(retry, conversation);
    assert.equal(result.action.kind, 'in-flight'); assert.equal(result.action.requestId, request.identity.actionId);
  }
  assert.equal(sends, 0);
});

test('compaction preserves current publication replay/status before request retirement but never recovery fencing', async t => {
  const f = await fixture(t), first = f.publication();
  await f.service.publishDisplay(first);
  const second = { ...first, identity: f.identity(), expectedRevision: 1, operations: [update()] };
  const receipt = await f.service.publishDisplay(second);
  await f.service.compact({ expectedRecoveryEpoch: 1, profile: f.profile, expectedRequestEpoch: 1, abandonWaits: true });
  assert.deepEqual(await f.service.publishDisplay(second), receipt);
  assert.deepEqual(await f.service.displayStatus(second.identity, scope), receipt);
  await assert.rejects(f.service.displayStatus(first.identity, scope), error => error.reason === 'stale');
  await assert.rejects(f.service.publishDisplay({ ...second, operations: [create()] }), error => error.reason === 'conflict');
  await assert.rejects(f.service.displayStatus({ ...second.identity, recoveryEpoch: 0 }, scope), error => error.reason === 'stale');
  await assert.rejects(f.service.publishDisplay({ ...second, identity: { ...second.identity, recoveryEpoch: 0 } }), error => error.reason === 'stale');
});

for(const variant of ['rejection','terminal','compaction','invalid-id','oversize']) test(`FIX1 action ${variant}`,async t=>{
 const f=await fixture(t), pub=await f.service.publishDisplay(f.publication());
 await f.service.present({...f.presence(),display:{identity:{...f.profile,recoveryEpoch:1},scope,subscriptionId:'sub',cursor:null}});
 const request={identity:{...f.identity(),scope,surfaceId:pub.surfaceId,surfaceRevision:1,actionId:variant==='invalid-id'?'x'.repeat(205):randomUUID()},componentId:'submit',value:variant==='oversize'?'x'.repeat(20000):'Edited',documentId:'main',incarnation:'main',subscriptionId:'sub'};
 let receipt=null,sends=0,blocked=variant==='rejection';
 const conversation={async receipt(){return receipt;},async submit(cmd,admission){if(blocked)return {kind:'rejected',reason:'send-awaiting-confirmation'};return admission.withAdmission(()=>{sends++;receipt={scope,clientCommandId:cmd.clientCommandId,hostOperationId:'operation',sequence:1,state:{kind:'pending'}};return {kind:'receipt',receipt};});}};
 if(variant==='invalid-id'){await assert.rejects(f.service.action(request,conversation));assert.equal(sends,0);return;}
 if(variant==='oversize'){await assert.rejects(f.service.action(request,conversation),e=>e.name==='ShellRefusal'&&e.reason==='limit');return;}
 await f.service.action(request,conversation);
 if(variant==='rejection'){blocked=false;assert.equal((await f.service.action(request,conversation)).action.kind,'receipt');assert.equal(sends,1);}
 if(variant==='terminal'){receipt={...receipt,state:{kind:'completed'}};assert.equal((await f.service.action(request,conversation)).receipt.outcome.kind,'committed');}
 if(variant==='compaction'){await f.service.compact({profile:f.profile,expectedRecoveryEpoch:1,expectedRequestEpoch:1,abandonWaits:true});assert.equal((await f.service.action(request,conversation)).action.kind,'receipt');await f.service.status(request.identity);await assert.rejects(f.service.action({...request,value:'changed'},conversation),e=>e.reason==='conflict');assert.equal(sends,1);}
});

for (const scenario of ['status', 'retry-check', 'ownership', 'pre-admission']) test(`FIX2 action ${scenario}`, async t => {
 const f = await fixture(t), pub = await f.service.publishDisplay(f.publication());
 await f.service.present({...f.presence(), display:{identity:{...f.profile,recoveryEpoch:1},scope,subscriptionId:'sub',cursor:null}});
 const request={identity:{...f.identity(),scope,surfaceId:pub.surfaceId,surfaceRevision:1,actionId:randomUUID()},componentId:'submit',value:'Edited',documentId:'main',incarnation:'main',subscriptionId:'sub'};
 const retained=()=>f.options.admission.run(f.profile,()=>f.options.actionJournal.action(f.profile,request.identity.actionId));
 let sends=0;
 const rejected={async receipt(){return null;},async submit(){return {kind:'rejected',reason:'run-active'};}};
 if(scenario==='ownership'){
  f.fail('operation');await assert.rejects(f.service.action(request,rejected),/Injected/);f.fail(null);
  await assert.rejects(f.service.refresh({identity:request.identity,expectedSequence:0}),e=>e.reason==='conflict');
  await assert.rejects(f.service.prune({identity:request.identity,keep:0}),e=>e.reason==='conflict');
  assert.equal((await f.service.action(request,rejected)).action.kind,'in-flight');
 }else if(scenario==='pre-admission'){
  await assert.rejects(f.service.action(request,{async receipt(){return null;},async submit(_cmd,a){await f.service.publishDisplay({...f.publication(),expectedRevision:1,operations:[update()]});return a.withAdmission(()=>{sends++;throw Error('unexpected');});}}),/revision changed/);
  assert.equal((await retained()).admission,'not-admitted');assert.equal(sends,0);
 }else{
  await f.service.action(request,rejected);
  if(scenario==='status'){
   assert.equal((await f.service.status(request.identity)).action.kind,'not-admitted');
   const other={...request,identity:{...request.identity,operationId:f.identity().operationId,actionId:randomUUID()}};
   assert.equal((await f.service.action(other,rejected)).action.kind,'not-admitted');
   await f.service.compact({profile:f.profile,expectedRecoveryEpoch:1,expectedRequestEpoch:1,abandonWaits:true});
   assert.equal((await f.service.status(request.identity)).action.kind,'not-admitted');
  }else{
   await f.service.publishDisplay({...f.publication(),expectedRevision:1,operations:[update()]});
   await assert.rejects(f.service.action(request,{...rejected,async submit(_cmd,a){return a.withAdmission(()=>{sends++;});}}),/revision changed/);
   assert.equal((await retained()).admission,'not-admitted');assert.equal(sends,0);
  }
 }
});
