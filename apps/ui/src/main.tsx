import './compat';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@tvm/design/tokens.css';
import './app.css';
import { App } from './App';
import { ViewStackProvider } from './nav/ViewStackProvider';
import { startDesktopShell, startTvStage } from './tvStage';
import { startPointerInput } from './nav/pointerInput';
import { startMenuSounds } from './nav/menuSounds';
import { startPhoneViewport } from './nav/phoneViewport';
import { startDeviceChrome } from './nav/deviceChrome';
import { applyPlanClass, fetchPlan, themeUnlocked } from './data/plan';
import { hydratePrefs } from './data/prefs';
import { applyStoredTheme, applyTheme, readStoredTheme } from './theme/apply';
import { applyAccent, applyFont, applyTransparency } from './theme/appearance';
import './theme/polish.css';
import './theme/browse.css';
import './mac/mac.css';
import { applyStoredMotionPreference, applyStoredPerformanceMode } from './theme/motion';
import { applyStoredLanguage } from './i18n/locale';
import { restoreLayoutGrid } from './data/devTools';

startTvStage();
startDesktopShell();
startPointerInput();
startMenuSounds();
startPhoneViewport();
startDeviceChrome();
applyStoredLanguage();
applyStoredTheme();
applyAccent();
applyFont();
applyTransparency();
applyStoredMotionPreference();
applyStoredPerformanceMode();
restoreLayoutGrid();
void hydratePrefs();
void fetchPlan().then((plan) => {
  applyPlanClass(plan);
  if (!themeUnlocked(plan, readStoredTheme())) applyTheme('dark');
});

const container = document.getElementById('root');
if (container === null) throw new Error('TVM UI could not find #root');

createRoot(container).render(
  <StrictMode>
    {window.location.pathname === '/donate' ? <ViewStackProvider initialScreen="donate" /> : <App />}
  </StrictMode>,
);
