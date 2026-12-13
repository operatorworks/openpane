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

export function WindowApplication({ runtime, artifact, customizations, stageExperience, settingsExtras, AgentControls, brand }: { readonly runtime: WindowRuntime; readonly brand?: ReactNode; readonly AgentControls?: import('react').ComponentType<import('./ComposerAgentControls.js').ComposerAgentControlsProps> | undefined; readonly settingsExtras?: ((snapshot: import('./application-controller.js').ApplicationSnapshot) => ReactNode) | undefined; readonly stageExperience: ExperienceStager; readonly artifact?: ReactNode; readonly customizations?: readonly DesktopCustomization[] }) {
  const state = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot, runtime.getSnapshot);
  useEffect(() => {
    runtime.start();
    const close = () => runtime.close();
    const resume = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener('pagehide', close); window.addEventListener('pageshow', resume);
    return () => { window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', resume); };
  }, [runtime]);
  const notice = state.placementNotice ?? state.capabilityNotice;
  return <ExperienceScope connection={runtime.ui} stageExperience={stageExperience}><PersonalizationProvider><DesktopCustomizationProvider>
    {runtime.context.role === 'chat' ? <ChatWindowApplication customizations={customizations} AgentControls={AgentControls} settingsExtras={settingsExtras} suspended={state.closing} controller={runtime.controller} notice={notice} recovery={<>{state.canRetryCreation && <button data-openpane-part="button" type="button" onClick={() => void runtime.retryAssignedCreation()}>Retry assigned creation</button>}<WindowRecoveryControls runtime={runtime} recovery={state.recovery} /></>} />
      : <BrowserApplication brand={brand} AgentControls={AgentControls} settingsExtras={settingsExtras} customizations={customizations} suspended={state.closing} artifact={artifact} controller={runtime.controller} managedLifecycle windowRecovery={<WindowRecoveryControls runtime={runtime} recovery={state.recovery} />} catalogOnly={state.catalogOnly} placementNotice={notice} />}
  </DesktopCustomizationProvider></PersonalizationProvider></ExperienceScope>;
}
