import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createExperienceBundle } from '@openpane/shell/experience';
import { parseShellUiContext, parseShellUiClientSnapshot } from '@openpane/shell';
import { openUiShell } from '../../apps/host/build/tsc/ui-shell.js';
import { UiService } from '../../apps/host/build/tsc/ui-service.js';
import { serviceFixture } from '../support/shell-server.mjs';
import { create, scope as fixtureScope } from '../a2ui/transport-fixture.mjs';

async function fixture(t) {
  const keys = await serviceFixture(); t.after(() => keys.close());
  const directory = await mkdtemp(join(tmpdir(), 'openpane-ui-facade-'));
  const shell = await openUiShell({ directory, installationId: 'fixture', fixed: { candidate: keys.candidate(), releasePublicKey: keys.options.releasePublicKey },
    authorization: { async authorize() {}, async actionActor() { return 'owner'; } } });
  const facade = new UiService(shell, () => ({ items: [], after: null }));
  t.after(async () => { await facade.close(); await rm(directory, { recursive: true, force: true }); });
  const id = () => `1:${randomUUID()}`;
  return { facade, shell, id, verify: value => shell.loader.context(value) };
}
test('composition facade returns verified context, delegates selection and reports current signed snapshot', async t => {
  const f = await fixture(t), context = await f.facade.context();
  assert.deepEqual(parseShellUiContext(context, f.verify), context);
  const bundle = createExperienceBundle({ schemaVersion: 2, id: 'facade', label: 'Facade', theme: { density: 'comfortable', mode: 'system', light: {}, dark: {} },
    presentation: { home: { kind: 'stack', panes: ['conversations', 'conversation'] }, transcript: 'bubbles', navigation: 'rail', chats: 'inline',
      chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } }, stylesheet: null, assets: [] }, null, []);
  const selected = await f.facade.apply(context.context, f.id(), 0, bundle);
  const snapshot = await f.facade.snapshot('absent');
  assert.deepEqual(parseShellUiClientSnapshot(snapshot, f.verify), snapshot);
  assert.equal(snapshot.context.revision.signature, selected.context.revision.signature);
  assert.equal(snapshot.bundle.digest, bundle.digest);
  assert.deepEqual(await f.facade.bundle(bundle.digest), bundle);
  const refreshed = await f.facade.refresh(selected.context, f.id(), 1);
  assert.deepEqual(refreshed.context.revision, selected.context.revision);
  assert(refreshed.context.cursor.deliveryGeneration > selected.context.cursor.deliveryGeneration);
});
test('facade display hint wakes a waiting poll without changing signed selection or durable feed', async t => {
  const f = await fixture(t), context = await f.facade.context(), token = f.facade.wakeToken();
  let woke = false;
  const waiting = f.facade.wait(context.context, token, 2000).then(() => { woke = true; });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(woke, false);
  const scope = { ...fixtureScope, hostId: 'fixture' };
  await f.facade.publishDisplay(context.context, { scope, publicationId: f.id(), expectedRevision: 0, operations: [create()] });
  await waiting;
  assert.equal(woke, true);
  assert.notDeepEqual(f.facade.wakeToken(), token);
  assert.deepEqual((await f.facade.context()).context, context.context);
  assert.equal((await f.facade.readDisplay(context.context, { identity: { ...f.shell.profile, recoveryEpoch: 1 }, scope, subscriptionId: 'subscriber', cursor: null })).publications.length, 1);
});
test('state polls use signed afterContext and per-process wake tokens', async t => {
  const f = await fixture(t), context = await f.facade.context();
  const { parseUiRequest } = await import('../../apps/host/build/tsc/ui-protocol.js');
  const window = { hostId: 'fixture', profileId: context.profileId, role: 'main', brokerInstance: 'browser', label: 'main', documentIncarnation: 'main', viewId: 'main' };
  const request = { op: 'state', authority: context.context, context: window, visible: true, presenceSequence: 1, afterContext: null, wakeToken: null, waitMs: 0 };
  const first = await f.facade.execute(parseUiRequest(request));
  assert.deepEqual(first.wakeToken, f.facade.wakeToken());
  assert.throws(() => parseUiRequest({ ...request, after: 0 }), /Unexpected/);
  let completed = false;
  const waiting = f.facade.execute(parseUiRequest({ ...request, presenceSequence: 2, afterContext: first.context, wakeToken: first.wakeToken, waitMs: 2000 })).then(value => { completed = true; return value; });
  await new Promise(resolve => setTimeout(resolve, 15)); assert.equal(completed, false);
  await f.facade.publishDisplay(context.context, { scope: { ...fixtureScope, hostId: 'fixture' }, publicationId: f.id(), expectedRevision: 0, operations: [create()] });
  const second = await waiting;
  assert.deepEqual(second.context, first.context); assert.notDeepEqual(second.wakeToken, first.wakeToken);
  const start = Date.now();
  await f.facade.execute(parseUiRequest({ ...request, presenceSequence: 3, afterContext: second.context, wakeToken: { ...second.wakeToken, instance: 'retired' }, waitMs: 2000 }));
  assert(Date.now() - start < 1000);
});

