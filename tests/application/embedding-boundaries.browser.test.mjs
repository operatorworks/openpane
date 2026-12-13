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
