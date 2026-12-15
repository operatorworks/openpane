import React from 'react';
import { DesktopShell as Shell } from '@openpane/react/shell/Shell';
import { LocalDefaultView } from '../../apps/desktop/dist/application/LocalDefaultView.js';
import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../../apps/desktop/dist/application/agent-presentation.js';
import { providerSettings } from '../../apps/desktop/dist/application/ProviderSettings.js';
import { ComposerAgentControls } from '../../apps/desktop/dist/application/ComposerAgentControls.js';
import { useState } from 'react';
import { BrowserApplication as Application } from '@openpane/react/shell/BrowserApplication';
import { ExperienceScope as Scope } from '@openpane/react/application/ExperienceScope';
import { WindowApplication as Window } from '@openpane/react/application/WindowApplication';
import { createApplicationController } from '@openpane/react/application/application-controller';
import { BrowserViewStorage } from '@openpane/react/application/browser-storage';
import { UiConnection } from '@openpane/react/application/ui-connection';
import { createBrowserConnection } from '@openpane/client/service';
import { localUiVerification } from '../../apps/desktop/dist/application/ui-verification.js';
import { requestLocalUi } from '../../apps/desktop/dist/application/ui-request.js';
import { localConversationSource } from '../../apps/desktop/dist/application/conversation-source.js';
import { stageLocalExperience } from '../../apps/desktop/dist/application/experience-resources.js';
export function BrowserApplication(props) {
  const [controller] = useState(() => props.controller ?? createApplicationController({
    compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options), requestLocalUi), ownedViewStorage: BrowserViewStorage, createId: () => crypto.randomUUID(),
  }));
  return <Application onReload={() => window.location.reload()} brand="OpenPane" settingsExtras={providerSettings} AgentControls={ComposerAgentControls} {...props} controller={controller} />;
}
export function ExperienceScope({ connection: supplied, ...props }) {
  const [connection] = useState(() => supplied ?? new UiConnection(requestLocalUi, undefined, undefined, undefined, undefined, undefined, localUiVerification));
  return <Scope {...props} connection={connection} stageExperience={props.stageExperience ?? stageLocalExperience} />;
}
export function WindowApplication(props) { return <Window brand="OpenPane" settingsExtras={providerSettings} AgentControls={ComposerAgentControls} {...props} stageExperience={props.stageExperience ?? stageLocalExperience} />; }

export function DesktopShell(props) { return <Shell onReload={() => window.location.reload()} brand="OpenPane" defaultView={<LocalDefaultView />} {...props} />; }
