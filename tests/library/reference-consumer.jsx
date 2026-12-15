import { StrictMode } from 'react';
import { ComposerAgentControls } from '@openpane/react/application/ComposerAgentControls';
import { createRoot } from 'react-dom/client';
import { BrowserApplication, WindowApplication, ConversationView, ConversationSurface, Composer, ExperienceScope, createApplicationController, createConversationSource, CONVERSATION_FEATURES } from '@openpane/react';
import { BrowserViewStorage } from '@openpane/react/application/browser-storage';
import { PersonalizationProvider } from '@openpane/react/application/use-personalization';
import { DesktopCustomizationProvider } from '@openpane/react/application/DesktopCustomizations';
import { transcriptProjection } from '@openpane/core/conversation';
import { SERVICE_WIRE_VERSION, EXTENSION_SDK_VERSION } from '@openpane/core';
import { A2UI_CATALOG_ID } from '@openpane/core/a2ui';
import '@openpane/react/styles.css';
import { createTrustedLoader, parseShellUiClientSnapshot } from '@openpane/shell';
import { parseExperienceBundle, scopeExperienceCss } from '@openpane/shell/experience';
import fixture from './signed-fixture.json' with { type: 'json' };
const loader = createTrustedLoader({ ...fixture.policy, parseExperienceBundle });

const scope = { hostId: 'fixture-host', conversationId: 'packed-conversation' };
const agent = { kind: 'provider', namespace: 'fixture', installationId: 'fixture-installation', providerAgentId: 'fixture-agent', protocolVersion: 'fixture-v1',
  id: 'fixture-agent', label: 'Offline fixture agent', commands: ['send', 'approve', 'cancel'], frontendOffers: 'unsupported', imageInput: { kind: 'unsupported', reason: 'Fixture has no image input' }, availability: { kind: 'ready' } };
const messages = [{ messageId: 'first', revision: 1, role: 'assistant', text: 'Packed conversation fixture', complete: true }];
let receive = null, cursor = 0, submissions = 0, actions = 0, selectedAgent = null, finishEdit = null, pendingEdit = false;
let editorA = null, editorB = null;
const lifetimes = new Map();
const document = () => ({ domain: { ...transcriptProjection.initial(), messages: [...messages] }, decisions: {}, receipts: {} });
const snapshot = () => ({ kind: 'snapshot', snapshot: { scope, projectionVersion: transcriptProjection.version, cursor: cursor++, document: document() } });
const connection = {
  async metadata() { return { hostId: scope.hostId, principalId: 'fixture-owner', extensions: [], agents: [agent], defaultAgentId: agent.id,
    compatibility: { wireVersion: SERVICE_WIRE_VERSION, extensionSdkVersion: EXTENSION_SDK_VERSION, nativeRuntime: null, desiredGitRevision: 'fixture', appliedArtifact: { gitRevision: 'fixture', artifactId: 'fixture' } } }; },
  async catalog() { return [{ scope, preview: 'Packed conversation fixture', provider: { namespace: 'fixture', installationId: 'fixture-installation', providerAgentId: 'fixture-agent' } }]; },
  async conversationAgent() { return agent; },
  async create(requested) { return requested; },
  async conversationPermissions() { return { kind: 'unsupported', reason: 'Fixture permissions unavailable' }; },
  async providerObservation() { return { kind: 'not-applicable' }; },
  async continuation() { return { predecessor: null, carried: null, closure: null, successor: null }; },
  async search() { return { items: [], after: null }; },
  async reconcile() { return null; }, async abandon() { return null; },
  async a2uiAction() { actions++; return { kind: 'rejected', reason: 'Offline fixture action acknowledged' }; },
  conversation(target) { return { scope: target,
    async submit(command) {
      submissions++;
      if (command.body.kind === 'send') messages.push({ messageId: command.clientCommandId, revision: 1, role: 'user', text: command.body.text, complete: true });
      await receive?.(snapshot());
      return { kind: 'receipt', receipt: { scope, clientCommandId: command.clientCommandId, hostOperationId: 'fixture-operation', sequence: cursor, state: { kind: 'completed' } } };
    },
    async receipt() { return null; },
    watch(_request, listener) { receive = listener; let finish; const ended = new Promise(resolve => { finish = resolve; }); queueMicrotask(() => listener(snapshot()));
      return { ended, close() { if (receive === listener) receive = null; finish({ kind: 'closed', cursor: cursor - 1, reason: 'Fixture observation closed' }); } }; },
  }; },
};
const operation = { version: '1.0', createSurface: { surfaceId: 'packed-surface', catalogId: A2UI_CATALOG_ID, components: [
  { id: 'root', component: 'Column', children: ['title', 'image', 'action'] },
  { id: 'image', component: 'Image', assetId: 'openpane-mark', alt: 'Catalog mark' },
  { id: 'title', component: 'Text', text: 'Packed A2UI surface' },
  { id: 'action', component: 'Button', label: 'Fixture surface action', action: { event: { name: 'select', context: { itemId: 'fixture-item' } } } },
], dataModel: {} } };
const publication = { scope, surfaceId: 'packed-surface', publicationId: 'fixture-publication', revision: 1, sequence: 1, position: 1,
  publishedAtMs: 1, digest: 'a'.repeat(64), event: { type: 'ACTIVITY_SNAPSHOT', activityType: 'a2ui-surface', replace: true, messageId: 'fixture-surface-message', content: { a2ui_operations: [operation] } } };
