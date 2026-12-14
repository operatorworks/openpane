import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserApplication } from '../../application/reference-application.jsx';
import '@openpane/react/styles.css';

function CustomLayout() {
  return <label>Custom note <input /></label>;
}

createRoot(document.getElementById('root')).render(<BrowserApplication><CustomLayout /></BrowserApplication>);
