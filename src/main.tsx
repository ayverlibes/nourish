import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { importSetupLink } from './lib/github';
import './calories.scss';

// Works offline once visited. Check for a new version on open and every time the app comes back to the
// foreground (iPhone home-screen apps can stay open for days); a new version loads as soon as it's ready.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    window.setInterval(check, 30 * 60 * 1000);
  },
});

// opened from "Set up another device": connect before the app starts, so its first sync uses it
const takeSetupLink = () => {
  if (!importSetupLink()) return false;
  try {
    sessionStorage.setItem('nourish:just-connected', '1');
  } catch {
    /* ignore */
  }
  return true;
};
takeSetupLink();
// …also when the link is opened in a tab where the app is already running
window.addEventListener('hashchange', () => takeSetupLink() && location.reload());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
