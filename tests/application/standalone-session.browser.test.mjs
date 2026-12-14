import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

for (const mode of ['theme', 'receiver', 'action', 'denied', 'foreign', 'ambient', 'foreign-ambient', 'replace', 'late-replace', 'foreign-publication']) test(`standalone conversation retains embedding ${mode}`, async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
    import {DisplayTransportContext} from './packages/react/src/application/display-state.ts';
    import {ThemeScope} from './packages/react/src/primitives/desktop.tsx';
    import {fixtureCapabilities,fixturePresentation} from './tests/application/reference-conversation.jsx';
    import {A2UI_CATALOG_ID} from '@openpane/core/a2ui';
    const scope={hostId:'host',conversationId:'chat'};
    const operation={version:'1.0',createSurface:{surfaceId:'surface',catalogId:A2UI_CATALOG_ID,components:[{id:'root',component:'Button',label:'Standalone action',action:{event:{name:'select',context:{itemId:'item'}}}}],dataModel:{}}};
    const publication={scope,surfaceId:'surface',publicationId:'publication',revision:1,sequence:1,position:1,publishedAtMs:1,digest:'a'.repeat(64),event:{type:'ACTIVITY_SNAPSHOT',activityType:'a2ui-surface',replace:true,messageId:'message',content:{a2ui_operations:[operation]}}};
    const view={draft:'',outbox:[],submitting:[],connection:{kind:'connected'},document:{receipts:{},decisions:{},domain:{messages:[],currentRun:null}}};
    const active={scope,viewId:'view',store:{getSnapshot:()=>view,subscribe:()=>()=>{},setDraft:async()=>{}},agent:{commands:['send'],label:'Fixture',availability:{kind:'ready'},imageInput:{kind:'unsupported',reason:'No images'}}};
    const mode=${JSON.stringify(mode)};globalThis.dispatched=[];globalThis.reads=0;
    const actions={capabilities:{...fixtureCapabilities,displayAction:{kind:'available',value:true}},presentation:fixturePresentation(),commands:{},readDisplay:async()=>[publication]};
    let displaySession={scope:mode.startsWith('foreign') && mode!=='foreign-publication'?{...scope,conversationId:'other'}:scope,read:async signal=>{reads++;globalThis.oldSignal=signal;if(mode==='late-replace')return new Promise(resolve=>globalThis.resolveOld=()=>resolve([publication]));return [{...publication,scope:mode==='foreign-publication'?{...scope,conversationId:'other'}:scope}];},action:mode==='denied'?{kind:'denied',reason:'Read-only surface'}:{kind:'available',value:async action=>{dispatched.push(action);return {kind:'rejected',reason:'Fixture response'};}}};
    if(mode==='receiver'){class Session {scope=displaySession.scope;action=displaySession.action;publication=publication;async read(){reads++;return [this.publication];}}displaySession=new Session();}
    globalThis.selects=[];const transport={subscribe:()=>()=>{},getSnapshot:()=>transport.snapshot, snapshot:{displayView:{kind:'ready',scope,publications:[{...publication,surfaceId:'ambient'}],subscriptionId:'ambient'},deliveryContext:null}, selectScope:s=>selects.push(s),refreshDisplay(){}};
    const owner=createRoot(document.getElementById('root'));const render=session=>owner.render(<DisplayTransportContext value={mode.includes('ambient')?transport:null}><ThemeScope colors={{surface:'#123456'}}><ConversationView active={active} actions={actions} displaySession={session} enabled storageFailure=""/></ThemeScope></DisplayTransportContext>);render(displaySession);
    globalThis.replace=()=>render({...displaySession,read:async()=>{globalThis.newReads=(globalThis.newReads??0)+1;return [{...publication,revision:2}];}});
  ` },bundle:true,write:false,outfile:'session.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  const panel=page.getByRole('region',{name:'Conversation',exact:true});await panel.waitFor();
  if(mode==='replace'||mode==='late-replace'){await page.waitForFunction(()=>reads===1);await page.evaluate(()=>replace());await page.waitForFunction(()=>globalThis.newReads===1,null,{timeout:2000});assert.equal(await page.evaluate(()=>oldSignal.aborted),true);if(mode==='late-replace')await page.evaluate(()=>resolveOld());await page.getByRole('button',{name:'Standalone action',exact:true}).click();await page.waitForFunction(()=>dispatched.length===1);assert.equal((await page.evaluate(()=>dispatched))[0].revision,2);return;}
  if(mode==='foreign-publication'){await page.getByText('Display scope mismatch',{exact:true}).waitFor({timeout:2000});assert.equal(await page.getByRole('button',{name:'Standalone action',exact:true}).count(),0);return;}
  if(mode==='theme') {
    for(const selector of ['.conversation-panel','[data-openpane-part=transcript-surface]']) assert.equal(await page.locator(selector).evaluate(node=>node.style.getPropertyValue('--aui-color-surface')),'#123456');
  } else if(mode==='foreign'||mode==='foreign-ambient') {assert.equal(await page.getByRole('button',{name:'Standalone action',exact:true}).count(),0);assert.equal(await page.evaluate(()=>reads),0);assert.deepEqual(await page.evaluate(()=>selects),[]);
  } else {
    const button=page.getByRole('button',{name:'Standalone action',exact:true});await button.waitFor({timeout:2000});if(mode==='denied'){assert.equal(await button.isDisabled(),true);await page.getByText('Read-only surface',{exact:true}).waitFor();return;}assert.equal(await button.isEnabled(),true);await button.click();
    await page.waitForFunction(()=>dispatched.length===1);assert.equal((await page.evaluate(()=>dispatched))[0].surfaceId,'surface');if(mode==='ambient'){assert.equal(await page.evaluate(()=>reads),1);assert.deepEqual(await page.evaluate(()=>selects),[]);}
  }
});
