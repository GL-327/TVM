import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { AccountState } from '../data/account';
import { shouldShowPremiumOnboarding } from './PremiumOnboardingModal';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(here, file), 'utf8');

function activeAccount(rdKey = false): AccountState {
  return {
    signedIn: true,
    account: {
      id: 'acc_1',
      email: 'alex@example.com',
      displayName: 'Alex',
      role: 'member',
      activated: true,
      suspended: false,
      tier: 'stream',
      createdAt: '2026-11-01T00:00:00Z',
      termsVersion: '2026-11-01',
      termsAcceptedAt: '2026-11-01T00:00:00Z',
      emailVerified: true,
      emailCodeSent: false,
      rdKey,
    },
    usable: { ok: true, reason: null },
    termsVersion: '2026-11-01',
  };
}

describe('PremiumOnboardingModal', () => {
  it('shows when signed in with an active account that has no TVM Premium key', () => {
    expect(
      shouldShowPremiumOnboarding({
        account: activeAccount(false),
        premiumStatus: { configured: false, username: null, premium: false, error: null },
        skipped: false,
      }),
    ).toBe(true);
  });

  it('stays hidden when TVM Premium is already configured locally', () => {
    expect(
      shouldShowPremiumOnboarding({
        account: activeAccount(false),
        premiumStatus: { configured: true, username: 'alex@example.com', premium: true, error: null },
        skipped: false,
      }),
    ).toBe(false);
  });

  it('stays hidden when the account already carries a key, was skipped, or is not usable', () => {
    expect(
      shouldShowPremiumOnboarding({
        account: activeAccount(true),
        premiumStatus: { configured: false, username: null, premium: false, error: null },
        skipped: false,
      }),
    ).toBe(false);
    expect(
      shouldShowPremiumOnboarding({
        account: activeAccount(false),
        premiumStatus: { configured: false, username: null, premium: false, error: null },
        skipped: true,
      }),
    ).toBe(false);
    expect(
      shouldShowPremiumOnboarding({
        account: { ...activeAccount(false), usable: { ok: false, reason: 'awaiting_activation' } },
        premiumStatus: { configured: false, username: null, premium: false, error: null },
        skipped: false,
      }),
    ).toBe(false);
  });

  it('stays hidden until status has loaded', () => {
    expect(
      shouldShowPremiumOnboarding({
        account: activeAccount(false),
        premiumStatus: null,
        skipped: false,
      }),
    ).toBe(false);
  });

  it('is mounted inside App right after the main view stack', () => {
    const app = read('../App.tsx');
    expect(app).toContain('PremiumOnboardingModal');
    expect(app).toContain('<PremiumOnboardingModal account={account} />');
    expect(app.indexOf('<ViewStackProvider />')).toBeLessThan(app.indexOf('<PremiumOnboardingModal account={account} />'));
  });
});
