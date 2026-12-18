import { signedUiFixture } from '../support/signed-ui.mjs';
import { createExperienceBundle } from '@openpane/shell/experience';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { root } from './browser-support.mjs';

for (const strict of [false, true]) for (const missingStylesheet of [false, true, 'detached', 'unloaded']) test(`an active appearance requires its stylesheet and releases its connection (StrictMode ${strict}, missing stylesheet ${missingStylesheet})`, async t => {
  const stylesheet = '[data-openpane-part="header"] { background-color:#abcdef; }';
  const asset = { name: 'style.css', mimeType: 'text/css', bytes: Buffer.byteLength(stylesheet), sha256: createHash('sha256').update(stylesheet).digest('hex') };
  const canonical = createExperienceBundle({ schemaVersion:2,id:'lifetime',label:'Lifetime',theme:{mode:'light',density:'comfortable',light:{},dark:{}},
    presentation:{home:{kind:'stack',panes:['conversation']},transcript:'lines',navigation:'rail',chats:'inline',chatWindow:{width:640,height:720,titlebar:'native',title:'conversation'}},stylesheet:'style.css',assets:[asset] }, stylesheet, []);
  const signing = signedUiFixture();
  const signedState = signing.snapshot({ version: 1, change: 1, selection: { revision: 1, deliveryGeneration: 1, selected: { kind: 'experience', digest: canonical.digest }, previousHealthy: { kind: 'builtin' } }, bundle: { manifest: canonical.manifest, digest: canonical.digest }, envelope: null, transitions: [], fault: null, display: null });
  const bundle = await build({ stdin: { resolveDir:root,loader:'tsx',contents: `
    import { createTrustedLoader } from '@openpane/shell';
    import { parseExperienceBundle } from '@openpane/shell/experience';
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import {ExperienceScope as Scope} from './packages/react/src/application/ExperienceScope.tsx';
    import {stageLocalExperience} from './apps/desktop/dist/application/experience-resources.js';
    function ExperienceScope(props) {return <Scope {...props} stageExperience={props.stageExperience ?? stageLocalExperience}/>;}
    const state = ${JSON.stringify(signedState)};
    const loader = createTrustedLoader({ ...${JSON.stringify(signing.bootstrap)}, parseExperienceBundle });
    const snapshot = {deliveryContext:null,state,diagnostic:null,localBuiltin:false,confirmedGeneration:null,displayView:{kind:'none'}};
    globalThis.paints = 0; globalThis.closes = 0; globalThis.failures = [];
    const connection = {getSnapshot:()=>snapshot,subscribe:()=>()=>{},start(){},close(){globalThis.closes++;},selectScope(){},refreshDisplay(){},async restore(){},async rendered(){globalThis.paints++;},async failed(_state,reason){globalThis.failures.push(reason);}};
    function Child() {return <><button data-openpane-essential="new-chat">New chat</button><input aria-label="Retained editor" defaultValue="Initial draft"/></>;}
    const owner = createRoot(document.getElementById('root'));
    const view = <ExperienceScope connection={connection} {...(${JSON.stringify(missingStylesheet)} ? {stageExperience:async()=> { const mode = ${JSON.stringify(missingStylesheet)}; if (mode === true) return { experience: loader.experience(state.context.revision, ${JSON.stringify(canonical)}), stylesheet: null, assetUrls: new Map(), dispose() {} }; const link = document.createElement('style'); link.textContent = 'body {}'; if (mode === 'unloaded') { link.type='invalid'; document.head.append(link); } return { experience: loader.experience(state.context.revision, ${JSON.stringify(canonical)}), stylesheet: link, assetUrls: new Map(), dispose() { link.remove(); } }; }} : {})}><Child/></ExperienceScope>;
    const render = node => owner.render(${strict} ? <React.StrictMode>{node}</React.StrictMode> : node);
    render(view);
    const emptySnapshot={...snapshot,state:null};
    globalThis.replaceConnection = () => render(<ExperienceScope connection={{...connection,getSnapshot:()=>emptySnapshot}}><Child/></ExperienceScope>);
    globalThis.unmount = () => owner.unmount();
  ` },bundle:true,write:false,outfile:'lifetime.js',jsx:'automatic' });
  const browser = await chromium.launch(); t.after(() => browser.close());
  const page = await browser.newPage(); const errors = [], assets = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text, css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/ui-bundles/')) assets.push(path);
    if (path === '/ui-bootstrap') return route.fulfill({ json: signing.bootstrap });
    if (path.startsWith('/ui-bundles/')) return route.fulfill({ json: canonical });
    return route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html',body:
      path.startsWith('/ui-bundles/') ? stylesheet : path === '/lifetime.js' ? js : path === '/lifetime.css' ? css : '<!doctype html><link rel="stylesheet" href="/lifetime.css"><div id="root"></div><script src="/lifetime.js"></script>' });
  });
  await page.goto('http://localhost/');
  if (missingStylesheet) {
    await page.waitForFunction(() => globalThis.failures.length > 0, null, {timeout:2000});
    assert.match((await page.evaluate(() => globalThis.failures))[0], /stylesheet was not staged|stylesheet is not attached and loaded/);
    assert.equal(await page.evaluate(() => globalThis.paints), 0);
    assert.equal(assets.length, 0);
    await page.evaluate(() => globalThis.unmount());
    assert.equal(await page.evaluate(() => globalThis.closes), 1);
    return;
  }
  await page.waitForFunction(() => globalThis.paints > 0);
  assert.ok(assets.length > 0);
  assert.equal(await page.locator('style[media="all"]').count(), 1);
  assert.equal(await page.evaluate(() => globalThis.closes),0);
  const editor = page.getByRole('textbox', {name:'Retained editor'}), originalEditor = await editor.elementHandle();
  await editor.fill('Keep typed editor state');
  await page.evaluate(() => globalThis.replaceConnection());
  await page.waitForFunction(() => document.querySelectorAll('style[media]').length === 0, null, {timeout:2000});
  assert.equal(await editor.inputValue(), 'Keep typed editor state');
  assert.equal(await editor.evaluate((node, original) => node === original, originalEditor), true);
  await page.evaluate(() => globalThis.unmount());
  assert.equal(await page.locator('style[media]').count(),0);
  assert.equal(await page.locator('link[href="/lifetime.css"]').count(),1,'the fixture stylesheet belongs to a different owner');
  assert.equal(await page.evaluate(() => globalThis.closes),2);
});

