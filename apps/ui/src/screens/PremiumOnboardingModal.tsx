import { useCallback, useEffect, useState } from 'react';
import type { AccountState } from '../data/account';
import { fetchPremiumStatus, type PremiumStatus } from '../data/media';
import { premiumStatusLine } from './Premium';

export const PREMIUM_PROMPT_SKIPPED_KEY = 'tvm.premium.prompt.skipped';

export function shouldShowPremiumOnboarding(input: {
  account: AccountState | undefined;
  premiumStatus: PremiumStatus | null;
  skipped: boolean;
}): boolean {
  const { account, premiumStatus, skipped } = input;
  if (account === undefined || !account.usable.ok) return false;
  if (account.account?.rdKey === true) return false;
  if (skipped) return false;
  if (premiumStatus === null || premiumStatus.configured === true) return false;
  return true;
}

function readSkipped(): boolean {
  try {
    return sessionStorage.getItem(PREMIUM_PROMPT_SKIPPED_KEY) === '1';
  } catch {
    return false;
  }
}

function markSkipped(): void {
  try {
    sessionStorage.setItem(PREMIUM_PROMPT_SKIPPED_KEY, '1');
  } catch {
    // Private browsing or blocked storage: close for this mount anyway.
  }
}

export function PremiumOnboardingModal({ account }: { account: AccountState }): React.JSX.Element | null {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PremiumStatus | null>(null);

  useEffect(() => {
    if (!account.usable.ok || account.account?.rdKey === true || readSkipped()) {
      setOpen(false);
      return undefined;
    }
    let cancelled = false;
    void fetchPremiumStatus().then((next) => {
      if (cancelled) return;
      setStatus(next);
      if (shouldShowPremiumOnboarding({ account, premiumStatus: next, skipped: readSkipped() })) {
        setOpen(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [account]);

  const close = useCallback((): void => {
    markSkipped();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, close]);

  if (!open) return null;

  const statusText = status !== null ? premiumStatusLine(status) : 'TVM Premium is off for this account.';

  return (
    <div
      className="panel-scrim rd-onboarding"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-onboarding-title"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <section className="panel rd-onboarding__panel">
        <p className="stage__kicker rd-onboarding__kicker">Account status</p>
        <h2 id="premium-onboarding-title" className="panel__title rd-onboarding__title">
          TVM Premium
        </h2>
        <p className="rd-onboarding__lede">{statusText}</p>
        <div className="rd-onboarding__actions">
          <button type="button" className="tvm-button tvm-button--primary" onClick={close}>
            Continue
          </button>
        </div>
      </section>
    </div>
  );
}
