import { signedUiFixture } from '../support/signed-ui.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from './browser-build.mjs';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
export async function fixture(t) {
  const bundle = await build({ stdin: { contents: `import { createTrustedLoader } from '@openpane/shell';
    import { parseExperienceBundle } from '@openpane/shell/experience';
    import { windowContext } from './tests/application/window-context-fixture.mjs';
    import { PlacementSuperseded } from './packages/react/src/application/placement-port.ts';
    import { continuationNotice } from './packages/react/src/application/continuation-copy.ts';
    import { WindowCoordinator } from './packages/react/src/application/window-coordinator.ts';
    import { WindowRuntime } from './tests/application/reference-ports.mjs';
    import { UiConnection } from './tests/application/reference-ports.mjs';
    import { ServiceError } from '@openpane/core';
import { ServiceConnectionLost } from '@openpane/core';
    import { fixture as controllerFixture } from './tests/application/controller-fixture.mjs';
    import { BrowserViewStorage } from './packages/react/src/application/browser-storage.ts';
    import { createConversationStore } from './packages/react/src/store/index.ts';
    import { transcriptProjection } from '@openpane/core/conversation';
    import { recordNativeEditorOrigin } from './packages/react/src/application/native-editor-origin.ts';
    import * as carries from './packages/react/src/application/draft-carry.ts';
    Object.assign(globalThis, { createTrustedLoader, parseExperienceBundle, captureSupersession: error => { if (!(error instanceof PlacementSuperseded)) throw error; return { superseded: true }; }, windowContext, continuationNotice, recordNativeEditorOrigin, ServiceError, ServiceConnectionLost, controllerFixture, WindowCoordinator, WindowRuntime, UiConnection, BrowserViewStorage, carries, createConversationStore, transcriptProjection });`, resolveDir: root }, bundle: true, write: false, format: 'iife' });
  const browser = await chromium.launch(); t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.route('http://localhost/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Native placement policy</title>' }));
  const signers = new Map();
  await page.exposeFunction('signFixtureState', (value, hostId = 'host') => {
    let signer = signers.get(hostId);
    if (!signer) { signer = signedUiFixture(hostId); signers.set(hostId, signer); }
    return { snapshot: signer.snapshot(value), bootstrap: signer.bootstrap };
  });
  await page.goto('http://localhost/policy'); await page.addScriptTag({ content: bundle.outputFiles[0].text });

  await page.evaluate(() => {
    globalThis.bounded = async pending => { let timer; try { return await Promise.race([pending, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Production boundary did not arrive')), 3000); })]); } finally { clearTimeout(timer); } };
    globalThis.waitFor = async predicate => { const until = performance.now() + 3000; while (!predicate()) { if (performance.now() > until) throw new Error('Bounded production completion did not arrive'); await new Promise(resolve => setTimeout(resolve, 1)); } };
    const loaders = new Map();
    globalThis.signedFixtureState = async (value, hostId = 'host') => {
      const selection = { selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' }, ...value.selection };
      const result = await globalThis.signFixtureState({ version: 1, change: 0, bundle: null, envelope: null, fault: null, display: null, transitions: [], ...value, selection }, hostId);
      loaders.set(hostId, globalThis.createTrustedLoader({ ...result.bootstrap, parseExperienceBundle: globalThis.parseExperienceBundle }));
      return result.snapshot;
    };
    globalThis.verifyFixtureUi = value => {
      const loader = loaders.get(value?.revision?.installationId);
      if (!loader) throw new Error('Unknown fixture authority');
      return loader.context(value);
    };
    globalThis.paintFixture = async scope => {
      const original = fetch, pending = [], digest = 'a'.repeat(64), context = { role: 'main', hostId: scope.hostId, profileId: 'profile', brokerInstance: 'broker', label: 'main', documentIncarnation: 'paint-document', viewId: 'catalog' }, requests = []; let count = 0, fail = null;
      const state = async (generation, chats = 'separate') => globalThis.signedFixtureState({ version: 1, change: generation, selection: { revision: generation, deliveryGeneration: generation, selected: { kind: 'experience', digest }, previousHealthy: { kind: 'builtin' } }, bundle: { digest, manifest: { schemaVersion: 2, id: 'policy', label: 'Policy', theme: { mode: 'dark', density: 'comfortable', light: {}, dark: {} }, presentation: { home: { kind: 'stack', panes: ['conversation'] }, transcript: 'lines', navigation: 'rail', chats, chatWindow: { width: 640, height: 720, titlebar: 'native', title: 'conversation' } }, stylesheet: null, assets: [] } }, envelope: null, fault: null, display: null, transitions: [{ envelope: { requestId: `1:paint-${generation}`, deliveryGeneration: generation, selectionRevision: generation, digest }, slot: { kind: 'transition', transitionId: `slot-${generation}`, source: context, target: null, resolved: null } }] }, scope.hostId);
      globalThis.fetch = async (_url, options) => { const request = JSON.parse(options.body); requests.push(request); let value;
        if (request.op === 'context') value = { context: (await state(1)).context, version: 1, hostId: scope.hostId, profileId: 'profile', requestEpoch: 1, recoveryGeneration: 0, revision: 1, selection: (await state(1)).selection, capabilities: [], fault: null };
        else if (request.op === 'state') { if (!count++) value = await state(1); else return new Promise((resolve, reject) => { pending.push(value => resolve(new Response(JSON.stringify({ ok: true, value })))); options.signal.addEventListener('abort', () => reject(new DOMException('Closed', 'AbortError')), { once: true }); }); }
        else if (request.op === 'placement-reserve') value = { context: request.authority, receipt: null, outcome: 'reserved' };
        else if (request.op === 'restore') {
          const restored = await globalThis.signedFixtureState({ ...(await state(2)), selection: { revision: 2, deliveryGeneration: 2, selected: { kind: 'builtin' }, previousHealthy: { kind: 'builtin' } }, bundle: null, transitions: [] }, scope.hostId);
          value = { context: restored.context, outcome: 'restored', receipt: { identity: { installationId: restored.context.revision.installationId, profileId: restored.context.revision.profileId, recoveryEpoch: restored.context.revision.recoveryEpoch, sequence: restored.context.revision.sequence, shellArtifactHash: restored.context.revision.shellArtifactHash, experienceHash: restored.context.revision.experienceHash, deliveryGeneration: restored.context.cursor.deliveryGeneration }, requestId: request.requestId, deliveryGeneration: 2, selectionRevision: 2, digest: null, requestDigest: digest, participants: [] } };
        }
        else if (request.op === 'placement-failed' && fail) await fail(request); else if (!['paint', 'ack', 'placement-failed', 'placement-idle'].includes(request.op)) throw new Error(request.op);
        return new Response(JSON.stringify({ ok: true, value: value ?? {} }));
      };
      const ui = new globalThis.UiConnection(undefined, async () => context, false, undefined, undefined, async () => globalThis.verifyFixtureUi); ui.start(); await globalThis.waitFor(() => ui.getSnapshot().state); await ui.rendered(ui.getSnapshot().state);
      return { ui, requests, fail: handler => { fail = handler; }, async replace(generation, chats = 'separate') { await globalThis.waitFor(() => pending.length); pending.shift()(await state(generation, chats)); await globalThis.waitFor(() => ui.getSnapshot().state?.selection.deliveryGeneration === generation); await ui.rendered(ui.getSnapshot().state); }, close() { ui.close(); globalThis.fetch = original; } };
    };
  });
  return page;
}
