import React from 'react';
import { createRoot } from 'react-dom/client';
import { DesktopShell } from '../../application/reference-application.jsx';
import '@openpane/react/styles.css';

function FailedLayout() {
  throw new Error('Intentional content failure');
}

createRoot(document.getElementById('root')).render(<DesktopShell><FailedLayout /></DesktopShell>);
