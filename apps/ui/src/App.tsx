import { useCallback, useEffect, useState } from 'react';
import { SceneField } from './theme/SceneField';
import { ViewStackProvider } from './nav/ViewStackProvider';
import { AccountGate } from './screens/AccountGate';
import { PremiumOnboardingModal } from './screens/PremiumOnboardingModal';
import { FpsOverlay } from './components/FpsOverlay';
import { ACCOUNT_CHANGED, fetchAccount, isDevAccount, readToken, SIGNED_OUT, type AccountState } from './data/account';
import { applyPlanClass, fetchPlan } from './data/plan';
import { applyGithubUpdateOnLaunch } from './data/launchUpdate';
import { startContentBackgroundRefresh } from './data/content';

/**
 * The app, behind its door.
 *
 * The gate is not a screen in the view stack — it is rendered instead of the
 * stack, so there is no route, no back gesture and no deep link that reaches
 * the catalogue without a usable account. That matters more than it sounds:
 * TVM plays from sources the operator is responsible for, so "who is this" has
 * to be answered before anything else renders, not guarded screen by screen.
 *
 * The server enforces the same rule on every request; this is the part that
 * stops the interface flashing a library nobody is entitled to see.
 */
export function App(): React.JSX.Element {
  // `undefined` means "not asked yet", which is different from signed out and
  // must not paint the gate: on a returning device that would flash the sign-in
  // form for a frame before the account resolves.
  const [account, setAccount] = useState<AccountState | undefined>(undefined);

  const refresh = useCallback(async (): Promise<void> => {
    const next = readToken() === null ? SIGNED_OUT : await fetchAccount();
    setAccount(next);
    if (next.usable.ok) {
      // The server applies the account's tier to the plan engine when it
      // answers /api/account, so the styling can only be correct after it has.
      try {
        applyPlanClass(await fetchPlan(undefined, true));
      } catch {
        // Plan details can be briefly unavailable (offline, Core restarting): keep the current styling rather
        // than throwing an unhandled rejection; the next refresh applies it.
      }
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  // Signing out, or switching to the dev account, from inside the app.
  useEffect(() => {
    const changed = (): void => { void refresh(); };
    window.addEventListener(ACCOUNT_CHANGED, changed);
    return () => window.removeEventListener(ACCOUNT_CHANGED, changed);
  }, [refresh]);
  // Behind the door as well: a fresh install must still be able to pull a
  // new interface before anyone has signed in, which is how iOS auto-update
  // is tested. ViewStack used to start this, and that never mounts here.
  useEffect(() => {
    void applyGithubUpdateOnLaunch();
    startContentBackgroundRefresh();
  }, []);

  const onChanged = useCallback((next: AccountState): void => {
    setAccount(next);
    if (next.usable.ok) void fetchPlan(undefined, true).then(applyPlanClass).catch(() => undefined);
  }, []);

  if (account === undefined) return <div className="app-boot" aria-busy="true" />;

  if (!account.usable.ok) {
    return (
      <>
        <SceneField />
        <AccountGate state={account} onChanged={onChanged} />
      </>
    );
  }

  return (
    <>
      <SceneField />
      <ViewStackProvider />
      <PremiumOnboardingModal account={account} />
      {isDevAccount(account) && <FpsOverlay />}
    </>
  );
}
