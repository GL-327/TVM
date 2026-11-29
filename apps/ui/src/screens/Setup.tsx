import { useEffect, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { fetchPremiumStatus, type PremiumStatus } from '../data/media';
import { useNavigate } from '../nav/ViewStackContext';
import type { ScreenProps } from '../nav/registry';
import { premiumStatusLine } from './Premium';

const EMPTY: PremiumStatus = { configured: false, username: null, premium: false, expiresAt: null, plan: null, error: null };

export function Setup(_props: ScreenProps): React.JSX.Element {
  const navigate = useNavigate();
  const [status, setStatus] = useState<PremiumStatus>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    void fetchPremiumStatus().then((next) => {
      if (!cancelled && next !== null) setStatus(next);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="page page--setup">
      <div className="setup-scrim" aria-hidden="true" />
      <section className="setup-card" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        <p className="stage__kicker">TVM</p>
        <h1 id="setup-title" className="page__heading">
          TVM Premium
        </h1>
        <p className="page__lede">
          {premiumStatusLine(status)}
        </p>
        <div className="hero__actions">
          <FocusButton id="setup-terms" onSelect={() => navigate.push('legal')}>Privacy & terms</FocusButton>
          <FocusButton id="setup-later" variant="primary" onSelect={() => navigate.home()}>Back to Home</FocusButton>
        </div>
      </section>
    </main>
  );
}