test('Restore failures stay visible through rendering and only the latest attempt can update them', async t => {
  const recoveryState = signedUiFixture().snapshot({ version:1,change:1,selection:{revision:1,deliveryGeneration:1,selected:{kind:'builtin'},previousHealthy:{kind:'builtin'}},bundle:null,envelope:null,transitions:[],fault:null,display:null });
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import {ExperienceScope} from './tests/application/reference-application.jsx';
    import { useUiActions } from './packages/react/src/application/experience-state.ts';
    let snapshot = {deliveryContext:null,state:null,diagnostic:null,localBuiltin:true,confirmedGeneration:null,displayView:{kind:'none'}};
    const listeners = new Set(); globalThis.calls = 0;
    const connection = {getSnapshot:()=>snapshot,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},start(){},close(){},selectScope(){},refreshDisplay(){},async restore(){const call=++globalThis.calls;if(call===4) await new Promise((_resolve,reject)=>{globalThis.release=()=>reject(new Error('Late attempt 4'));});if(call<=2)throw new Error('Restore failed attempt '+call);},async rendered(){},async failed(){}};
    globalThis.publish = () => {snapshot = {...snapshot,state:${JSON.stringify(recoveryState)}};for(const fn of listeners)fn();};
    function Actions(){const actions=useUiActions();return <button onClick={()=>void actions.restore()}>Restore through context</button>;}
    createRoot(document.getElementById('root')).render(<ExperienceScope connection={connection}><button data-openpane-essential="new-chat">New chat</button><Actions/></ExperienceScope>);
  ` }, bundle: true, write: false, outfile: 'restore-failure.js', jsx: 'automatic' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text, css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  await page.route('http://localhost/**', route => { const path = new URL(route.request().url()).pathname; return route.fulfill({contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',body:path==='/restore-failure.js'?js:path==='/restore-failure.css'?css:'<!doctype html><link rel="stylesheet" href="/restore-failure.css"><div id="root"></div><script src="/restore-failure.js"></script>'}); });
  await page.goto('http://localhost/'); const control=page.getByRole('button', { name: 'Restore OpenPane appearance', exact: true }); await control.click();
  await page.getByRole('status').filter({hasText:'Restore failed attempt 1'}).waitFor(); assert.equal(await page.evaluate(() => globalThis.calls),1);
  await page.keyboard.press('Control+Shift+Backspace'); await page.getByRole('status').filter({hasText:'Restore failed attempt 2'}).waitFor();
  await page.evaluate(() => globalThis.publish()); await page.locator('[data-experience-phase="committed"]').waitFor(); assert.equal(await page.getByRole('status').innerText(),'Restore failed attempt 2');
  await control.click(); await page.waitForFunction(() => globalThis.calls===3); await page.getByRole('status').waitFor({state:'hidden'});
  await page.getByRole('button', {name:'Restore through context',exact:true}).click(); await page.waitForFunction(() => globalThis.calls===4);
  await page.keyboard.press('Control+Shift+Backspace'); await page.waitForFunction(() => globalThis.calls===5); await page.evaluate(() => globalThis.release());
  await page.evaluate(() => new Promise(resolve => {const channel=new MessageChannel();channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};channel.port2.postMessage(null);}));
  assert.equal(await page.getByRole('status').count(),0); assert.deepEqual(errors,[]);
});

for (const [covered, overflow] of [[false, 'auto'], [true, 'auto'], [false, 'hidden']]) test(`essential controls require user-reachable scrolling (covered ${covered}, overflow ${overflow})`, async t => {
  const canonical = createExperienceBundle({schemaVersion:2,id:'guard',label:'Guard',theme:{density:'comfortable',mode:'light',light:{},dark:{}},
    presentation:{home:{kind:'stack',panes:['conversation']},transcript:'lines',navigation:'rail',chats:'inline',chatWindow:{width:640,height:720,titlebar:'native',title:'conversation'}},stylesheet:null,assets:[]}, null, []);
  const signing = signedUiFixture();
  const signedState = signing.snapshot({ version: 1, change: 1, selection: { revision: 1, deliveryGeneration: 1, selected: { kind: 'experience', digest: canonical.digest }, previousHealthy: { kind: 'builtin' } }, bundle: { manifest: canonical.manifest, digest: canonical.digest }, envelope: null, transitions: [], fault: null, display: null });
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import { createRoot } from 'react-dom/client';
    import {ExperienceScope} from './tests/application/reference-application.jsx';
    const state = ${JSON.stringify(signedState)};
    const snapshot = {deliveryContext:null,state,diagnostic:null,localBuiltin:false,confirmedGeneration:null,displayView:{kind:'none'}};
    globalThis.paints = 0; globalThis.failures = []; globalThis.builtin = false;
    const connection = {getSnapshot:()=>snapshot,subscribe:()=>()=>{},start(){},close(){},async restore(){},async rendered(_state,builtin){if(builtin)globalThis.builtin=true;else globalThis.paints++;},async failed(_state,reason){globalThis.failures.push(reason);}};
    createRoot(document.getElementById('root')).render(<ExperienceScope connection={connection}>
      <div id="scroll" style={{height:50,width:200,overflow:'${overflow}',position:'relative'}}><div style={{height:200,position:'relative'}}>
        <button data-openpane-essential="new-chat" style={{position:'absolute',top:${overflow === 'hidden' ? 80 : 40},left:0,height:44}}>Control</button>
        {${covered} && <div style={{position:'absolute',top:40,left:0,height:44,width:200,zIndex:2}}/>}
      </div></div>
    </ExperienceScope>);
  ` }, bundle: true, write: false, outfile: 'guard.js', jsx: 'automatic' });
  const browser = await chromium.launch(); t.after(() => browser.close()); const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text, css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text;
  await page.route('http://localhost/**', route => { const path = new URL(route.request().url()).pathname; if (path === '/ui-bootstrap') return route.fulfill({ json: signing.bootstrap }); if (path.startsWith('/ui-bundles/')) return route.fulfill({ json: canonical }); return route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html', body: path === '/guard.js' ? js : path === '/guard.css' ? css : '<!doctype html><link rel="stylesheet" href="/guard.css"><div id="root"></div><script src="/guard.js"></script>' }); });
  await page.goto('http://localhost/'); await page.waitForFunction(() => globalThis.paints > 0 || globalThis.failures.length > 0, null, {timeout:2000});
  assert.equal(await page.locator('#scroll').evaluate(node => node.scrollTop), 0);
  if (covered || overflow === 'hidden') {
    assert.equal(await page.evaluate(() => globalThis.paints), 0);
    assert.match((await page.evaluate(() => globalThis.failures)).join(), covered ? /covered/ : /clipped/);
  } else {
    assert.deepEqual(await page.evaluate(() => globalThis.failures), []);
    await page.getByRole('button', { name: 'Control', exact: true }).evaluate(node => {
      node.style.color = '#ffffff'; node.style.backgroundColor = '#ffffff'; node.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    });
    await page.waitForFunction(() => globalThis.builtin);
    assert.match((await page.evaluate(() => globalThis.failures)).join(), /unreadable|contrast/);
    assert.equal(await page.locator('.experience-content').getAttribute('data-openpane-experience'), null);
  }
  assert.deepEqual(errors, []);
});
