import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { serviceFixture } from '../support/shell-server.mjs';
import { create, scope as originalScope } from '../a2ui/transport-fixture.mjs';
const scope = { ...originalScope, hostId: 'fixture' };
async function fixture(t) {
  const f = await serviceFixture(); t.after(() => f.close());
  const publication = () => ({ identity: f.identity(), scope, expectedRevision: 0, operations: [create()] });
  return { ...f, publication };
}
async function control(t){
 const f=await fixture(t), pub=await f.service.publishDisplay(f.publication());
 const presence={...f.presence(),display:{identity:{...f.profile,recoveryEpoch:1},scope,subscriptionId:'sub',cursor:null}};await f.service.present(presence);
 return {f,presence,request:{identity:{...f.identity(),scope,surfaceId:pub.surfaceId,surfaceRevision:1,actionId:randomUUID()},componentId:'submit',value:'Edited',documentId:'main',incarnation:'main',subscriptionId:'sub'}};
}
test('definite first rejection remains retryable if hidden before a second admission check',async t=>{
 const {f,presence,request}=await control(t);let sends=0;
 await assert.rejects(f.service.action(request,{async receipt(){return null;},async submit(_cmd,a){
  const rejected=await a.withAdmission(()=>({kind:'rejected',reason:'send-awaiting-confirmation'}));assert.equal(rejected.kind,'rejected');
  await f.service.present({...presence,visible:false,presenceSequence:2});
  return a.withAdmission(()=>{sends++;throw Error('Must not admit hidden control');});
 }}));
 await f.service.present({...presence,presenceSequence:3});
 const result=await f.service.action(request,{async receipt(){return null;},async submit(){sends++;return {kind:'rejected',reason:'run-active'};}});
 assert.equal(sends,1);assert.equal(result.action.kind,'not-admitted');
});
test('a second window receives the original identity for definitely rejected retries after compaction',async t=>{
 const {f,request}=await control(t);let commands=[];
 const rejected={async receipt(){return null;},async submit(cmd){commands.push(cmd);return {kind:'rejected',reason:'run-active'};}};
 await f.service.action(request,rejected);await f.service.compact({profile:f.profile,expectedRecoveryEpoch:1,expectedRequestEpoch:1,abandonWaits:true});
 const fresh={...request,identity:{...request.identity,operationId:`2:${randomUUID()}`,actionId:randomUUID()}};
 const replay=await f.service.action(fresh,rejected);assert.equal(replay.action.kind,'not-admitted');
 assert.deepEqual(replay.action.retryIdentity,request.identity);
 await f.service.action({...request,identity:replay.action.retryIdentity},rejected);assert.equal(commands.length,2);assert.deepEqual(commands[1],commands[0]);
 await assert.rejects(f.service.action({...request,value:'changed'},rejected),e=>e.reason==='conflict');
});

test('wire retry identity is complete and fenced to the requested authority and control',async()=>{
 const {parseServiceResponse}=await import('@openpane/contracts/service');
 const scope={hostId:'fixture',conversationId:'conversation'}, id=randomUUID();
 const identity={installationId:'fixture',profileId:'profile',recoveryEpoch:2,operationId:`1:${id}`,scope,surfaceId:'survey',surfaceRevision:1,actionId:id};
 const request={op:'a2ui-action',identity:{...identity,operationId:`2:${randomUUID()}`},scope,surfaceId:'survey',componentId:'submit',revision:1,requestId:id,windowId:'window',subscriptionId:'sub'};
 const value={kind:'not-admitted',requestId:id,retryIdentity:identity};
 assert.deepEqual(parseServiceResponse(request,{ok:true,value}).value,value);
 for(const change of [{recoveryEpoch:1},{profileId:'other'},{installationId:'other'},{scope:{...scope,conversationId:'other'}},{surfaceId:'other'},{surfaceRevision:2},{actionId:randomUUID()}]){
  assert.throws(()=>parseServiceResponse(request,{ok:true,value:{...value,retryIdentity:{...identity,...change}}}));
 }
 assert.throws(()=>parseServiceResponse(request,{ok:true,value:{kind:'not-admitted',requestId:id}}));
});
