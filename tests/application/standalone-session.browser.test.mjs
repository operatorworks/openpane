import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

for (const mode of ['theme', 'action', 'denied', 'foreign']) test(`standalone conversation retains embedding ${mode}`, async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {ConversationView} from './packages/react/src/application/ConversationView.tsx';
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
    const displaySession={scope:mode==='foreign'?{...scope,conversationId:'other'}:scope,read:async()=>{reads++;return [publication];},action:mode==='denied'?{kind:'denied',reason:'Read-only surface'}:{kind:'available',value:async action=>{dispatched.push(action);return {kind:'rejected',reason:'Fixture response'};}}};
    createRoot(document.getElementById('root')).render(<ThemeScope colors={{surface:'#123456'}}><ConversationView active={active} actions={actions} displaySession={displaySession} enabled storageFailure=""/></ThemeScope>);
  ` },bundle:true,write:false,outfile:'session.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  const panel=page.getByRole('region',{name:'Conversation',exact:true});await panel.waitFor();
  if(mode==='theme') {
    for(const selector of ['.conversation-panel','[data-openpane-part=transcript-surface]']) assert.equal(await page.locator(selector).evaluate(node=>node.style.getPropertyValue('--aui-color-surface')),'#123456');
  } else if(mode==='foreign') {assert.equal(await page.getByRole('button',{name:'Standalone action',exact:true}).count(),0);assert.equal(await page.evaluate(()=>reads),0);
  } else {
    const button=page.getByRole('button',{name:'Standalone action',exact:true});await button.waitFor();if(mode==='denied'){assert.equal(await button.isDisabled(),true);await page.getByText('Read-only surface',{exact:true}).waitFor();return;}assert.equal(await button.isEnabled(),true);await button.click();
    await page.waitForFunction(()=>dispatched.length===1);assert.equal((await page.evaluate(()=>dispatched))[0].surfaceId,'surface');
  }
});
