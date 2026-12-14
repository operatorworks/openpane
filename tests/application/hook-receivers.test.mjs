import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useApplication } from '@openpane/react/application/use-application';
import { useConversation } from '@openpane/react/store-react';

for (const hook of [useApplication, useConversation]) test(`${hook.name} preserves a structural owner's receiver during SSR`, () => {
  class Owner {
    state = { draft: 'owned' };
    getSnapshot() { return this.state; }
    subscribe(listener) { this.listener = listener; return () => { this.listener = null; }; }
  }
  const owner = new Owner();
  function View() { const value = hook(owner, true); return React.createElement('p', null, (value.snapshot ?? value).draft); }
  assert.equal(renderToStaticMarkup(React.createElement(View)), '<p>owned</p>');
});

test('structural hook owners subscribe, update and detach in the browser', async t => {
  const { build } = await import('./browser-build.mjs');
  const { chromium } = await import('playwright');
  const { root } = await import('./browser-support.mjs');
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';
    import {useApplication} from './packages/react/src/application/use-application.ts';
    import {useConversation} from './packages/react/src/store/react.ts';
    class Owner {state={draft:'before'};listeners=new Set();getSnapshot(){return this.state;}subscribe(listener){this.listeners.add(listener);return ()=>this.listeners.delete(listener);}update(){this.state={draft:'after'};for(const listener of this.listeners)listener();}}
    const app=new Owner(),store=new Owner();const root=createRoot(document.getElementById('root'));
    function View(){return <p>{useApplication(app,true).snapshot.draft}/{useConversation(store).draft}</p>;}
    globalThis.update=()=>{app.update();store.update();};globalThis.detach=()=>root.unmount();globalThis.count=()=>app.listeners.size+store.listeners.size;root.render(<View/>);
  ` }, bundle: true, write: false, outfile: 'hooks.js' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto('http://localhost/'); await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith('.js')).text });
  await page.getByText('before/before', { exact: true }).waitFor({ timeout: 2000 });
  await page.waitForFunction(() => count() === 2);
  await page.evaluate(() => update()); await page.getByText('after/after', { exact: true }).waitFor();
  await page.evaluate(() => detach()); assert.equal(await page.evaluate(() => count()), 0);
});
