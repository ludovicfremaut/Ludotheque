import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { initAi } from './services/ai';
import { initNative, isNative } from './services/native';
import { store } from './services/store';
import './styles/app.css';

// Mise à jour automatique : on vérifie la présence d'une nouvelle version au retour sur l'app
// (iPhone garde l'app ouverte longtemps) et toutes les 30 minutes. L'app des stores, elle, est mise à jour par le store.
if (!isNative) registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => void reg.update().catch(() => undefined);
    setInterval(check, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  },
});
void store.init();
void initAi();
void initNative();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
