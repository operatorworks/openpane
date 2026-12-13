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
    function View({denied}) { const display=useDisplayView(scope,{readable:!denied,read:async()=>{reads++;return [{scope,surfaceId:'source-surface'}]}});return <p>{JSON.stringify(display.view)}</p>; }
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
