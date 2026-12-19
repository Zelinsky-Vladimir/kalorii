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

// Картинки продуктов убраны: удаляем их старый кэш (был в версии 1.0.13), если он остался
if ('caches' in window) caches.delete('off-images').catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
