import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { requestPersistentStorage } from './lib/db';
import { startSync } from './lib/sync';
import { applyTheme } from './lib/theme';
import './styles.css';

applyTheme();
requestPersistentStorage();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
