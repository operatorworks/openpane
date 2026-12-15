import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

test('standalone display reads use the source and denied reads never select a transport scope', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {useDisplayView,DisplayTransportContext} from './packages/react/src/application/display-state.ts';
    const scope={hostId:'host',conversationId:'chat'}; globalThis.reads=0; globalThis.selected=[];
    const transport={subscribe:()=>()=>{},getSnapshot:()=>({displayView:{kind:'none'},deliveryContext:null}),selectScope:scope=>selected.push(scope),refreshDisplay(){}};
    const read=async()=>{reads++;return [{scope,surfaceId:'source-surface'}]};
    function View({denied}) { const display=useDisplayView(scope,{readable:!denied,read});return <p>{JSON.stringify(display.view)}</p>; }
    const owner=createRoot(document.getElementById('root')); globalThis.deny=()=>owner.render(<DisplayTransportContext value={transport}><View denied/></DisplayTransportContext>);owner.render(<View denied={false}/>);
  ` }, bundle: true, write: false, outfile: 'display.js' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto('http://localhost/'); await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
  await page.waitForFunction(() => document.querySelector('p')?.textContent.includes('source-surface'), { timeout: 2000 });
  assert.equal(await page.evaluate(() => reads), 1);
  await page.evaluate(() => deny()); await page.waitForFunction(() => selected.length > 0);
  assert.ok((await page.evaluate(() => selected)).every(scope => scope === null)); assert.equal(await page.evaluate(() => reads), 1);
});

test('standalone conversations allocate distinct accessible composer labels', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
    import {fixtureCapabilities,fixturePresentation} from './tests/application/reference-conversation.jsx';
    const view={draft:'',outbox:[],submitting:[],connection:{kind:'connected'},document:{receipts:{},decisions:{},domain:{messages:[],currentRun:null}}};
    const store=()=>({getSnapshot:()=>view,subscribe:()=>()=>{},setDraft:async()=>{}});
    const actions={capabilities:fixtureCapabilities,presentation:fixturePresentation(),commands:{}};
    const active=id=>({scope:{hostId:'host',conversationId:id},viewId:id,store:store(),agent:{commands:['send'],label:'Fixture',availability:{kind:'ready'},imageInput:{kind:'unsupported',reason:'No images'}}});
    createRoot(document.getElementById('root')).render(<><ConversationView active={active('one')} actions={actions} enabled storageFailure=""/><ConversationView active={active('two')} actions={actions} enabled storageFailure=""/></>);
  ` }, bundle: true, write: false, outfile: 'labels.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**', route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  await page.getByRole('textbox',{name:'Message',exact:true}).nth(1).waitFor();
  const ids=await page.locator('textarea').evaluateAll(nodes=>nodes.map(node=>node.id));
  assert.equal(new Set(ids).size,2); assert.ok(ids.every(Boolean));
});

for (const mode of ['reader', 'transport']) test(`display reader lifecycle: ${mode}`, async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
    import {useDisplayView,DisplayTransportContext} from './packages/react/src/application/display-state.ts';
    import {ExperienceScope} from './packages/react/src/application/ExperienceScope.tsx';
    const scope={hostId:'host',conversationId:'chat'};globalThis.reads=0;
    class Transport {
      snapshot={deliveryContext:null,state:null,diagnostic:null,localBuiltin:false,confirmedGeneration:null,displayView:{kind:'none'}};
      listeners=new Set();subscribe(listener){this.listeners.add(listener);return ()=>this.listeners.delete(listener);}getSnapshot(){return this.snapshot;}
      start(){this.started=true;}close(){} selectScope(){}refreshDisplay(){} async restore(){}
    }
    const connection=new Transport();
    function View({reader}){const {view}=useDisplayView(scope,{readable:true,read:reader});return <p>{view.kind}</p>;}
    const owner=createRoot(document.getElementById('root'));
    globalThis.addReader=()=>flushSync(()=>owner.render(<View reader={async()=>{reads++;return [];}}/>));
    globalThis.withTransport=()=>flushSync(()=>owner.render(<ExperienceScope connection={connection} stageExperience={async()=>null}><View/></ExperienceScope>));
    owner.render(<View/>);
  ` }, bundle:true,write:false,outfile:'reader.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  await page.getByText('none',{exact:true}).waitFor();
  if (mode === 'reader') { await page.evaluate(()=>addReader());
    await page.waitForFunction(()=>reads===1 && document.querySelector('p')?.textContent==='ready',null,{timeout:2000}); return; }
  await page.evaluate(()=>withTransport());await page.locator('[data-experience-phase]').waitFor({timeout:2000});
  await page.getByText('none',{exact:true}).waitFor();assert.deepEqual(errors,[]);
});

test('ambient display transport with foreign publication returns unavailable and never renders foreign surfaces', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {DisplayTransportContext,useDisplayView} from './packages/react/src/application/display-state.ts';
    const scope={hostId:'host',conversationId:'chat'};
    const foreign={scope:{hostId:'host',conversationId:'other'},surfaceId:'foreign-surface',publicationId:'pub-1',revision:1,sequence:1,position:1};
    const snap={deliveryContext:null,state:null,diagnostic:null,localBuiltin:false,confirmedGeneration:null,displayView:{kind:'ready',scope,publications:[foreign],subscriptionId:'sub-1'}};
    const transport={
      subscribe:()=>()=>{},
      getSnapshot:()=>snap,
      selectScope(){},refreshDisplay(){},start(){},close(){},rendered:async()=>{},failed:async()=>{},restore:async()=>{},
    };
    function Probe(){const {view}=useDisplayView(scope,{readable:true});return <pre id="view">{JSON.stringify(view)}</pre>;}
    createRoot(document.getElementById('root')).render(<DisplayTransportContext value={transport}><Probe/></DisplayTransportContext>);
  ` }, bundle: true, write: false, outfile: 'ambient-scope.js' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto('http://localhost/'); await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
  await page.locator('#view').waitFor({ timeout: 2000 });
  const view = JSON.parse(await page.locator('#view').textContent());
  assert.deepEqual(view, { kind: 'unavailable', scope: { hostId: 'host', conversationId: 'chat' }, publications: [], subscriptionId: null, reason: 'Display scope mismatch' });
  assert.deepEqual(errors, []);
});

