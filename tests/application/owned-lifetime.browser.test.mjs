import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

test('owned lifetimes survive effect replay and bfcache without reload and close the detached owner', async t => {
  const bundle = await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {useOwnedLifetime} from './packages/react/src/application/use-owned-lifetime.ts';
    import {Composer} from '@openpane/react';
    import {UiConnection} from '@openpane/react/application/ui-connection';
    globalThis.presenceProbe = async () => {
      const sequences = new Map();
      const connection = new UiConnection(async()=>{}, undefined, async()=>{}, false, {getItem:()=>null,setItem(){throw new Error('Recovery storage must not hold presence');},removeItem(){}}, {getItem:key=>sequences.get(key)??null,setItem:(key,value)=>sequences.set(key,value)});
      const context = {brokerInstance:'browser:probe',hostId:'host',profileId:'profile',viewId:'view'};
      connection.window = context;
      const values = [await connection.nextPresenceSequence(),await connection.nextPresenceSequence()]; connection.close(); return values;
    };
    import '@openpane/react/styles.css';
    const events = []; globalThis.events = events;
    const owners = [{id:'a'}, {id:'b'}];
    function View({owner}) { useOwnedLifetime(owner, {start:()=>events.push('start:'+owner.id),close:()=>events.push('close:'+owner.id)});
      return <Composer id="probe" text="" placeholder="Message" canSend={false} centred={false} onText={()=>{}} onSend={()=>{}} above={<label htmlFor="attachment">Attachment label</label>} />; }
    const root = createRoot(document.getElementById('root'));
    globalThis.render = index => root.render(<React.StrictMode><View owner={owners[index]} /></React.StrictMode>);
    globalThis.unmount = () => root.unmount(); globalThis.render(0);
  ` }, bundle: true, write: false, outfile: 'probe.js' });
  const browser = await chromium.launch(); t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ contentType: path.endsWith('.css') ? 'text/css' : path.endsWith('.js') ? 'text/javascript' : 'text/html',
      body: path.endsWith('.css') ? bundle.outputFiles.find(file => file.path.endsWith('.css')).text : path.endsWith('.js') ? bundle.outputFiles.find(file => file.path.endsWith('.js')).text : '<link rel="stylesheet" href="/probe.css"><div id="root"></div><script src="/probe.js"></script>' });
  });
  await page.goto('http://localhost/'); await page.getByText('Attachment label').waitFor();
  assert.deepEqual(await page.evaluate(() => globalThis.presenceProbe()), [1, 2]);
  assert.equal(await page.getByText('Attachment label').evaluate(node => getComputedStyle(node).clipPath), 'none');
  await page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
  assert.equal(await page.evaluate(() => events.filter(event => event.startsWith('close:')).length), 0);
  await page.evaluate(() => globalThis.render(1));
  await page.waitForFunction(() => events.includes('start:b'));
  assert.equal(await page.evaluate(() => events.filter(event => event === 'close:a').length), 1);
  assert.equal(await page.evaluate(() => events.filter(event => event === 'close:b').length), 0);
  await page.evaluate(() => globalThis.unmount());
  assert.equal(await page.evaluate(() => events.filter(event => event === 'close:b').length), 1);
});