const capabilities = Object.fromEntries(CONVERSATION_FEATURES.map(feature => [feature, { kind: 'available', value: true }]));
const source = createConversationSource({ connection, authority: { id: 'fixture-executor' }, capabilities, readDisplay: async () => [publication] });
let controller = createApplicationController({ createSource: () => source, ownedViewStorage: BrowserViewStorage, createId: () => crypto.randomUUID() });
let ui = { state: null, diagnostic: 'Offline fixture transport', localBuiltin: false, deliveryContext: JSON.stringify({ role: 'main', hostId: scope.hostId, profileId: 'fixture-profile', viewId: 'fixture-view', brokerInstance: 'fixture-broker', label: 'main', documentIncarnation: 'fixture-document' }),
  validatedVisual: { kind: 'none' }, confirmedGeneration: null, displayView: { kind: 'none' } };
const listeners = new Set();
const emit = () => { for (const listener of listeners) listener(); };
const transport = {
  getSnapshot: () => ui, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  start() {}, close() {}, async rendered() {}, async failed(_state, reason) { throw new Error(reason); }, async restore() {}, refreshDisplay() {},
  selectScope(selected) { ui = { ...ui, displayView: selected ? { kind: 'ready', scope, subscriptionId: 'fixture-subscription', publications: [publication] } : { kind: 'none' } }; emit(); },
};
const stageExperience = async (state, signal) => {
  if (!state.bundle) return null;
  signal.throwIfAborted();
  const experience = loader.experience(state.context.revision, fixture.bundle);
  const stylesheet = globalThis.document.createElement('style');
  stylesheet.media = 'not all';
  stylesheet.textContent = scopeExperienceCss(experience.bundle.stylesheet, experience.bundle.digest, new Set(), () => { throw new Error('Unexpected asset'); });
  globalThis.document.head.append(stylesheet);
  return { experience, stylesheet, assetUrls: new Map(), dispose() { stylesheet.remove(); } };
};
const root = createRoot(globalThis.document.getElementById('root'));
root.render(<ExperienceScope connection={transport} stageExperience={stageExperience}><PersonalizationProvider><DesktopCustomizationProvider>
  <BrowserApplication brand="OpenPane" controller={controller} managedLifecycle artifact={<span>Offline packed reference consumer</span>} />
</DesktopCustomizationProvider></PersonalizationProvider></ExperienceScope>);
await controller.start();
globalThis.packedConsumer = {
  source, controller, get selectedAgent() { return selectedAgent; }, get pendingEdit() { return pendingEdit; },
  renderSurface(surfaceId, revision, text) {
    const next = structuredClone(publication);
    next.surfaceId = surfaceId; next.revision = revision;
    next.event.content.a2ui_operations[0].createSurface.surfaceId = surfaceId;
    next.event.content.a2ui_operations[0].createSurface.components.find(component => component.id === 'title').text = text;
    root.render(<ConversationSurface publication={next} dispatch={async () => ({ kind: 'rejected', reason: 'Fixture' })} />);
  },
  picker() {
    root.render(<Composer id="probe-composer" text="" onText={() => {}} placeholder="Probe" canSend={false} onSend={() => {}}
      leading={<ComposerAgentControls agents={[agent, { ...agent, id: 'second-agent', label: 'Second fixture agent' }]} agent={agent} enabled hasConversation={false} onStartConversation={id => { selectedAgent = id; }} />} />);
  },
  draft(which) {
    const active = controller.getSnapshot().active;
    if (!editorA) {
      let snapshotA = { ...active.store.getSnapshot(), draft: 'A original draft' };
      editorA = { ...active.store, getSnapshot: () => snapshotA, subscribe: () => () => {},
        setDraft(text) { pendingEdit = true; return new Promise(resolve => { finishEdit = () => { snapshotA = { ...snapshotA, draft: text }; resolve(); }; }); } };
      const snapshotB = { ...active.store.getSnapshot(), draft: 'B original draft' };
      editorB = { ...active.store, getSnapshot: () => snapshotB, subscribe: () => () => {} };
    }
    root.render(<ConversationView active={{ ...active, store: which === 'a' ? editorA : editorB }} actions={controller.conversationActions(active)} enabled storageFailure="" />);
  },
  finishDraft() { finishEdit(); },
  lifecycle(which) {
    if (!lifetimes.has(which)) {
      const state = { closing: false, placementNotice: null, capabilityNotice: null, canRetryCreation: false, recovery: { kind: 'none' }, catalogOnly: false };
      const runtime = { context: { role: 'browser', capability: 'inline' }, controller, ui: transport, starts: 0, closes: 0,
        start() { this.starts++; }, close() { this.closes++; }, getSnapshot: () => state, subscribe: () => () => {} };
      lifetimes.set(which, runtime);
    }
    root.render(<StrictMode><WindowApplication runtime={lifetimes.get(which)} stageExperience={stageExperience} /></StrictMode>);
  },
  lifetimes: () => Object.fromEntries([...lifetimes].map(([id, value]) => [id, { starts: value.starts, closes: value.closes }])),
  async deniedDisplay() {
    const denied = createConversationSource({ connection, authority: { id: 'denied-display-fixture' }, capabilities: { ...capabilities, displayRead: { kind: 'denied', reason: 'Fixture display read denied' }, send: { kind: 'unsupported', reason: 'Fixture message sending unavailable' } } });
    const app = createApplicationController({ createSource: () => denied, ownedViewStorage: BrowserViewStorage, createId: () => crypto.randomUUID() });
    await controller.dispose();
    root.render(<ExperienceScope connection={transport} stageExperience={stageExperience}><PersonalizationProvider><DesktopCustomizationProvider>
      <BrowserApplication controller={app} managedLifecycle />
    </DesktopCustomizationProvider></PersonalizationProvider></ExperienceScope>);
    controller = app; editorA = null; editorB = null;
    await app.start(); await app.open(scope);
    return app;
  },
  unmount: async () => { root.unmount(); await controller.dispose(); },
  get submissions() { return submissions; }, get actions() { return actions; },
  open: () => controller.open(scope),
  async childWindow() {
    await controller.getSnapshot().active.store.setDraft('Draft survives child composition');
    const state = { closing: false, placementNotice: null, capabilityNotice: null, canRetryCreation: false, recovery: { kind: 'none' }, catalogOnly: false };
    const runtime = { context: { role: 'chat', reservation: { scope } }, controller, ui: transport, start() {}, close() {},
      getSnapshot: () => state, subscribe: () => () => {} };
    const customizations = [{ manifest: { namespace: 'packed', trust: 'full', sdkVersion: EXTENSION_SDK_VERSION, entries: [{ kind: 'desktop', module: './fixture.js' }] },
      async load() { return { default: { kind: 'desktop', sdkVersion: EXTENSION_SDK_VERSION, activate() {
        return { modules: [], overrides: { transcript: () => <p>Chat customization from packed exports</p> }, dispose() {} };
      } } }; } }];
    root.render(<WindowApplication runtime={runtime} stageExperience={stageExperience} customizations={customizations}
      AgentControls={() => <span>Injected packed agent control</span>} />);
  },
  theme() {
    ui = { ...ui, state: parseShellUiClientSnapshot(fixture.snapshot, value => loader.context(value)) }; emit();
  },
};
