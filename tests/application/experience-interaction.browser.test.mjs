import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, connected, customRuntime, root, wait } from './browser-support.mjs';

test('builtin appearance stays committed when a module renders its own control colors', { timeout: 45000 }, async t => {
  const host = await fixture(t), page = await host.page();
  await page.getByRole('button', { name: 'New recorded conversation', exact: true }).click(); await connected(page);
  await customRuntime(page, host, `load: async () => ({ default: { kind: 'desktop', sdkVersion: '0.14.0', activate() {
    function Module() { const [show, setShow] = React.useState(false); React.useEffect(() => { window.showModuleControl = () => setShow(true); }, []);
      return show ? <button data-openpane-part="button" style={{ color: '#ffffff', backgroundColor: '#ffffff' }}>Module-owned control</button> : null; }
    return { modules: [{ id: 'module', label: 'Module', component: Module }], dispose() {} };
  } } })`);
  await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('button', { name: 'Extensions', exact: true }).click();
  await wait(() => page.evaluate(() => typeof window.showModuleControl === 'function'), 'module mounted');
  await page.evaluate(() => window.showModuleControl());
  const control = page.getByRole('button', { name: 'Module-owned control', exact: true });
  assert.equal(await control.evaluate(node => getComputedStyle(node).color === getComputedStyle(node).backgroundColor), true);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator('.experience-content').getAttribute('data-experience-phase'), 'committed');
  assert.equal(await page.locator('.experience-content').getAttribute('data-openpane-experience'), null);
});


test('selective disable withdraws only its ready tool namespace before palette hashing finishes', { timeout: 45000 }, async t => {
  const { build } = await import('esbuild');
  const source = await build({ stdin: { resolveDir: root, loader: 'jsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {PersonalizationSession} from './apps/desktop/src/application/use-personalization.tsx';
    import {useDesktopCustomizations} from './apps/desktop/src/application/DesktopCustomizations.tsx';
    import {createFrontendSends,createGenerationSource} from './apps/desktop/src/application/frontend-sends.ts';
    import {starterPalette} from '@openpane/theme';
    const session=new PersonalizationSession(); session.start();
    const source=createGenerationSource(), owner=createFrontendSends({generations:source,rowsChanged(){}});
    window.ready=owner.session({hostId:'host',principalId:'principal'},{frontendBinding(){throw Error('No network before commit');}});
    const customizations=['fixture','other'].map(namespace=>({manifest:{namespace,sdkVersion:'0.14.0',entries:[{kind:'desktop',module:'./desktop.js'}]},
      load:async()=>({default:{kind:'desktop',sdkVersion:'0.14.0',activate({frontendTools}){frontendTools.add({definition:{name:'echo',description:'Echo'},decodeInput:x=>x,async execute(){return 'ok';}});return {modules:[],dispose(){}};}}})}));
    const captureStore={borrow(){return {failed(error){throw error;},release(){}};}};
    const admission=owner.forStore({recoveryNeeded(){},viewId:'view',scope:{hostId:'host',conversationId:'conversation'},capture:captureStore,eligibility:()=> 'ag-ui-capture-and-bind'});
    function App(){const state=React.useSyncExternalStore(session.subscribe,session.getSnapshot,session.getSnapshot);
      window.custom=useDesktopCustomizations({customizations,enabled:state.document.ui.enabled,disabledNamespaces:state.document.ui.disabledNamespaces,loading:state.readiness==='loading',sink:source});return <input aria-label="Persistent tool draft" defaultValue="Keep draft"/>;}
    window.capture=()=>{const capture=admission.capture();const names=capture.offer.tools.map(tool=>tool.definition.name);capture.release();return names;};
    window.disable=async()=>{await session.importPalette(JSON.stringify(starterPalette()));
      const digest=crypto.subtle.digest.bind(crypto.subtle); let release; const held=new Promise(resolve=>{release=resolve;});
      crypto.subtle.digest=async(...args)=>{window.digestEntered=true;await held;return digest(...args);};
      window.releaseHash=release;window.disabling=session.patchPreferences({kind:'namespace-enabled',namespace:'fixture',enabled:false});
      window.finish=async()=>{release();await window.disabling;crypto.subtle.digest=digest;session.close();owner.dispose();};};
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
  const host = await fixture(t), page = await host.browser.newPage();
  await page.route('**/selective-admission', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
  await page.goto(host.origin + '/selective-admission'); await page.addScriptTag({ content: source.outputFiles[0].text });
  await wait(() => page.evaluate(() => window.custom?.namespaces.filter(owner => owner.kind === 'ready').length === 2), 'two ready namespaces');
  await page.evaluate(() => window.ready);
  assert.deepEqual(await page.evaluate(() => window.capture()), ['fixture__echo', 'other__echo']);
  await page.evaluate(() => window.disable());
  await wait(() => page.evaluate(() => window.digestEntered), 'held unrelated digest');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const names = await page.evaluate(() => window.capture());
  await page.evaluate(() => window.finish());
  assert.deepEqual(names, ['other__echo']);
  assert.equal(await page.getByRole('textbox', { name: 'Persistent tool draft' }).inputValue(), 'Keep draft');
});
