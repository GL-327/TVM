import type { Title } from './catalog';
import type { Navigate } from '../nav/ViewStackContext';
import { currentProfileId, fetchRdStatus, peekHome, type RdStatus } from './media';
import { detailsParams } from './openDetails';
import { applyPlanClass, fetchPlan, type PlanStatus } from './plan';
import { fetchProfiles, type ProfileRegistry } from './profiles';

export interface LaunchChecks {
  /** Someone is signed in, so the "Who's watching?" gate can be skipped. */
  profileActive: boolean;
  plan: PlanStatus | null;
  rd: RdStatus | null;
}

const EMPTY_CHECKS: LaunchChecks = { profileActive: true, plan: null, rd: null };

/** Runs TVM Stream's front-door checks in parallel; none of them throws. */
export async function runLaunchChecks(): Promise<LaunchChecks> {
  const [registry, plan, rd] = await Promise.all([
    fetchProfiles().catch((): ProfileRegistry | null => null),
    fetchPlan().catch((): PlanStatus | null => null),
    fetchRdStatus().catch((): RdStatus | null => null),
  ]);
  if (plan !== null) applyPlanClass(plan);
  return { profileActive: registry !== null && registry.activeId !== '', plan, rd };
}

export const PREMIUM_NOTICE = {
  title: 'TVM Premium',
  body: 'TVM Premium is off for this account.',
  action: 'premium',
} as const;

export const RD_NOTICE = PREMIUM_NOTICE;

/**
 * Home → title. Instead of dropping the viewer at TVM Stream's front door,
 * run its checks (profile, plan, TVM Premium) and land on the title itself.
 * With keepScreen, Back returns to the catalogue that opened Details.
 *
 * Movies and series both open details — never the player. Playback needs a
 * resolved stream; a series still needs a season pick first.
 */
export async function launchTitle(navigate: Navigate, title: Title, keepScreen = false): Promise<void> {
  const params = detailsParams(title);
  // Home already checked this viewer. In particular, don't wait for another
  // TVM Premium status call before opening a title that is already on screen.
  if (currentProfileId() !== '' && peekHome()?.rd.configured === true) {
    if (!keepScreen) navigate.home();
    navigate.push('details', { params });
    return;
  }
  let checks: LaunchChecks;
  try {
    checks = await runLaunchChecks();
  } catch {
    checks = EMPTY_CHECKS;
  }
  if (!keepScreen) navigate.home();
  if (!checks.profileActive) {
    navigate.push('profiles', { params: { next: 'details', nextParams: params } });
    return;
  }
  navigate.push('details', { params });
  if (checks.rd !== null && !checks.rd.configured) {
    navigate.pushModal('notice', { params: { ...RD_NOTICE } });
  }
}
