import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';
import { join } from 'node:path';
import { readExperienceDirectory } from '../../apps/host/build/tsc/experience-bundle.js';
import { scopeExperienceCss } from '@openpane/shell/experience';
import { root } from './browser-support.mjs';

for (const viewport of [{ width: 640, height: 720 }, { width: 360, height: 480 }]) test(`native-sized ${viewport.width}×${viewport.height} approvals keep their complete prompt, actions, draft and recovery reachable`, { timeout: 30000 }, async t => {
  const experience = await readExperienceDirectory(join(root, 'examples/experiences/messenger-2002'));
  const bundle = await build({ stdin: { resolveDir: root, loader: 'tsx', contents: `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import {ThemeScope} from '@openpane/react/primitives';
    import { ConversationView, fixtureCapabilities } from './tests/application/reference-conversation.jsx';
    import {VisualContext} from './packages/react/src/application/experience-state.ts';
    import './packages/react/src/application/application.css';
    import './packages/react/src/application/experience.css';
    import './apps/desktop/src/shell/styles.css';
    const experience = ${JSON.stringify(experience)}, scope = {hostId:'host',conversationId:'approval'}, listeners = new Set();
    window.approved=[];
    let view={draft:'Preserved unsent draft',outbox:[],submitting:[],cursor:1,connection:{kind:'connected'},document:{receipts:{},domain:{messages:[],currentRun:{kind:'running',runId:'run'}},decisions:{pending:{pendingId:'pending',prompt:'Run the explicitly scoped UI command: '+ 'exact argument and workspace details '.repeat(200)+' END OF REQUEST',choices:${JSON.stringify(viewport.width === 360 ? ['accept','decline','Allow for this particular workspace and command only','Deny and request a complete explanation of these arguments'] : ['accept','decline'])},reserved:false}}}};
    const store={getSnapshot:()=>view,subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
      async approve(id,choice){window.approved.push([id,choice]);view={...view,document:{...view.document,decisions:{}}};for(const listener of listeners)listener();},async setDraft(draft){view={...view,draft};for(const listener of listeners)listener();}};
    const active={scope,viewId:'view',store,agent:{label:'Codex',imageInput:{kind:'unsupported',reason:'Text-only verification'},commands:['send','approve','cancel'],availability:{kind:'ready'}}};
    const actions = { capabilities: fixtureCapabilities,async submit(operation){return operation();},commands:{}};
    const root = createRoot(document.getElementById('root'));
    const render = () => root.render(<div className="experience-frame"><div className="experience-content" data-openpane-experience={experience.digest}>
      <VisualContext value={experience}><ThemeScope appearance="dark" variants={{light:experience.manifest.theme.light,dark:experience.manifest.theme.dark}} className="application-chat-window" data-openpane-part="main">
        <header className="application-chat-header"><h1>Native chat</h1><button>New chat</button></header>
        <details className="window-recovery"><summary>Chat requests · 0 pending</summary></details>
        <ConversationView active={active} actions={actions} enabled storageFailure="" agent="codex" />
        <footer>Conversation connected</footer>
      </ThemeScope></VisualContext>
    </div><ThemeScope className="experience-recovery"><button>Restore OpenPane appearance</button></ThemeScope></div>);
    render();
    window.approvalCapability = denied => { actions.capabilities = denied ? { ...fixtureCapabilities, decide: { kind: 'denied', reason: 'Approval authority denied' } } : fixtureCapabilities; render(); };
  ` }, bundle: true, write: false, outfile: 'approval.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
  const browser = await chromium.launch(); t.after(() => browser.close());
  const page = await browser.newPage({ viewport });
  const js = bundle.outputFiles.find(file => file.path.endsWith('.js')).text;
  const css = bundle.outputFiles.find(file => file.path.endsWith('.css')).text + scopeExperienceCss(experience.stylesheet, experience.digest, new Set(), name => name);
  await page.route('http://localhost/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html', body: path === '/approval.js' ? js : path === '/approval.css' ? css : '<!doctype html><link rel="stylesheet" href="/approval.css"><div id="root"></div><script src="/approval.js"></script>' });
  });
  await page.goto('http://localhost/');
  const approval = page.getByRole('region', { name: 'Approval required', exact: true }); await approval.waitFor();
  const details = approval.getByRole('region', { name: 'Approval request details', exact: true });
  assert.ok(await details.evaluate(node => node.scrollHeight > node.clientHeight && node.clientHeight > 0), 'a long command has its own readable scroll area');
  await details.focus(); await details.press('End');
  await page.waitForFunction(() => document.querySelector('[aria-label="Approval request details"]').scrollTop > 0);
  for (const action of await approval.getByRole('button').all()) {
    await action.focus(); assert.ok(await action.evaluate(node => { const r = node.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'every wrapped choice remains reachable');
  }
  const allow = approval.getByRole('button', { name: 'Allow', exact: true }); await allow.focus();
  assert.ok(await allow.evaluate(node => { const r=node.getBoundingClientRect(); const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return r.top>=0&&r.bottom<=innerHeight&&(hit===node||node.contains(hit)); }), 'Allow is visible and receives pointer input after keyboard focus');
  const editor=page.getByRole('textbox',{name:'Message',exact:true}), original=await editor.elementHandle();
  assert.ok(await editor.evaluate(node=>{const r=node.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}));
  assert.ok(await page.getByRole('button',{name:'Restore OpenPane appearance'}).evaluate(node=>node.getBoundingClientRect().bottom<=innerHeight));
  await page.evaluate(() => window.approvalCapability(true));
  await page.getByText('Approval authority denied', { exact: true }).waitFor();
  for (const choice of await approval.getByRole('button').all()) assert.equal(await choice.isEnabled(), false);
  await page.evaluate(() => window.approvalCapability(false));
  await page.waitForFunction(() => !document.querySelector('[aria-label="Approval required"] button').disabled);
  await allow.press('Enter'); await approval.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>window.approved),[['pending','accept']]);
  assert.equal(await editor.inputValue(),'Preserved unsent draft');
  assert.equal(await editor.evaluate((node,old)=>node===old,original),true);
});