test('FIX1 display failure remains scoped and relay budget is shared',async t=>{
 const f=await fixture(t), ctx=await f.facade.context();
 const window={hostId:'fixture',profileId:ctx.profileId,role:'main',brokerInstance:'browser',label:'main',documentIncarnation:'main',viewId:'main'};
 const subscription={identity:{...f.shell.profile,recoveryEpoch:1},scope:{...fixtureScope,hostId:'fixture'},subscriptionId:'sub',cursor:null};
 f.facade.readDisplay=async()=>{throw new Error('Conversation is unavailable');};
 const state=await f.facade.execute({op:'state',authority:ctx.context,context:window,visible:true,presenceSequence:1,afterContext:null,wakeToken:null,waitMs:0,display:subscription});assert.equal(state.display.kind,'unavailable');
 let total=0;f.facade.readDisplay=async(_c,s,limits)=>{assert.ok(limits.bytes<=512*1024-total);const text='x'.repeat(Math.max(0,limits.bytes-2000));total+=text.length;return {text,identity:s.identity};};
 const children=Array.from({length:4},(_,i)=>({context:{...window,role:'chat',scope:subscription.scope,label:'child'+i,documentIncarnation:'child'+i},visible:true,presenceSequence:1,display:{...subscription,subscriptionId:'sub'+i}}));
 const reply=await f.facade.execute({op:'relay',authority:ctx.context,main:window,children,departed:[]});assert.ok(Buffer.byteLength(JSON.stringify(reply))<1024*1024);
 assert.deepEqual(reply.children.map(child=>child.incarnation),children.map(child=>child.context.documentIncarnation));
 total=0;
 const next=await f.facade.execute({op:'relay',authority:ctx.context,main:window,children:children.map(child=>({...child,presenceSequence:2})),departed:[]});
 assert.deepEqual(next.children.map(child=>child.incarnation),children.map(child=>child.context.documentIncarnation));
});

for (const scenario of ['retired', 'budget', 'refusal']) test(`FIX2 relay ${scenario}`, async t => {
 const f=await fixture(t), ctx=await f.facade.context();
 const { ShellRefusal } = await import('@openpane/shell-server');
 const main={hostId:'fixture',profileId:ctx.profileId,role:'main',brokerInstance:'browser',label:'main',documentIncarnation:'main',viewId:'main'};
 await f.facade.present(ctx.context,main,true,1,false,null);
 const subscription={identity:{...f.shell.profile,recoveryEpoch:scenario==='retired'?0:1},scope:{...fixtureScope,hostId:'fixture'},subscriptionId:'sub',cursor:null};
 const children=Array.from({length:2},(_,i)=>({context:{...main,role:'chat',scope:subscription.scope,label:'child'+i,documentIncarnation:'child'+i},visible:true,presenceSequence:1,display:{...subscription,subscriptionId:'sub'+i}}));
 const request={op:'relay',authority:ctx.context,main,children,departed:[]};
 if(scenario==='retired'){
  const reply=await f.facade.execute(request);assert.equal(reply.context.revision.recoveryEpoch,1);assert.equal(reply.children[0].display,null);
 }else if(scenario==='budget'){
  const reads=[];f.facade.readDisplay=async(_c,s,limits)=>{reads.push(s.subscriptionId);if(limits.bytes<512*1024)throw new ShellRefusal('limit','Display page budget exhausted');return {kind:'snapshot',publications:[],padding:'x'.repeat(470000)};};
  const reply=await f.facade.execute(request);assert.equal(reply.children[0].display.kind,'page');assert.equal(reply.children[1].display,null);
  const next=await f.facade.execute({...request,children:children.map(c=>({...c,presenceSequence:2}))});assert.equal(next.children[1].display.kind,'page');assert.equal(next.children[0].display,null);assert.deepEqual(reads,['sub0','sub1','sub1','sub0']);
 }else{
  for(const reason of ['stale','denied']){
   f.facade.readDisplay=async()=>{throw new ShellRefusal(reason,'injected refusal');};
   await assert.rejects(f.facade.execute({...request,children:children.map(c=>({...c,presenceSequence:reason==='stale'?1:2}))}),e=>e.reason===reason);
  }
 }
});

test('native relay publishes restored authority before the child replaces its retired subscription', async t => {
 const keys=await serviceFixture();t.after(()=>keys.close());
 const directory=await mkdtemp(join(tmpdir(),'native-relay-recovery-'));
 const input={directory,installationId:'fixture',fixed:{candidate:keys.candidate(),releasePublicKey:keys.options.releasePublicKey},authorization:{async authorize(){},async actionActor(){return 'owner';}}};
 let facade=new UiService(await openUiShell(input),()=>({items:[],after:null}));
 t.after(async()=>{await facade.close();await rm(directory,{recursive:true,force:true});});
 const initial=await facade.context(), main={hostId:'fixture',profileId:initial.profileId,role:'main',brokerInstance:'browser',label:'main',documentIncarnation:'main',viewId:'main'};
 const subscription={identity:{installationId:'fixture',profileId:initial.profileId,recoveryEpoch:1},scope:{...fixtureScope,hostId:'fixture'},subscriptionId:'child-sub',cursor:null};
 const child={context:{...main,role:'chat',scope:subscription.scope,label:'child',documentIncarnation:'child'},visible:true,presenceSequence:1,display:subscription};
 await facade.present(initial.context,main,true,1,false,null);
 await facade.execute({op:'relay',authority:initial.context,main,children:[child],departed:[]});
 await facade.close();
 facade=new UiService(await openUiShell({...input,restore:{snapshot:null,restoreId:'native-restore'}}),()=>({items:[],after:null}));
 const current=await facade.context();assert.equal(current.context.revision.recoveryEpoch,2);
 await facade.present(current.context,main,true,2,false,null);
 const relay=children=>facade.execute({op:'relay',authority:current.context,main,children,departed:[]});
 const reset=await relay([{...child,presenceSequence:2}]);
 assert.equal(reset.context.revision.recoveryEpoch,2);assert.equal(reset.children[0].display,null);
 const resumed=await relay([{...child,presenceSequence:3,display:{...subscription,identity:{...subscription.identity,recoveryEpoch:2}}}]);
 assert.equal(resumed.children[0].display.kind,'page');assert.equal(resumed.children[0].display.page.identity.recoveryEpoch,2);
});
