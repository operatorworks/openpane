import { useEffect, useSyncExternalStore } from 'react';
import { BrowserApplication } from '../shell/BrowserApplication.js';
import type { ReactNode } from 'react';
import type { DesktopCustomization } from './DesktopCustomizations.js';
import { ChatWindowApplication } from './ChatWindowApplication.js';
import type { ExperienceStager } from './ExperienceScope.js';
import { ExperienceScope } from './ExperienceScope.js';
import { PersonalizationProvider } from './use-personalization.js';
import { DesktopCustomizationProvider } from './DesktopCustomizations.js';
import { WindowRecoveryControls } from './WindowRecoveryControls.js';
import type { WindowRuntime } from './window-runtime.js';

export function WindowApplication({ fileExport, runtime, artifact, customizations, stageExperience, settingsExtras, AgentControls, brand }: { readonly fileExport?: 'download' | 'copy-only' | undefined; readonly runtime: WindowRuntime; readonly brand?: ReactNode; readonly AgentControls?: import('react').ComponentType<import('./ComposerAgentControls.js').ComposerAgentControlsProps> | undefined; readonly settingsExtras?: ((snapshot: import('./application-controller.js').ApplicationSnapshot) => ReactNode) | undefined; readonly stageExperience: ExperienceStager; readonly artifact?: ReactNode; readonly customizations?: readonly DesktopCustomization[] }) {
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  useEffect(() => {
    owners.set(runtime, (owners.get(runtime) ?? 0) + 1);
    runtime.start();
    const close = () => runtime.close();
    const resume = (event: PageTransitionEvent) => { if (event.persisted) runtime.reload?.(); };
    window.addEventListener('pagehide', close); window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', resume);
      const remaining = (owners.get(runtime) ?? 1) - 1;
      if (remaining) owners.set(runtime, remaining); else owners.delete(runtime);
      queueMicrotask(() => { if (!owners.has(runtime)) close(); });
    };
  }, [runtime]);
  const notice = state.placementNotice ?? state.capabilityNotice;
  return <ExperienceScope connection={runtime.ui} stageExperience={stageExperience}><PersonalizationProvider><DesktopCustomizationProvider>
    {runtime.context.role === 'chat' ? <ChatWindowApplication fileExport={fileExport} onReload={runtime.reload} customizations={customizations} AgentControls={AgentControls} settingsExtras={settingsExtras} suspended={state.closing} controller={runtime.controller} notice={notice} recovery={<>{state.canRetryCreation && <button data-openpane-part="button" type="button" onClick={() => void runtime.retryAssignedCreation()}>Retry assigned creation</button>}<WindowRecoveryControls runtime={runtime} recovery={state.recovery} /></>} />
      : <BrowserApplication fileExport={fileExport} onReload={runtime.reload} brand={brand} AgentControls={AgentControls} settingsExtras={settingsExtras} customizations={customizations} suspended={state.closing} artifact={artifact} controller={runtime.controller} managedLifecycle windowRecovery={<WindowRecoveryControls runtime={runtime} recovery={state.recovery} />} catalogOnly={state.catalogOnly} placementNotice={notice} />}
  </DesktopCustomizationProvider></PersonalizationProvider></ExperienceScope>;
}

const owners = new WeakMap<WindowRuntime, number>();
