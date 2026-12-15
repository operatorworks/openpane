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
