import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../application/agent-presentation.js';
import { providerSettings } from '../application/ProviderSettings.js';
import { ComposerAgentControls } from '../application/ComposerAgentControls.js';
import { localConversationSource } from '../application/conversation-source.js';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { WindowApplication } from '@openpane/react';
import { WindowRuntime } from '@openpane/react';
import { createBrowserConnection } from '@openpane/client/service';
import { requestLocalUi } from '../application/ui-request.js';
import { stageLocalExperience } from '../application/experience-resources.js';
import customizations from '../application/customization-selection.js';
const runtime = new WindowRuntime({ role: 'browser', capability: 'inline' }, { port: null, requestUi: requestLocalUi, compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options)) });
import { DesktopCustomizationProvider } from '@openpane/react/application/DesktopCustomizations';
import { PersonalizationProvider } from '@openpane/react/application/use-personalization';

const container = document.getElementById('root');
if (!container) throw new Error('Local preview root container is missing');
createRoot(container).render(<PersonalizationProvider><DesktopCustomizationProvider>
  <aside role="note" style={{ position: 'fixed', bottom: 0, right: 0, zIndex: 10000, padding: '4px 12px',
    background: '#20242c', color: '#ffffff', fontSize: 12 }}>Unqualified local preview · Full-trust working source · Reload manually while idle</aside>
  <WindowApplication brand="OpenPane" settingsExtras={providerSettings} AgentControls={ComposerAgentControls} runtime={runtime} stageExperience={stageLocalExperience} customizations={customizations} />
</DesktopCustomizationProvider></PersonalizationProvider>);
