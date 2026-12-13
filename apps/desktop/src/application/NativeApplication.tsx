import customizations from './customization-selection.js';
import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from './agent-presentation.js';
import { providerSettings } from './ProviderSettings.js';
import { ComposerAgentControls } from './ComposerAgentControls.js';
import { localConversationSource } from './conversation-source.js';
import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { macConnect, createMacConnection } from '@openpane/client/mac';
import type { MacNativeInvoke } from '@openpane/client/mac';
import { ThemeScope, Surface } from '@openpane/react/primitives';
import { BrowserApplication } from '@openpane/react/shell/BrowserApplication';
import { createApplicationController } from '@openpane/react/application/application-controller';
import type { ApplicationController } from '@openpane/react/application/application-controller';
import { usePersonalization } from '@openpane/react/application/use-personalization';
import { PersonalizationSettings } from '@openpane/react/application/PersonalizationSettings';
import { BrowserViewStorage } from '@openpane/react/application/browser-storage';

type Session = { readonly id: string; readonly controller: ApplicationController };
const nativeInvoke: MacNativeInvoke = command => invoke('native_access', { command });
export function NativeApplication() {
  const personalization = usePersonalization();
  const [session, setSession] = useState<Session | null>(null);
  const current = useRef<Session | null>(null);
  const pending = useRef(false);
  const alive = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function connect(): Promise<void> {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const access = await macConnect(nativeInvoke);
      await current.current?.controller.dispose();
      if (!alive.current) return;
      const controller = createApplicationController({ compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createMacConnection(access, nativeInvoke, options), null), createId: () => crypto.randomUUID(),
        ownedViewStorage: { open: failure => BrowserViewStorage.reopen('native-mac-default', failure, { waitForPreviousDocument: true }), reopen: BrowserViewStorage.reopen } });
      current.current = { id: crypto.randomUUID(), controller };
      setSession(current.current);
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Native connection unavailable. Reconnect, or restart OpenPane if the problem continues. Local work is retained.'); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  useEffect(() => {
    void connect();
    return () => { alive.current = false; void current.current?.controller.dispose(); };
  }, []);
  const controls = <section aria-label="Mac connection">
    <p>This Mac connects directly to the OpenPane host on this computer. Your chats, drafts, and unresolved commands stay saved. No command is replayed on reconnect.</p>
    {error && <p role="alert">{error}</p>}
    {busy && <p data-openpane-part="status" role="status">Connecting to the local host…</p>}
  </section>;
  if (personalization.readiness === 'loading') return <p data-openpane-part="status" role="status">Loading local preferences…</p>;
  return session
    ? <BrowserApplication fileExport="copy-only" onReload={() => window.location.reload()} customizations={customizations} brand="OpenPane" settingsExtras={providerSettings} AgentControls={ComposerAgentControls} key={session.id} controller={session.controller} connection={{ kind: 'native', controls, reconnect: () => void connect() }} suspended={busy} />
    : <ThemeScope appearance={personalization.document.appearance === 'system' ? undefined : personalization.document.appearance} className="desktop-shell"><Surface className="landing"><h1>Connect this Mac</h1>
        <p>Start the OpenPane host on this Mac, then reconnect.</p>
        {personalization.diagnostic && <p role="alert">{personalization.diagnostic}</p>}
        {controls}<button data-openpane-part="button" disabled={busy} onClick={() => void connect()}>Reconnect</button>
        <details><summary>Appearance and local recovery</summary><PersonalizationSettings fileExport="copy-only" state={personalization} customizations={[]} namespaces={[]} /></details>
      </Surface></ThemeScope>;
}
