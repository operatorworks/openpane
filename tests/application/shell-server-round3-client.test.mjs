import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryIdentity, revisionSigningBytes } from '@openpane/shell';
import { ChildUiConnection } from '@openpane/react/application/native-ui-relay';
import { serviceFixture } from '../support/shell-server.mjs';
async function fixture(t) {
  const f = await serviceFixture(); t.after(() => f.close());
  const initial = await f.service.context(f.profile);
  const state = (epoch, generation) => {
    const unsigned = { ...initial.revision, recoveryEpoch: epoch };
    const context = { revision: { ...unsigned, signature: f.options.signer.sign(revisionSigningBytes(unsigned)) }, cursor: { deliveryGeneration: generation, position: 1 } };
    return { version: 1, context, requestEpoch: 1, recoveryGeneration: 1, wakeToken: { instance: 'fixture', counter: 0 },
      selection: { revision: 0, deliveryGeneration: generation, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } }, bundle: null, envelope: null, fault: null, transitions: [], display: null };
  };
  const context = { hostId: 'fixture', profileId: 'profile', brokerInstance: 'broker', role: 'chat', label: 'child', documentIncarnation: 'child', viewId: 'view', scope: { hostId: 'fixture', conversationId: 'conversation' } };
  return { ...f, state, context, verification: async () => value => f.loader.context(value) };
}
async function wait(predicate) { for (let n = 0; n < 100; n++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } assert.fail('Native epoch fixture did not settle'); }
test('native epoch advance invalidates confirmed paint even when counters alias',async t=>{
 const f=await fixture(t), original=globalThis.document;globalThis.document=Object.assign(new EventTarget(),{visibilityState:'visible'});
 let cached=f.state(1,1), reports=0;
 const child=new ChildUiConnection({context:{...f.context,version:1,liveRelay:true},async request(c){if(c.kind==='read-ui')return {state:cached,context:f.context,localBuiltin:false,recoveryFloor:null};if(c.kind==='report-ui')reports++;return {ok:true};}},f.verification);
 t.after(()=>{child.close();globalThis.document=original;});
 child.refresh();await wait(()=>child.getSnapshot().state!==null);await child.rendered(child.getSnapshot().state);
 assert.equal(child.getSnapshot().confirmedGeneration,1);
 cached=f.state(2,1);child.refresh();await wait(()=>child.getSnapshot().state.context.revision.recoveryEpoch===2);
 assert.equal(child.getSnapshot().confirmedGeneration,null);assert.equal(child.getSnapshot().validatedVisual.kind,'none');
 await child.rendered(child.getSnapshot().state);assert.equal(reports,2);
});
test('first signed context retires submitted recovery from an older authority',async t=>{
 const f=await fixture(t), {UiConnection}=await import('@openpane/react/application/ui-connection'),{UI_RECOVERY_KEY,reserveRecovery}=await import('@openpane/react/application/ui-recovery');
 const prior=globalThis.document;globalThis.document=Object.assign(new EventTarget(),{visibilityState:'visible'});t.after(()=>{globalThis.document=prior;});
 const context=epoch=>({version:1,hostId:'fixture',profileId:'profile',revision:0,capabilities:[],fault:null,requestEpoch:1,recoveryGeneration:1,selection:f.state(epoch,1).selection,context:f.state(epoch,1).context});
 const saved=new Map([[UI_RECOVERY_KEY,JSON.stringify({...reserveRecovery(context(1)),submitted:true})]]), storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
 let reads=0;let release;const held=new Promise(r=>{release=r;});
 const child=new UiConnection(async request=>{if(request.op==='context')return context(2);if(request.op==='state'){if(reads++)await held;return f.state(2,1);}throw Error('Unexpected retired recovery request');},undefined,undefined,false,storage,storage,f.verification);
 t.after(()=>{child.close();release();});child.start();await wait(()=>child.getSnapshot().state?.context.revision.recoveryEpoch===2);
 assert.equal(child.getSnapshot().localBuiltin,false);assert.equal(saved.get(UI_RECOVERY_KEY),undefined);assert.equal(child.getSnapshot().diagnostic,null);
});

for (const timing of ['before', 'during']) test(`a captured recovery receipt cannot regress a newer signed authority (${timing})`,async t=>{
 const f=await fixture(t),{UiConnection}=await import('@openpane/react/application/ui-connection'),{reserveRecovery}=await import('@openpane/react/application/ui-recovery');
 const context=epoch=>({version:1,hostId:'fixture',profileId:'profile',revision:0,capabilities:[],fault:null,requestEpoch:1,recoveryGeneration:1,selection:f.state(epoch,1).selection,context:f.state(epoch,1).context});
 const recovery={...reserveRecovery(context(1)),submitted:true},observed=[];let release;const held=new Promise(r=>{release=r;});
 class Connection extends UiConnection {async recovered(_originator,authority){observed.push(authority.revision.recoveryEpoch);if(timing==='during')await held;}}
 const storage={getItem(){return null;},setItem(){},removeItem(){}};
 const child=new Connection(async()=>{throw Error('No replay or dispatch is allowed');},undefined,undefined,false,storage,storage,f.verification);t.after(()=>{release();child.close();});
 child.context=context(timing==='before'?2:1);
 child.recoveryFloor={hostId:'fixture',profileId:'profile',recoveryEpoch:timing==='before'?2:1,generation:0,recoveryGeneration:0};
 child.pendingReceipt={recovery,context:context(1).context,receipt:{identity:deliveryIdentity(context(1).context),requestId:recovery.request.requestId,deliveryGeneration:1,selectionRevision:0,digest:null,requestDigest:'a'.repeat(64),participants:[]}};
 const pending=child.completeRecovery(recovery);
 if(timing==='during'){await wait(()=>observed.length===1);child.context=context(2);child.recoveryFloor={...child.recoveryFloor,recoveryEpoch:2};release();}
 const result=await pending;
 assert.equal(result.kind,'retired-receipt');assert.equal(child.recoveryFloor.recoveryEpoch,2);
 assert.equal(child.pendingReceipt,null);if(timing==='before')assert.deepEqual(observed,[]);
});
