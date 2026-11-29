import { useCallback, useEffect, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { TopBar } from '../components/TopBar';
import { fetchPremiumStatus, premiumErrorMessage, type PremiumStatus } from '../data/media';
import { useNavigate } from '../nav/ViewStackContext';
import type { ScreenProps } from '../nav/registry';

const EMPTY: PremiumStatus = { configured: false, username: null, premium: false, expiresAt: null, plan: null, error: null };

export function premiumStatusLine(status: PremiumStatus): string {
  if (!status.configured) return 'TVM Premium is off for this account.';
  if (status.error !== null) return premiumErrorMessage(status.error);
  if (!status.premium) return 'TVM Premium has run out.';
  return 'TVM Premium is on';
}

export function Premium(_props: ScreenProps): React.JSX.Element {
  const navigate = useNavigate();
  const [status, setStatus] = useState<PremiumStatus>(EMPTY);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    const next = await fetchPremiumStatus();
    if (next !== null) setStatus(next);
  }, []);

  useEffect(() => {
    void refresh().catch(() => setMessage('Core did not answer.'));
  }, [refresh]);

  return (
    <main className="page page--settings">
      <TopBar title="TVM Premium" />
      <p className="stage__kicker">Account and cloud</p>
      <h1 className="page__heading">TVM Premium</h1>
      <p className="page__lede">
        TVM Premium is managed automatically for your account.
      </p>
      <dl className="panel__rows settings-summary">
        <div className="panel__row">
          <dt>Status</dt>
          <dd>{premiumStatusLine(status)}</dd>
        </div>
      </dl>
      {message !== null && <p className="page__message">{message}</p>}
      <div className="hero__actions">
        <FocusButton id="premium-terms" onSelect={() => navigate.push('legal')}>Privacy & terms</FocusButton>
        <FocusButton id="back" variant="primary" onSelect={() => navigate.pop()}>
          Back
        </FocusButton>
      </div>
    </main>
  );
}
