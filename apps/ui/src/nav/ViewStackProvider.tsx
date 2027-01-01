import { Component, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation';
import {
  activeEntry,
  canGoBack,
  createViewStack,
  onIntent,
  openModals,
  viewStack,
  viewStackReducer,
  visibleScreen,
} from '@tvm/nav';
import type { PushOptions, ViewEntry, ViewStackAction } from '@tvm/nav';
import { inMacApp } from '../mac/macApp';
import { MacShell } from '../mac/MacShell';
import {
  activateFocused,
  currentFocusKey,
  focusExists,
  moveFocus,
  requestFocus,
  startFocusEngine,
} from './focusEngine';
import { acceptHeldHop, createAxisHopQueue } from './hopQueue';
import { isWrappingTrack, settleWrappingTrack, wrapLoopingTrack } from './loopingRail';
import { isTextEntryTarget, RAIL_SELECTOR } from './pointerInput';
import { edgeSwipeGoesBack } from './phoneViewport';
import { focusKeyFor, isVerticalNavContext, neighborFocusTarget, ribbonFocusTarget } from './railNav';
import { conveyorHop, wrapHop } from './wrapFocus';
import { FocusScopeProvider, ViewStackContextProvider, useNavigate as useScreenNavigate } from './ViewStackContext';
import type { Navigate } from './ViewStackContext';
import { screenDefinition } from './registry';
import { apiFetch, setActiveProfileId } from '../data/media';
import { LoadingScreen } from '../components/LoadingScreen';
import { FocusButton } from '../components/FocusButton';
import { MobilePlanGate } from '../components/MobilePlanGate';
import { introPlayedThisSession, shouldSkipIntro, TvmIntro } from '../brand/TvmIntro';
import { installEasterEggs } from '../brand/easterEggs';
import { presentPendingChangelog } from '../data/changelog';

startFocusEngine();

async function resolveRoot(): Promise<string> {
  if (new URLSearchParams(window.location.search).get('recovery') === '1') return 'recovery';
  try {
    const response = await apiFetch('/api/profiles', { signal: AbortSignal.timeout(2500) });
    if (response.ok) {
      const body = (await response.json()) as { activeId?: string };
      if (typeof body.activeId === 'string' && body.activeId !== '') setActiveProfileId(body.activeId);
    }
  } catch {
    // Hub still opens if Core is down. TVM Stream asks for a token later.
  }
  return 'hub';
}

function isEditable(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function runHorizontalHop(active: HTMLElement, intent: 'left' | 'right'): void {
  const wrapping = active.closest<HTMLElement>('.rail__track');
  if (wrapping !== null && isWrappingTrack(wrapping)) settleWrappingTrack(wrapping);

  const conveyor = conveyorHop(active, intent);
  if (conveyor !== null) {
    const key = focusKeyFor(conveyor.next);
    if (key !== null) {
      wrapLoopingTrack(conveyor.track, intent, () => requestFocus(key));
      return;
    }
  }
  const hop = wrapHop(active, intent);
  if (hop.next !== null) {
    const key = focusKeyFor(hop.next);
    if (key !== null) {
      requestFocus(key);
      return;
    }
  }
  if (hop.consume) return;
  moveFocus(intent);
}

function runVerticalHop(active: HTMLElement, intent: 'up' | 'down'): void {
  const hop = wrapHop(active, intent);
  if (hop.next !== null) {
    const key = focusKeyFor(hop.next);
    if (key !== null) {
      requestFocus(key);
      return;
    }
  }
  if (hop.consume) return;

  const next = neighborFocusTarget(active, intent);
  if (next !== null) {
    requestFocus(next);
    return;
  }
  if (intent === 'up') {
    const ribbon = ribbonFocusTarget(active);
    if (ribbon !== null) {
      requestFocus(ribbon);
      return;
    }
  }
  if (isVerticalNavContext(active)) return;
  moveFocus(intent);
}

/**
 * Holds the view stack, turns remote intents into stack actions, and keeps
 * something focused at all times.
 *
 * The reducer in `@tvm/nav` owns the navigation rules. This component owns
 * only the bridge to React and to the focus engine, and it is the sole place
 * subscribed to remote input.
 */
export function ViewStackProvider({ initialScreen }: { initialScreen?: 'donate' } = {}): React.JSX.Element {
  const [root, setRoot] = useState<string | null>(initialScreen ?? null);
  const [introDone, setIntroDone] = useState(() => initialScreen !== undefined || shouldSkipIntro() || introPlayedThisSession());

  useEffect(() => {
    let active = true;
    if (initialScreen === undefined) void resolveRoot().then((name) => { if (active) setRoot(name); });
    return () => { active = false; };
  }, [initialScreen]);

  useEffect(() => installEasterEggs(), []);

  if (root === 'recovery') {
    return <ViewStack root={root} />;
  }

  if (!introDone) {
    return (
      <div className="app" data-screen="boot">
        <TvmIntro variant="tvm" pending={root === null} onDone={() => setIntroDone(true)} />
      </div>
    );
  }

  if (root === null) {
    return (
      <div className="app" data-screen="boot">
        <LoadingScreen
          variant="tvm"
          holdIfRecent
          eyebrow="TVM"
          title="Starting…"
          body="Loading your home screen. The remote is ready as soon as Hub appears."
        />
      </div>
    );
  }

  return <ViewStack root={root} />;
}

function ViewStack({ root }: { root: string }): React.JSX.Element {
  const [state, dispatch] = useReducer(viewStackReducer, root, createViewStack);

  // Leaving a screen records where focus was, so returning restores it. Doing
  // this inside navigate means no screen has to remember to do it.
  const rememberThenDispatch = useCallback((action: ViewStackAction) => {
    dispatch(viewStack.rememberFocus(currentFocusKey()));
    dispatch(action);
  }, []);

  const navigate = useMemo<Navigate>(
    () => root === 'donate' ? {
      push: () => undefined, pushModal: () => undefined, replace: () => undefined,
      pop: () => undefined, home: () => undefined, reset: () => undefined,
    } : ({
      push: (name: string, options?: PushOptions) => rememberThenDispatch(viewStack.push(name, options)),
      pushModal: (name: string, options?: PushOptions) =>
        // Search is a page of its own in the Mac app, as on Windows.
        rememberThenDispatch(name === 'search' && inMacApp() ? viewStack.reset(name, options) : viewStack.pushModal(name, options)),
      replace: (name: string, options?: PushOptions) =>
        rememberThenDispatch(viewStack.replace(name, options)),
      // The Mac's tabs are each a first page, as on Windows, so home is the Hub and not whichever came first.
      pop: () => dispatch(inMacApp() && document.documentElement.dataset.canGoBack === 'false' ? viewStack.reset('hub') : viewStack.pop()),
      home: () => dispatch(inMacApp() ? viewStack.reset('hub') : viewStack.home()),
      reset: (name: string, options?: PushOptions) => dispatch(viewStack.reset(name, options)),
    }),
    [rememberThenDispatch, root],
  );

  const active = activeEntry(state);
  const stackLengthRef = useRef(state.entries.length);
  const historyDepthRef = useRef(state.entries.length);
  const historySeqRef = useRef(0);
  const fromPopstateRef = useRef(false);
  stackLengthRef.current = state.entries.length;

  useEffect(() => {
    if (root === 'donate' || typeof window === 'undefined' || typeof window.history === 'undefined') return undefined;
    const currentDepth = state.entries.length;
    if (fromPopstateRef.current) {
      fromPopstateRef.current = false;
      historyDepthRef.current = currentDepth;
      return undefined;
    }
    if (currentDepth > historyDepthRef.current) {
      historySeqRef.current += 1;
      try {
        window.history.pushState({ tvmSeq: historySeqRef.current, depth: currentDepth }, '');
      } catch {
        // Ignore history restrictions in sandboxed viewers.
      }
      historyDepthRef.current = currentDepth;
    } else if (currentDepth < historyDepthRef.current) {
      try {
        window.history.replaceState({ tvmSeq: historySeqRef.current, depth: currentDepth }, '');
      } catch {
        // Ignore history restrictions.
      }
      historyDepthRef.current = currentDepth;
    }
    return undefined;
  }, [root, state.entries.length]);

  useEffect(() => {
    if (root === 'donate' || typeof window === 'undefined') return undefined;
    const onPopState = (): void => {
      if (stackLengthRef.current <= 1) return;
      fromPopstateRef.current = true;
      dispatch(viewStack.pop());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [root]);

  // Tells a native shell whether its Back button has anywhere to go in here,
  // or should leave the app — Android's Back is not a swipe the page can see.
  useEffect(() => {
    document.documentElement.dataset.canGoBack = canGoBack(state) ? 'true' : 'false';
  }, [state]);
  useEffect(() => {
    const back = (): void => {
      // The Mac's side button and Cmd [ do what Back does on Windows: nothing on a first page, and an open menu only closes.
      if (inMacApp() && (document.documentElement.dataset.canGoBack === 'false' || document.querySelector('.polish-nav__menu') !== null)) return;
      navigate.pop();
    };
    window.addEventListener('tvm:navigate-back', back);
    return () => window.removeEventListener('tvm:navigate-back', back);
  }, [navigate]);
  useEffect(() => {
    if (root === 'donate') return undefined;
    const onShortcut = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      if (isTextEntryTarget(event.target) || isEditable(event.target)) return;
      if (document.querySelector('.rd-onboarding') !== null) return;
      const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
      const isPalette = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey;
      if (!isSlash && !isPalette) return;
      if (activeEntry(state).name === 'search') return;
      event.preventDefault();
      navigate.pushModal('search', {
        params: { from: ['hub', 'home'].includes(visibleScreen(state).name) ? 'home' : 'app' },
      });
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [navigate, root, state]);
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const down = (event: PointerEvent): void => {
      if (isTextEntryTarget(event.target)) return;
      if (event.target instanceof Element && event.target.closest(`.player, [data-player], ${RAIL_SELECTOR}`)) return;
      tracking = event.clientX <= 28;
      startX = event.clientX;
      startY = event.clientY;
    };
    const up = (event: PointerEvent): void => {
      if (!tracking) return;
      tracking = false;
      if (edgeSwipeGoesBack(startX, event.clientX - startX, event.clientY - startY)) {
        window.dispatchEvent(new Event('tvm:navigate-back'));
      }
    };
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  useEffect(() => {
    if (root === 'recovery') return;
    void presentPendingChangelog((name, options) => navigate.pushModal(name, options));
  }, [navigate, root]);
  const activeKeyRef = useRef(active.key);
  activeKeyRef.current = active.key;

  useEffect(() => {
    let lastHopAt = Number.NEGATIVE_INFINITY;
    let queuedScope = activeKeyRef.current;
    const dpad = createAxisHopQueue((direction) => {
      if (queuedScope !== activeKeyRef.current) return;
      lastHopAt = performance.now();
      const node = document.activeElement;
      if (!(node instanceof HTMLElement)) {
        moveFocus(direction);
        return;
      }
      if (direction === 'left' || direction === 'right') runHorizontalHop(node, direction);
      else runVerticalHop(node, direction);
    });
    const stop = onIntent(
      window,
      ({ intent, source }) => {
        window.dispatchEvent(new CustomEvent('tvm:user-activity'));
        if (intent !== 'left' && intent !== 'right' && intent !== 'up' && intent !== 'down') dpad.reset();
        if (
          intent === 'playPause' ||
          intent === 'play' ||
          intent === 'pause' ||
          intent === 'stop' ||
          intent === 'rewind' ||
          intent === 'fastForward' ||
          intent === 'next' ||
          intent === 'previous' ||
          intent === 'volumeUp' ||
          intent === 'volumeDown' ||
          intent === 'mute' ||
          intent === 'info'
        ) {
          source.preventDefault();
          window.dispatchEvent(new CustomEvent('tvm:media-intent', { detail: intent }));
          return;
        }

        // A focused text field owns typing, Space, and Backspace. OK/Enter
        // confirms so a remote can continue after a paste. The D-pad leaves
        // the field so Continue stays reachable.
        if (isEditable(source.target) || isTextEntryTarget(source.target)) {
          if (intent === 'select' && (source.key === 'Enter' || source.key === 'NumpadEnter')) {
            source.preventDefault();
            if (source.target instanceof HTMLElement) {
              source.target.dispatchEvent(new CustomEvent('tvm:field-confirm', { bubbles: true }));
            }
            return;
          }
          if (intent === 'select') {
            return;
          }
          if (intent === 'up' || intent === 'down' || intent === 'left' || intent === 'right') {
            source.preventDefault();
            moveFocus(intent);
            return;
          }
          if (intent === 'back' && source.key === 'Escape') {
            source.preventDefault();
            dispatch(viewStack.pop());
          }
          if (intent === 'home') {
            source.preventDefault();
            dispatch(viewStack.home());
          }
          return;
        }

        source.preventDefault();
        if (intent === 'left' || intent === 'right' || intent === 'up' || intent === 'down') {
          const now = performance.now();
          if (!acceptHeldHop(source.repeat, now, lastHopAt)) return;
          queuedScope = activeKeyRef.current;
          dpad.push(intent);
          return;
        }
        if (intent === 'select') {
          activateFocused();
          return;
        }
        if (intent === 'back') dispatch(viewStack.pop());
        if (intent === 'home') dispatch(viewStack.home());
      },
      { preventDefault: false },
    );
    const cancelHops = (): void => dpad.reset();
    window.addEventListener('blur', cancelHops);
    document.addEventListener('pointerdown', cancelHops, true);
    return () => {
      window.removeEventListener('blur', cancelHops);
      document.removeEventListener('pointerdown', cancelHops, true);
      dpad.reset();
      stop();
    };
  }, []);

  // Focus follows the top of the stack: the key remembered on the way out if
  // it still exists, otherwise the entry itself, which resolves to the
  // screen's first or last-focused child. Poster rails mount after chrome, so
  // a remembered card may not be registered on the first paint.
  const appliedRef = useRef<string | null>(null);
  useEffect(() => {
    if (appliedRef.current === active.key) return;
    appliedRef.current = active.key;

    const remembered = active.focusKey;
    const apply = (): boolean => {
      if (remembered !== null && focusExists(remembered)) {
        requestFocus(remembered);
        return true;
      }
      requestFocus(active.key);
      return remembered === null;
    };

    if (apply()) return undefined;

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (apply() || attempts > 12) window.clearInterval(timer);
    }, 16);
    return () => window.clearInterval(timer);
  }, [active.key, active.focusKey]);

  // The safety net behind "focus can never be lost". An element that unmounts
  // while focused leaves the document focused on nothing, and on a television
  // that is a dead remote.
  useEffect(() => {
    const repair = (): void => {
      const parked = document.activeElement;
      if (parked !== null && parked !== document.body) return;
      requestFocus(activeKeyRef.current);
    };

    const onFocusOut = (): void => {
      // Let the browser settle on the next element before judging it lost.
      window.setTimeout(repair, 0);
    };

    document.addEventListener('focusout', onFocusOut);
    return () => document.removeEventListener('focusout', onFocusOut);
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const node = event.target;
      if (!(node instanceof Element) || isTextEntryTarget(node)) return;
      // Finger-down must not D-pad-focus. iOS often labels a touch as mouse;
      // phone-shell is the injected flag that pointerInput already treats as tap.
      if (event.pointerType === 'touch' || document.documentElement.classList.contains('phone-shell')) return;
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
        document.documentElement.classList.add('desktop-shell');
      }
      // pointerInput focuses and activates on pointerup. Focusing here
      // re-renders the card before the click, so the title never opens and a
      // conveyor copy teleports the row onto the other set.
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  const screen = visibleScreen(state);
  const modals = openModals(state);
  const modalOpen = modals.length > 0;

  const contextValue = useMemo(() => ({ state, navigate }), [state, navigate]);

  return (
    <ViewStackContextProvider value={contextValue}>
      {inMacApp() && root !== 'donate' && <MacShell />}
      <div className="app">
        {/* inert keeps the screen beneath a modal out of reach of the pointer,
            the tab order and assistive technology; isFocusBoundary on the
            modal keeps the D-pad out. */}
        <div className="app__screen" inert={modalOpen}>
          <EntryHost key={screen.key} entry={screen} isModal={false} />
        </div>

        {modals.map((modal) => (
          <EntryHost key={modal.key} entry={modal} isModal inactive={modal.key !== active.key} />
        ))}
      </div>
    </ViewStackContextProvider>
  );
}

interface EntryHostProps {
  entry: ViewEntry;
  isModal: boolean;
  inactive?: boolean;
}

function EntryHost({ entry, isModal, inactive = false }: EntryHostProps): React.JSX.Element {
  const definition = screenDefinition(entry.name);
  const focusId =
    typeof definition.defaultFocus === 'function' ? definition.defaultFocus(entry.params) : definition.defaultFocus;
  const preferredChildFocusKey = focusId === undefined ? undefined : `${entry.key}/${focusId}`;

  const { ref, focusKey } = useFocusable<object, HTMLDivElement>({
    focusKey: entry.key,
    focusable: false,
    saveLastFocusedChild: true,
    trackChildren: true,
    autoRestoreFocus: true,
    isFocusBoundary: isModal,
    preferredChildFocusKey,
  });

  const Screen = definition.component;

  return (
    <FocusContext.Provider value={focusKey}>
      <FocusScopeProvider value={entry.key}>
        <div
          ref={ref}
          className={isModal ? 'modal-layer' : 'screen-layer'}
          inert={inactive}
          data-screen={entry.name}
          data-focus-scope={entry.key}
        >
          <ScreenGuard>
            <Suspense fallback={<ScreenLoading />}>
              <ScreenReady entry={entry}>
                <MobilePlanGate screen={entry.name}><Screen params={entry.params} /></MobilePlanGate>
              </ScreenReady>
            </Suspense>
          </ScreenGuard>
        </div>
      </FocusScopeProvider>
    </FocusContext.Provider>
  );
}

function ScreenLoading(): React.JSX.Element {
  return <LoadingScreen title="Opening…" body="Getting your screen ready." actions={<ScreenBack />} />;
}

function ScreenBack(): React.JSX.Element {
  const navigate = useScreenNavigate();
  return <FocusButton id="screen-back" onSelect={() => navigate.pop()}>Back</FocusButton>;
}

// A suspended screen registers its controls later than its focus scope.
function ScreenReady({ entry, children }: { entry: ViewEntry; children: ReactNode }): React.JSX.Element {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const current = document.activeElement;
      if (current instanceof HTMLElement && current.closest('[data-focus-scope]')?.getAttribute('data-focus-scope') === entry.key && current.dataset.focusId !== 'screen-back') return;
      requestFocus(entry.focusKey !== null && focusExists(entry.focusKey) ? entry.focusKey : entry.key);
    });
    return () => cancelAnimationFrame(frame);
  }, [entry.key, entry.focusKey]);
  return <div className="screen-content">{children}</div>;
}

class ScreenGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="empty-state" role="alert">
        <h2 className="empty-state__title">This screen could not open</h2>
        <p className="page__lede">Go back, or reload TVM to try again.</p>
        <div className="hero__actions">
          <ScreenBack />
          <FocusButton id="screen-reload" onSelect={() => window.location.reload()}>Reload TVM</FocusButton>
        </div>
      </section>
    );
  }
}
