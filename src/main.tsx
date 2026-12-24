import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { CLINIC } from './brand';
import { demoEnabled, installDemoServer } from './demo/mockServer';
import { DesktopPlatformProvider } from './platform/desktop';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import './app.css';

if (demoEnabled()) installDemoServer();
document.title = `${CLINIC.name} ${CLINIC.location}`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopPlatformProvider><BrowserRouter><App /></BrowserRouter></DesktopPlatformProvider>
  </StrictMode>,
);
