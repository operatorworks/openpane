import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

test('embedded shell styles stay scoped and search results belong to their source', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
    import {ConversationSearch} from './packages/react/src/application/ConversationSearch.tsx'; import '@openpane/react/styles.css';
    let source='A'; globalThis.opened=[]; let controller={search:async()=>({items:[{scope:{hostId:source,conversationId:'chat'},preview:'Result from '+source,provider:null,excerpt:null}],after:null})};
    const owner=createRoot(document.getElementById('root')); const render=()=>owner.render(<ConversationSearch controller={controller} connectionKey="same-host-owner" enabled active={null} onOpen={scope=>opened.push(scope)}>Directory</ConversationSearch>);
    globalThis.replace=()=>{source='B';controller={...controller};flushSync(render);};render();
  ` }, bundle: true, write: false, outfile: 'embed.js' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text, css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  await page.route('http://localhost/**', route => route.fulfill({contentType:route.request().url().endsWith('.css')?'text/css':'text/html',body:route.request().url().endsWith('.css')?css:'<link rel="stylesheet" href="/embed.css"><div class="brand">Host brand</div><div id="main-content">Host content</div><div id="root"></div>'}));
  await page.goto('http://localhost/'); await page.addScriptTag({ content: js });
  assert.deepEqual(await page.locator('.brand').evaluate(node => [getComputedStyle(node).display, getComputedStyle(node).gap]), ['block', 'normal']);
  assert.deepEqual(await page.locator('#main-content').evaluate(node => [getComputedStyle(node).display, getComputedStyle(node).padding]), ['block', '0px']);
  const input=page.getByRole('combobox'); await input.fill('needle'); await page.getByRole('option').waitFor();
  await page.evaluate(() => replace()); assert.equal(await page.getByRole('option').count(), 0);
  await input.press('Enter'); assert.deepEqual(await page.evaluate(() => opened), []);
});

test('new-conversation labels and creation use the ready fallback agent', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {BrowserApplication} from './tests/application/reference-application.jsx';
    import {PersonalizationProvider} from '@openpane/react/application/use-personalization';
    import {DesktopCustomizationProvider} from '@openpane/react/application/DesktopCustomizations';
    import {fixture,scope,empty} from './tests/application/controller-fixture.mjs';
    import {CODEX_SDK_RUNTIME} from '@openpane/contracts/runtimes';
    void (async()=>{const f=fixture(); const unavailable={...f.descriptor(),availability:{kind:'unavailable',reason:'Recorded agent unavailable'}};
    f.behavior.agents=[unavailable,f.descriptor('other',CODEX_SDK_RUNTIME)];
    f.behavior.agentLookup=async requested=>requested.conversationId===scope.conversationId?unavailable:f.descriptor('other',CODEX_SDK_RUNTIME);
    f.views.set('original-view/host',{...empty(),route:scope});await f.app.start();globalThis.selected=f.selected;
    createRoot(document.getElementById('root')).render(<PersonalizationProvider><DesktopCustomizationProvider><BrowserApplication controller={f.app} managedLifecycle/></DesktopCustomizationProvider></PersonalizationProvider>);})();
  ` }, bundle: true, write: false, outfile: 'fallback.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**', route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  const button=page.locator('.chat-navigation > .action-row > button');await button.waitFor({state:'attached'});
  assert.equal(await button.textContent(),'New conversation');
  await button.click({force:true});await page.waitForFunction(()=>selected.includes('other'));
});

