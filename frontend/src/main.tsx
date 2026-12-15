import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import { Theme } from '@astryxdesign/core/theme';
import { themes, defaultThemeSlug } from './astryx-themes';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

function Racine() {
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
    </Theme>
  );
}
try {
  document.documentElement.dataset.mode = localStorage.getItem('lubristock-mode') === 'dark' ? 'dark' : 'light';
} catch {
  document.documentElement.dataset.mode = 'light';
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Racine />
  </StrictMode>,
);
