import { useEffect, useRef } from 'react';
import { canGoBack } from '@tvm/nav';
import { useNavigate, useViewStack } from '../nav/ViewStackContext';
import { isTextEntryTarget } from '../nav/pointerInput';
import { chooseProfileOnLaunch } from './macPrefs';

const LAUNCHED = 'tvm.mac.launched';
const OPEN_MENUS = '.polish-nav__menu, [role="listbox"], [role="menu"], [data-player-menu], .rd-onboarding';

/** What the Windows window does around the screens: "Who's watching?" as TVM opens, and a question before Esc quits. */
export function MacShell(): null {
  const navigate = useNavigate();
  const root = !canGoBack(useViewStack());
  const atRoot = useRef(root);
  atRoot.current = root;

  useEffect(() => {
    // Once each time the app opens; a reload of the page is not an opening.
    if (sessionStorage.getItem(LAUNCHED) === '1') return;
    sessionStorage.setItem(LAUNCHED, '1');
    if (chooseProfileOnLaunch()) navigate.push('profiles');
  }, [navigate]);

  useEffect(() => {
    const ask = (): void => navigate.pushModal('confirm', { params: {
      title: 'Quit TVM?', body: 'TVM closes. Your profiles, My List and watch history stay on this Mac.', confirmLabel: 'Quit', action: 'shutdown',
    } });
    const onKey = (event: KeyboardEvent): void => {
      if (!atRoot.current || event.repeat || event.metaKey || !['Escape', 'Backspace'].includes(event.key)) return;
      if (isTextEntryTarget(event.target) || document.querySelector(OPEN_MENUS) !== null) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ask();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [navigate]);

  return null;
}
