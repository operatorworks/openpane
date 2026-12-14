import { LocalDefaultView } from '../application/LocalDefaultView.js';
import { PersonalizationProvider } from '@openpane/react/application/use-personalization';
import { DesktopCustomizationProvider } from '@openpane/react/application/DesktopCustomizations';
import { createRoot } from 'react-dom/client';
import { DesktopShell } from '@openpane/react/shell/Shell';
import { NativeApplication } from '../application/NativeApplication.js';

const container = document.getElementById('root');
if (!container) throw new Error('Desktop root container is missing');
createRoot(container).render(<PersonalizationProvider><DesktopCustomizationProvider>{location.protocol === 'tauri:' ? <NativeApplication /> : <DesktopShell onReload={() => window.location.reload()} brand="OpenPane" defaultView={<LocalDefaultView />} />}</DesktopCustomizationProvider></PersonalizationProvider>);
