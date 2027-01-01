import { useEffect, useRef } from 'react';
import { activeEntry, canGoBack, openModals } from '@tvm/nav';
import { invalidateHome } from '../data/media';
import { isKidsProfile, peekActiveProfile } from '../data/profiles';
import { currentFocusKey, requestFocus } from '../nav/focusEngine';
import { isTextEntryTarget } from '../nav/pointerInput';
import { focusKeyFor } from '../nav/railNav';
import { useNavigate, useViewStack } from '../nav/ViewStackContext';
import { chooseProfileOnLaunch } from './macPrefs';

const LAUNCHED = 'tvm.mac.launched';
const OPEN_MENUS = '.polish-nav__menu, [role="listbox"], [role="menu"], [data-player-menu], .rd-onboarding';
/** Where up and down go by what is on screen. The shared page goes round a grid, or stops, in these; Windows goes on. */
const BY_EYE = '.poster-grid, .profile-grid, .mac-search, [data-screen="details"]';

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Which of these boxes an arrow up or down should go to from here: the nearest row, then the nearest in it. */
export function nearestVertical(from: Box, boxes: readonly Box[], direction: 'up' | 'down'): number {
  const middle = (from.left + from.right) / 2;
  let best = -1, bestCost = Infinity;
  boxes.forEach((box, index) => {
    const gap = direction === 'down' ? box.top - from.bottom : from.top - box.bottom;
    if (gap < -4) return;
    const sideways = middle >= box.left && middle <= box.right ? 0 : Math.min(Math.abs(middle - box.left), Math.abs(middle - box.right));
    const cost = Math.max(0, gap) + sideways * 0.35;
    if (cost < bestCost) { bestCost = cost; best = index; }
  });
  return best;
}

function visible(node: HTMLElement): boolean {
  return node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden' && node.closest('[inert]') === null;
}

function focusedNode(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-focused="true"]')).filter(visible).pop() ?? null;
}

function moveVertically(from: HTMLElement, direction: 'up' | 'down'): boolean {
  const scope = from.closest('[data-focus-scope]');
  if (scope === null) return false;
  const nodes = Array.from(scope.querySelectorAll<HTMLElement>('[data-focus-id]'))
    .filter((node) => node !== from && !from.contains(node) && visible(node) && !(node instanceof HTMLButtonElement && node.disabled));
  const nearest = (among: readonly HTMLElement[]): HTMLElement | undefined =>
    among[nearestVertical(from.getBoundingClientRect(), among.map((node) => node.getBoundingClientRect()), direction)];
  // The Back button floats over the page as it scrolls, so it is only ever above everything.
  const floats = (node: HTMLElement): boolean => /(^|-)back$/.test(node.dataset.focusId ?? '') && node.closest('.details__body') !== null;
  const next = nearest(nodes.filter((node) => !floats(node))) ?? (direction === 'up' ? nodes.find(floats) : undefined);
  const key = next === undefined ? null : focusKeyFor(next);
  if (key === null) return false;
  requestFocus(key);
  return true;
}

function press(id: string): void {
  (window as Window & { __tvmMac?: { press: (id: string) => boolean } }).__tvmMac?.press(id);
}

function listNamed(label: string): HTMLSelectElement | null {
  return document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
}

