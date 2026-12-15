import { signedUiFixture } from '../support/signed-ui.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root, wait } from './browser-support.mjs';

test('builtin paint waits for the application frame after local preferences finish loading', async t => {
  const state = signedUiFixture().snapshot({ version:1, change:1, selection:{revision:1,deliveryGeneration:1,selected:{kind:'builtin'},previousHealthy:{kind:'builtin'}},bundle:null,envelope:null,transitions:[],fault:null,display:null });
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import {ExperienceScope} from './tests/application/reference-application.jsx';
    const state = ${JSON.stringify(state)};
    const snapshot = {deliveryContext:null,state,diagnostic:null,localBuiltin:false,confirmedGeneration:null,displayView:{kind:'none'}};
    window.paints=[];window.failures=[];
    const connection = {getSnapshot:()=>snapshot,subscribe:()=>()=>{},start(){},close(){},selectScope(){},refreshDisplay(){},async restore(){},async rendered(state){window.paints.push(state.selection.deliveryGeneration);},async failed(_state,reason){window.failures.push(reason);}};
    function Probe(){const[ready,setReady]=React.useState(false);React.useEffect(()=>{window.finishPreferences=()=>setReady(true);},[]);return <ExperienceScope connection={connection}>{ready?<button data-openpane-essential="new-chat">New chat</button>:<p role="status">Loading local preferences…</p>}</ExperienceScope>;}
    createRoot(document.getElementById('root')).render(<Probe/>);
  ` }, bundle: true, write: false, outfile: 'readiness.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage();
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text, css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html', body: path === '/readiness.js' ? js : path === '/readiness.css' ? css : '<!doctype html><link rel="stylesheet" href="/readiness.css"><div id="root"></div><script src="/readiness.js"></script>' });
  });
  await page.goto('http://localhost/'); await page.getByText('Loading local preferences…', { exact: true }).waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(() => window.paints), []);
  await page.evaluate(() => window.finishPreferences()); await page.getByRole('button', { name: 'New chat', exact: true }).waitFor();
  await wait(() => page.evaluate(() => window.paints.length === 1), 'restored application frame paint');
  assert.deepEqual(await page.evaluate(() => window.paints), [1]); assert.deepEqual(await page.evaluate(() => window.failures), []);
});

test('builtin authority reset with aliased counters paints the new epoch', async t => {
  const signing = signedUiFixture(), projection = {version:1,change:1,selection:{revision:0,deliveryGeneration:1,selected:{kind:'builtin'},previousHealthy:{kind:'builtin'}},bundle:null,envelope:null,transitions:[],fault:null,display:null};
  const states = [signing.snapshot(projection,1),signing.snapshot(projection,2)];
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ExperienceScope} from './tests/application/reference-application.jsx';
    const states=${JSON.stringify(states)},listeners=new Set();
    let snapshot={deliveryContext:null,state:states[0],diagnostic:null,localBuiltin:false,validatedVisual:{kind:'none'},confirmedGeneration:null,displayView:{kind:'none'}};
    globalThis.paints=[];globalThis.failures=[];
    const connection={getSnapshot:()=>snapshot,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},start(){},close(){},selectScope(){},refreshDisplay(){},async restore(){},async rendered(state){paints.push(state.context.revision.recoveryEpoch);},async failed(_state,reason){failures.push(reason);}};
    globalThis.advance=()=>{snapshot={...snapshot,state:states[1]};for(const fn of listeners)fn();};
    createRoot(document.getElementById('root')).render(<ExperienceScope connection={connection}><button data-openpane-essential="new-chat">New chat</button></ExperienceScope>);
  `},bundle:true,write:false,outfile:'epoch-readiness.js',jsx:'automatic'});
  const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();
  const js=bundle.outputFiles.find(file=>file.path.endsWith('.js')).text,css=bundle.outputFiles.find(file=>file.path.endsWith('.css')).text;
  await page.route('http://localhost/**',route=>{const path=new URL(route.request().url()).pathname;return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',body:path==='/epoch-readiness.js'?js:path==='/epoch-readiness.css'?css:'<!doctype html><link rel="stylesheet" href="/epoch-readiness.css"><div id="root"></div><script src="/epoch-readiness.js"></script>'});});
  await page.goto('http://localhost/');await wait(()=>page.evaluate(()=>paints.length===1),'first authority paint');
  await page.evaluate(()=>advance());await wait(()=>page.evaluate(()=>paints.length===2),'new authority paint with aliased counters');
  assert.deepEqual(await page.evaluate(()=>paints),[1,2]);assert.deepEqual(await page.evaluate(()=>failures),[]);
});
