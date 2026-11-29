import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { premiumStatusLine } from './Premium';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(here, file), 'utf8');

describe('Premium status-only screen', () => {
  it('shows "TVM Premium is on" when a key came back, with no date, plan, or expiry', () => {
    const line = premiumStatusLine({
      configured: true,
      username: 'owner@example.com',
      premium: true,
      expiresAt: '2027-01-12T00:00:00.000Z',
      plan: 2,
      source: 'shared',
      error: null,
    });
    expect(line).toBe('TVM Premium is on');
    expect(line).not.toMatch(/2027|Jan|active until|Pro|Essential|Standard|owner/i);
  });

  it('shows "TVM Premium is off for this account." when the service returned null', () => {
    expect(
      premiumStatusLine({
        configured: false,
        username: null,
        premium: false,
        expiresAt: null,
        plan: null,
        source: null,
        error: null,
      }),
    ).toBe('TVM Premium is off for this account.');
  });

  it('maps error states to plain copy', () => {
    expect(
      premiumStatusLine({ configured: true, username: null, premium: false, source: 'shared', error: 'needs-auth' }),
    ).toBe("Your TVM Premium key isn't working.");
    expect(
      premiumStatusLine({ configured: true, username: null, premium: false, source: 'shared', error: 'expired' }),
    ).toBe('TVM Premium has run out.');
    expect(
      premiumStatusLine({ configured: true, username: null, premium: false, source: 'shared', error: 'rate-limited' }),
    ).toBe('TVM Premium is busy. Try again in a minute.');
    expect(
      premiumStatusLine({ configured: true, username: null, premium: false, source: 'shared', error: 'no-config' }),
    ).toBe("Can't reach TVM to set up TVM Premium.");
  });

  it('has no key input, save button, or disconnect button on Premium, Setup, Library, or Onboarding', () => {
    for (const file of ['Premium.tsx', 'PremiumOnboardingModal.tsx', 'Setup.tsx', 'Library.tsx', 'Accounts.tsx']) {
      const src = read(file);
      expect(src).not.toContain('savePremiumKey');
      expect(src).not.toContain('clearPremiumKey');
      expect(src).not.toContain('saveRdToken');
      expect(src).not.toContain('clearRdToken');
      expect(src).not.toContain('setAccountRdKey');
      expect(src).not.toContain('active until');
    }
    expect(read('Premium.tsx')).not.toContain('Disconnect');
    expect(read('Premium.tsx')).not.toContain('FocusField');
  });
});
