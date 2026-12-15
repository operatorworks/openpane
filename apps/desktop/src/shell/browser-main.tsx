import { localUiVerification } from '../application/ui-verification.js';
import { browserWindowStorage } from '@openpane/react';
import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../application/agent-presentation.js';
import { providerSettings } from '../application/ProviderSettings.js';
import { ComposerAgentControls } from '../application/ComposerAgentControls.js';
import { localConversationSource } from '../application/conversation-source.js';
import { requestLocalUi } from '../application/ui-request.js';
import { stageLocalExperience } from '../application/experience-resources.js';
import { createRoot } from 'react-dom/client';
import { loadWindowContext } from '../application/window-context.js';
import { createBrowserConnection } from '@openpane/client/service';
import { DesktopWindowPort } from '../application/window-context.js';
import customization from '../application/customization-selection.js';
import { ArtifactIdentity } from '../application/ArtifactIdentity.js';
import { WindowRuntime } from '@openpane/react/application/window-runtime';
import { WindowApplication } from '@openpane/react/application/WindowApplication';

const container = document.getElementById('root');
if (!container) throw new Error('Browser development root container is missing');
const root = createRoot(container);
void loadWindowContext().then(context => {
  const runtime = new WindowRuntime({ reload: () => window.location.reload(), storage: browserWindowStorage, requestUi: requestLocalUi, uiVerification: localUiVerification, compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options), requestLocalUi), port: context.role === 'browser' ? null : new DesktopWindowPort(context) });
  root.render(<WindowApplication fileExport={context.role === 'browser' ? 'download' : 'copy-only'} brand="OpenPane" settingsExtras={providerSettings} AgentControls={ComposerAgentControls} stageExperience={stageLocalExperience} runtime={runtime} customizations={customization} artifact={<ArtifactIdentity />} />);
}).catch(error => {
  root.render(<main><h1>Window unavailable</h1><p role="alert">{error instanceof Error ? error.message : String(error)}</p>
    <p>This window could not register with the host. Saved work is preserved.</p><button type="button" onClick={() => window.location.reload()}>Retry window registration</button></main>);
});
