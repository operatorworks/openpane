import { BrowserApplication, createApplicationController } from '@openpane/react';
import { BrowserViewStorage } from '@openpane/react/application/browser-storage';
import { PersonalizationProvider } from '@openpane/react/application/use-personalization';
import { DesktopCustomizationProvider } from '@openpane/react/application/DesktopCustomizations';
import { SOLO_CLIENT_COMPATIBILITY } from '@openpane/contracts/compatibility';
import { localAgentPresentation } from '../application/agent-presentation.js';
import { providerSettings } from '../application/ProviderSettings.js';
import { ComposerAgentControls } from '../application/ComposerAgentControls.js';
import { localConversationSource } from '../application/conversation-source.js';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { createBrowserConnection } from '@openpane/client/service';
import customizations from '../application/customization-selection.js';
const controller = createApplicationController({ ownedViewStorage: BrowserViewStorage, createId: () => crypto.randomUUID(), compatibility: SOLO_CLIENT_COMPATIBILITY, presentation: localAgentPresentation, createSource: options => localConversationSource(createBrowserConnection(options), null) });

const container = document.getElementById('root');
if (!container) throw new Error('Local preview root container is missing');
createRoot(container).render(<>
  <aside role="note" style={{ position: 'fixed', bottom: 0, right: 0, zIndex: 10000, padding: '4px 12px',
    background: '#20242c', color: '#ffffff', fontSize: 12 }}>Unqualified local preview · Full-trust working source · Reload manually while idle</aside>
  <PersonalizationProvider><DesktopCustomizationProvider>
    <BrowserApplication brand="OpenPane" onReload={() => window.location.reload()} settingsExtras={providerSettings} AgentControls={ComposerAgentControls} controller={controller} customizations={customizations} />
  </DesktopCustomizationProvider></PersonalizationProvider>
</>);