for (const mode of ['launch', 'fixed', 'recovery', 'ids', 'directory', 'saved-open']) test(`application controls honor source boundaries: ${mode}`, async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {BrowserApplication} from './tests/application/reference-application.jsx';
    import {PersonalizationProvider} from '@openpane/react/application/use-personalization';
    import {DesktopCustomizationProvider} from '@openpane/react/application/DesktopCustomizations';
    import {CommandRecovery} from './packages/react/src/application/CommandRecovery.tsx';
    import {fixture,scope,empty} from './tests/application/controller-fixture.mjs';
    import {localConversationSource} from './apps/desktop/src/application/conversation-source.ts';
    const mode=${JSON.stringify(mode)};
    void (async()=>{
      let policy;const createSource=connection=>{const source=localConversationSource(connection);return policy={...source,capabilities:{...source.capabilities,send:{kind:'denied',reason:'Read-only source'},...(mode==='directory'?{list:{kind:'denied',reason:'Listing denied'},open:{kind:'denied',reason:'Opening denied'}}:{})}};};
      const f=fixture({createSource});
      if(mode==='fixed'||mode==='ids'||mode==='saved-open') f.views.set('original-view/host',{...empty(),route:scope});
      if(mode==='fixed') {f.behavior.agentLookup=async()=>({...f.descriptor(),availability:{kind:'unavailable',reason:'Agent unavailable'}});f.views.set('original-view/host',{...empty(),route:scope,pendingCreation:{scope:{...scope,conversationId:'pending'},agentId:'default'}});}
      if(mode==='directory')f.views.set('original-view/host',{...empty(),pendingCreation:{scope,agentId:null}});
      await f.app.start();globalThis.created=f.created;
      if(mode==='saved-open'){policy.capabilities={...policy.capabilities,open:{kind:'denied',reason:'Opening denied'}};const get=f.app.getSnapshot;const snapshot={...get(),savedDraftRecovery:{kind:'independent',viewId:'recovery',scope,text:'Keep this draft'}};f.app.getSnapshot=()=>snapshot;}
      if(mode==='directory'){const get=f.app.getSnapshot;const snapshot={...get(),catalog:{items:[{scope,preview:null}],after:'more'}};f.app.getSnapshot=()=>snapshot;}
      const App=()=> <BrowserApplication controller={f.app} managedLifecycle fixedChat={mode==='fixed'}/>;
      const command={version:1,scope,clientCommandId:'retained',body:{kind:'send',text:'Retained'}};
      const recovery=<CommandRecovery enabled actions={{capabilities:f.app.capabilities}} retry={async()=>{}} view={{outbox:[{command,draftRevision:0}],submitting:[],document:{receipts:{}}}}/>;
      createRoot(document.getElementById('root')).render(<PersonalizationProvider><DesktopCustomizationProvider>{mode==='recovery'?recovery:mode==='ids'?<><App/><App/></>:<App/>}</DesktopCustomizationProvider></PersonalizationProvider>);
    })();
  ` }, bundle:true,write:false,outfile:'controls.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  if(mode==='launch') {await page.getByRole('textbox',{name:'First message',exact:true}).fill('A message');assert.equal(await page.getByRole('button',{name:'Send',exact:true}).isDisabled(),true);assert.ok(await page.getByText('Read-only source',{exact:true}).count());assert.deepEqual(await page.evaluate(()=>created),[]);}
  if(mode==='fixed') {const button=page.getByRole('button',{name:'New chat',exact:true});await button.waitFor();assert.equal(await button.isDisabled(),true);}
  if(mode==='recovery') {const button=page.getByRole('button',{name:'Retry original command',exact:true});await button.waitFor();assert.equal(await button.isDisabled(),true);assert.ok(await page.getByText('Read-only source',{exact:true}).count());}
  if(mode==='saved-open'){const button=page.getByRole('button',{name:'Open chat to paste',exact:true});await button.waitFor({state:'attached'});assert.equal(await button.isDisabled(),true);assert.equal(await page.locator('.conversation-panel .composer-agent-controls button').first().isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Copy recovered draft',exact:true}).isEnabled(),true);assert.equal(await page.getByRole('button',{name:'Dismiss recovery',exact:true}).isEnabled(),true);}
  if(mode==='directory'){await page.getByRole('button',{name:'Recover creation',exact:true}).waitFor({state:'attached'});assert.equal(await page.getByRole('combobox',{name:'Search chats',exact:true}).isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Recover creation',exact:true}).isDisabled(),true);assert.equal(await page.getByRole('combobox',{name:'Agent for pending creation',exact:true}).isDisabled(),true);assert.equal(await page.locator('[data-openpane-role=directory-row]').isDisabled(),true);assert.equal(await page.getByRole('button',{name:'More conversations',exact:true}).isDisabled(),true);assert.ok(await page.getByText('Listing denied',{exact:true}).count());assert.ok(await page.getByText('Opening denied',{exact:true}).count());}
  if(mode==='ids') {await page.locator('.conversation-panel textarea').nth(1).waitFor();const ids=await page.locator('.conversation-panel textarea').evaluateAll(nodes=>nodes.map(n=>n.id));assert.equal(new Set(ids).size,2);}
});

test('search capability loss clears results and suppresses permanent retries and keyboard opening', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';import {flushSync} from 'react-dom';
    import {ConversationSearch} from './packages/react/src/application/ConversationSearch.tsx';
    let listReason,openReason,fail=false;globalThis.calls=0;globalThis.opens=0;
    const controller={search:async()=>{calls++;if(fail)throw new Error('Temporary search failure');return {items:[{scope:{hostId:'host',conversationId:'chat'},preview:'Found chat'}],after:null};}};
    const owner=createRoot(document.getElementById('root'));const render=()=>owner.render(<ConversationSearch controller={controller} connectionKey="host" enabled active={null} onOpen={async()=>{opens++;}} searchUnavailable={listReason} openUnavailable={openReason}>Directory</ConversationSearch>);
    globalThis.denyOpen=()=>{openReason='';flushSync(render);};globalThis.failSearch=()=>{fail=true;};globalThis.denyList=()=>{listReason='';flushSync(render);};render();
  ` }, bundle:true,write:false,outfile:'search.js' });
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto('http://localhost/');await page.addScriptTag({content:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text});
  const input=page.getByRole('combobox');await input.fill('first');const option=page.getByRole('option');await option.waitFor();
  await page.evaluate(()=>denyOpen());assert.equal(await option.isDisabled(),true);await input.press('Enter');assert.equal(await page.evaluate(()=>opens),0);
  await page.evaluate(()=>failSearch());await input.fill('second');await page.getByRole('button',{name:'Retry search',exact:true}).waitFor();
  const calls=await page.evaluate(()=>globalThis.calls);await page.evaluate(()=>denyList());
  assert.equal(await input.isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Retry search',exact:true}).count(),0);
  await page.waitForTimeout(250);assert.equal(await page.evaluate(()=>globalThis.calls),calls);
});