/** Sets a drop-down as if somebody had chosen: `step` along its choices, or back to the first. */
function turn(list: HTMLSelectElement | null, step: 'next' | 'first'): void {
  if (list === null || list.options.length === 0) return;
  list.selectedIndex = step === 'first' ? 0 : (list.selectedIndex + 1) % list.options.length;
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

/** What the Windows window does around the screens: who's watching, a question before Esc quits, and its keys. */
export function MacShell(): null {
  const navigate = useNavigate();
  const stack = useViewStack();
  const now = useRef({ root: true, boxed: false, screen: '', params: {} as Readonly<Record<string, unknown>> });
  const entry = activeEntry(stack);
  now.current = { root: !canGoBack(stack), boxed: openModals(stack).length > 0, screen: entry.name, params: entry.params };
  const playing = stack.entries.some(({ name }) => name === 'player');

  useEffect(() => {
    // Once each time the app opens; a reload of the page is not an opening.
    if (sessionStorage.getItem(LAUNCHED) === '1') return;
    sessionStorage.setItem(LAUNCHED, '1');
    if (chooseProfileOnLaunch()) navigate.push('profiles');
  }, [navigate]);

  // Leaving the player leaves full screen.
  const played = useRef(false);
  const stepped = useRef(-Infinity);
  useEffect(() => {
    if (played.current && !playing && document.fullscreenElement !== null) void document.exitFullscreen();
    played.current = playing;
  }, [playing]);

  // The menu bar: Settings, Search, Refresh.
  useEffect(() => {
    const open = (raw: Event): void => {
      const what = (raw as CustomEvent<string>).detail;
      // Not over a film or an open box, and a child's profile has no Settings.
      if (now.current.boxed || (what === 'settings' && isKidsProfile(peekActiveProfile()))) return;
      if (what === 'refresh') {
        // As F5 on Windows: everything is asked for again, and the page stays where it is.
        invalidateHome();
        if (now.current.root) navigate.reset(now.current.screen, { params: now.current.params });
        else navigate.replace(now.current.screen, { params: now.current.params });
      } else if (what === 'search') navigate.pushModal('search');
      else if (now.current.screen !== what) navigate.push(what);
    };
    window.addEventListener('tvm:mac-open', open);
    return () => window.removeEventListener('tvm:mac-open', open);
  }, [navigate]);

  useEffect(() => {
    const take = (event: KeyboardEvent): void => { event.preventDefault(); event.stopImmediatePropagation(); };
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('.player') !== null) return;
      const list = event.target instanceof HTMLSelectElement ? event.target : null;
      const emptySearch = event.key === 'Escape' && event.target instanceof HTMLInputElement && event.target.value === '' && event.target.closest('.mac-search') !== null;
      const typing = list === null && !emptySearch && isTextEntryTarget(event.target);
      const menu = document.querySelector(OPEN_MENUS) !== null;
      const back = event.key === 'Escape' || event.key === 'Backspace';

      if (back && !typing && !menu && !event.repeat) {
        if (now.current.root) {
          take(event);
          navigate.pushModal('confirm', { params: {
            title: 'Quit TVM?', body: 'TVM closes. Your profiles, My List and watch history stay on this Mac.', confirmLabel: 'Quit', action: 'shutdown',
          } });
        } else if (list !== null) { take(event); navigate.pop(); }
        return;
      }
      if (event.key === 'Enter' && list !== null) {
        take(event);
        // Enter opens a list, as it does on Windows. A WebKit that can't be asked to goes to the next choice instead.
        try { list.showPicker(); } catch { turn(list, 'next'); }
        return;
      }
      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !menu) {
        const direction = event.key === 'ArrowUp' ? 'up' : 'down';
        // A drop-down opens with Space; arrows leave it, as they leave every other control.
        const from = list ?? focusedNode();
        if (from === null || (typing && !from.closest('.mac-search'))) return;
        // Held down, it moves at the pace every other page does.
        if (event.repeat && event.timeStamp - stepped.current < 110) { take(event); return; }
        if (list !== null || from.closest(BY_EYE) !== null) {
          stepped.current = event.timeStamp;
          // At the very end there is nowhere to go, and nothing should go round.
          if (moveVertically(from, direction) || direction === 'down') take(event);
          return;
        }
        // Where the shared page finds nothing to go to, the nearest thing that way.
        if (event.repeat) return;
        const before = currentFocusKey();
        window.setTimeout(() => { if (currentFocusKey() === before && from.isConnected) moveVertically(from, direction); }, 90);
        return;
      }
      if (now.current.screen !== 'live' || typing || list !== null || menu) return;
      const guide: Record<string, () => void> = {
        c: () => press('live-channels'), g: () => turn(listNamed('Filter channels'), 'next'), Home: () => turn(listNamed('Guide day'), 'first'),
        '/': () => press('guide-search'), F3: () => press('guide-search'),
      };
      const run = guide[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (run !== undefined) { take(event); run(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [navigate]);

  return null;
}
