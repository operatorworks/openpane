import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

test('embedded shell styles stay scoped and search results belong to their source', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
    import {ConversationSearch} from './packages/react/src/application/ConversationSearch.tsx'; import '@openpane/react/styles.css';
    let source='A'; globalThis.opened=[]; const controller={search:async()=>({items:[{scope:{hostId:source,conversationId:'chat'},preview:'Result from '+source,provider:null,excerpt:null}],after:null})};
    const owner=createRoot(document.getElementById('root')); const render=()=>owner.render(<ConversationSearch controller={controller} connectionKey={source} enabled active={null} onOpen={scope=>opened.push(scope)}>Directory</ConversationSearch>);
    globalThis.replace=()=>{source='B';flushSync(render);};render();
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
