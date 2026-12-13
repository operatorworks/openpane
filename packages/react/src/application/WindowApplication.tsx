import { useOwnedLifetime } from './use-owned-lifetime.js';
import { useSyncExternalStore } from 'react';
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
  useOwnedLifetime(runtime, { start: () => runtime.start(), close: () => runtime.close(), reload: runtime.reload });
  const notice = state.placementNotice ?? state.capabilityNotice;
  return <ExperienceScope connection={runtime.ui} stageExperience={stageExperience}><PersonalizationProvider><DesktopCustomizationProvider>
    {runtime.context.role === 'chat' ? <ChatWindowApplication fileExport={fileExport} onReload={runtime.reload} customizations={customizations} AgentControls={AgentControls} settingsExtras={settingsExtras} suspended={state.closing} controller={runtime.controller} notice={notice} recovery={<>{state.canRetryCreation && <button data-openpane-part="button" type="button" onClick={() => void runtime.retryAssignedCreation()}>Retry assigned creation</button>}<WindowRecoveryControls runtime={runtime} recovery={state.recovery} /></>} />
      : <BrowserApplication fileExport={fileExport} onReload={runtime.reload} brand={brand} AgentControls={AgentControls} settingsExtras={settingsExtras} customizations={customizations} suspended={state.closing} artifact={artifact} controller={runtime.controller} managedLifecycle windowRecovery={<WindowRecoveryControls runtime={runtime} recovery={state.recovery} />} catalogOnly={state.catalogOnly} placementNotice={notice} />}
  </DesktopCustomizationProvider></PersonalizationProvider></ExperienceScope>;
}