test('standalone display reader synchronous throw routes to unavailable without unmounting ConversationView', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
    import {fixtureCapabilities,fixturePresentation} from './tests/application/reference-conversation.jsx';
    const scope={hostId:'host',conversationId:'chat'};
    const view={draft:'',outbox:[],submitting:[],connection:{kind:'connected'},document:{receipts:{},decisions:{},domain:{messages:[],currentRun:null}}};
    const store={getSnapshot:()=>view,subscribe:()=>()=>{},setDraft:async()=>{}};
    const actions={capabilities:fixtureCapabilities,presentation:fixturePresentation(),commands:{}};
    const active={scope,viewId:'v1',store,agent:{commands:['send'],label:'Fixture',availability:{kind:'ready'},imageInput:{kind:'unsupported',reason:'No images'}}};
    const displaySession={scope,read(){throw new Error('Display reader is offline');},action:{kind:'unavailable',reason:'No actions'}};
    createRoot(document.getElementById('root')).render(<ConversationView active={active} actions={actions} displaySession={displaySession} enabled storageFailure=""/>);
  ` }, bundle: true, write: false, outfile: 'sync-throw.js' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto('http://localhost/'); await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
  await page.getByText('Display reader is offline', { exact: true }).waitFor({ timeout: 2000 });
  assert.equal(await page.getByRole('textbox', { name: 'Message', exact: true }).count(), 1);
  assert.deepEqual(errors, []);
});

test('ExperienceScope renders on the server without DOM globals', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ExperienceScope } = await import('@openpane/react/application/ExperienceScope');
  const transport = {
    getSnapshot: () => ({ state: null, diagnostic: null, localBuiltin: false, deliveryContext: null, validatedVisual: { kind: 'none' }, confirmedGeneration: null, displayView: { kind: 'none' } }),
    subscribe: () => () => {},
    start() {},
    close() {},
    rendered: async () => {},
    failed: async () => {},
    restore: async () => {},
    selectScope() {},
    refreshDisplay() {},
  };
  const html = renderToStaticMarkup(React.createElement(ExperienceScope, { connection: transport, stageExperience: async () => null }, React.createElement('p', null, 'SSR child')));
  assert.match(html, /SSR child/);
});

test('FIX2 surface retry retains operation identity across request compaction and presence renewal', async t => {
  const { fixtureCheckpoints, fixtures } = await import('../a2ui/browser-harness.mjs');
  const publication = fixtureCheckpoints(fixtures[0])[0].publication;
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
    import {DisplayTransportContext} from './packages/react/src/application/display-state.ts';
    import {fixtureCapabilities,fixturePresentation} from './tests/application/reference-conversation.jsx';
    const publication=${JSON.stringify(publication)}, scope=publication.scope;
    const view={draft:'',outbox:[],submitting:[],connection:{kind:'connected'},document:{receipts:{},decisions:{},domain:{messages:[],currentRun:null}}};
    const store={getSnapshot:()=>view,subscribe:()=>()=>{},setDraft:async()=>{}};
    const active={scope,viewId:'v1',store,agent:{commands:['send'],label:'Fixture',availability:{kind:'ready'},imageInput:{kind:'unsupported',reason:'No images'}}};
    const windowContext={hostId:scope.hostId,profileId:'profile',role:'main',brokerInstance:'browser',label:'main',documentIncarnation:'first',viewId:'v1'};
    let snapshot={deliveryContext:JSON.stringify(windowContext),state:{context:{revision:{installationId:scope.hostId,profileId:'profile',recoveryEpoch:1}},requestEpoch:1},displayView:{kind:'ready',scope,publications:[publication],subscriptionId:'first-sub'}};
    const listeners=new Set();const transport={subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},getSnapshot:()=>snapshot,selectScope(){},refreshDisplay(){}};
    globalThis.calls=[];
    const actions={capabilities:{...fixtureCapabilities,displayRead:{kind:'available'},displayAction:{kind:'available'}},presentation:fixturePresentation(),commands:{},async a2uiAction(input){calls.push(input);return {kind:'not-admitted',requestId:input.requestId,retryIdentity:input.identity};}};
    globalThis.compact=()=>{snapshot={...snapshot,deliveryContext:JSON.stringify({...windowContext,documentIncarnation:'renewed'}),state:{...snapshot.state,requestEpoch:2},displayView:{...snapshot.displayView,subscriptionId:'renewed-sub'}};for(const fn of listeners)fn();};
    createRoot(document.getElementById('root')).render(<DisplayTransportContext value={transport}><ConversationView active={active} actions={actions} enabled storageFailure=""/></DisplayTransportContext>);
  ` }, bundle: true, write: false, outfile: 'action-retry.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  await page.getByRole('button',{name:'Submit',exact:true}).click();
  await page.getByRole('button',{name:'Retry interaction'}).waitFor();
  await page.evaluate(()=>compact());
  await page.getByRole('button',{name:'Retry interaction'}).click();
  await page.waitForFunction(()=>calls.length===2);
  const [first,retry]=await page.evaluate(()=>calls);
  assert.deepEqual(retry.identity,first.identity);
  assert.equal(retry.windowId,'renewed');assert.equal(retry.subscriptionId,'renewed-sub');
});

