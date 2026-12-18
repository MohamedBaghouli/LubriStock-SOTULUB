import './index.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import { Theme } from '@astryxdesign/core/theme';
import { themes, defaultThemeSlug } from './astryx-themes';
import { appliquerLangue, langue, suivreLangue } from './i18';
import { StrictMode, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { Notifications } from './components/Modal';

appliquerLangue();

function Racine() {
  useSyncExternalStore(suivreLangue, langue);
  const [sombre, setSombre] = useState(() => document.documentElement.dataset.mode === 'dark');
  function changer() {
    const mode = sombre ? 'light' : 'dark';
    document.documentElement.dataset.mode = mode;
    try {
      localStorage.setItem('lubristock-mode', mode);
    } catch {
      /* Mode limité à la session si le stockage est désactivé. */
    }
    setSombre(!sombre);
  }
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={sombre ? 'dark' : 'light'}>
      <App sombre={sombre} changer={changer} />
      <Notifications sombre={sombre} />
    </Theme>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Racine />
  </StrictMode>,
);
