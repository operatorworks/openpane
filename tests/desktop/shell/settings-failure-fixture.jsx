import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserApplication } from '../../application/reference-application.jsx';
import '@openpane/react/styles.css';

function FailedLayout() {
  throw new Error('Intentional layout failure');
}

createRoot(document.getElementById('root')).render(<BrowserApplication><FailedLayout /></BrowserApplication>);