test('FIX3 reloaded window adopts the retained original retry identity after compaction', async t => {
  const { fixtureCheckpoints, fixtures } = await import('../a2ui/browser-harness.mjs');
  const publication = fixtureCheckpoints(fixtures[0])[0].publication;
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
    import {DisplayTransportContext} from './packages/react/src/application/display-state.ts';
    import {fixtureCapabilities,fixturePresentation} from './tests/application/reference-conversation.jsx';
    const publication=${JSON.stringify(publication)}, scope=publication.scope;
    const view={draft:'',outbox:[],submitting:[],connection:{kind:'connected'},document:{receipts:{},decisions:{},domain:{messages:[],currentRun:null}}};
    const store={getSnapshot:()=>view,subscribe:()=>()=>{},setDraft:async()=>{}};
    const active={scope,viewId:'v1',store,agent:{commands:['send'],label:'Fixture',availability:{kind:'ready'},imageInput:{kind:'unsupported',reason:'No images'}}};
    const windowContext={hostId:scope.hostId,profileId:'profile',role:'main',brokerInstance:'browser',label:'main',documentIncarnation:'first',viewId:'v1'};
    let snapshot={deliveryContext:JSON.stringify(windowContext),state:{context:{revision:{installationId:scope.hostId,profileId:'profile',recoveryEpoch:1}},requestEpoch:2},displayView:{kind:'ready',scope,publications:[publication],subscriptionId:'first-sub'}};
    const listeners=new Set();const transport={subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},getSnapshot:()=>snapshot,selectScope(){},refreshDisplay(){}};
    globalThis.calls=[];globalThis.retained=null;
    const actions={capabilities:{...fixtureCapabilities,displayRead:{kind:'available'},displayAction:{kind:'available'}},presentation:fixturePresentation(),commands:{},async a2uiAction(input){calls.push(input);retained??={...input.identity,operationId:'1:12345678-1234-4234-8234-123456789abc',actionId:'12345678-1234-4234-8234-123456789abc'};return {kind:'not-admitted',requestId:retained.actionId,retryIdentity:retained};}};
    globalThis.compact=()=>{snapshot={...snapshot,deliveryContext:JSON.stringify({...windowContext,documentIncarnation:'renewed'}),state:{...snapshot.state,requestEpoch:2},displayView:{...snapshot.displayView,subscriptionId:'renewed-sub'}};for(const fn of listeners)fn();};
    createRoot(document.getElementById('root')).render(<DisplayTransportContext value={transport}><ConversationView active={active} actions={actions} enabled storageFailure=""/></DisplayTransportContext>);
  ` }, bundle: true, write: false, outfile: 'action-retry.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  await page.getByRole('button',{name:'Submit',exact:true}).click();
  await page.getByRole('button',{name:'Retry interaction'}).waitFor();
  await page.evaluate(()=>compact());
  await page.getByRole('button',{name:'Retry interaction'}).click();
  await page.waitForFunction(()=>calls.length===2);
  const [first,retry]=await page.evaluate(()=>calls);
  assert.notDeepEqual(first.identity,retry.identity);assert.deepEqual(retry.identity,await page.evaluate(()=>retained));assert.equal(retry.identity.operationId,'1:12345678-1234-4234-8234-123456789abc');
  assert.equal(retry.windowId,'renewed');assert.equal(retry.subscriptionId,'renewed-sub');
});
