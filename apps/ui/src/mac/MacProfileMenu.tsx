import { useEffect, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { ProfileOrb } from '../components/ProfileOrb';
import { fetchProfiles, isKidsProfile, peekActiveProfile, switchProfile, type ProfileRegistry } from '../data/profiles';
import { requestFocus } from '../nav/focusEngine';
import { useFocusScope, useNavigate } from '../nav/ViewStackContext';

/** The Windows app's menu under the round picture: the profiles, Manage profiles, Settings. */
export function MacProfileMenu({ onClose }: { onClose: () => void }): React.JSX.Element {
  const navigate = useNavigate();
  const scope = useFocusScope();
  const [registry, setRegistry] = useState<ProfileRegistry>({ activeId: '', profiles: [] });
  const kids = isKidsProfile(peekActiveProfile());
  const ids = [...registry.profiles.map((profile) => `menu-profile-${profile.id}`), 'menu-manage', ...(kids ? [] : ['menu-settings'])];
  const order = ids.join(' ');

  useEffect(() => {
    let gone = false;
    void fetchProfiles().then((next) => { if (!gone) setRegistry(next); });
    return () => { gone = true; };
  }, []);

  // Opens on the profile in use; arrows stay inside, and Esc gives the focus back to the picture.
  useEffect(() => {
    const first = registry.activeId === '' ? 'menu-manage' : `menu-profile-${registry.activeId}`;
    const timer = window.setTimeout(() => requestFocus(`${scope}/${first}`), 30);
    return () => window.clearTimeout(timer);
  }, [registry.activeId, scope]);
  useEffect(() => {
    const all = order.split(' ');
    const onKey = (event: KeyboardEvent): void => {
      const close = event.key === 'Escape' || event.key === 'Backspace';
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (!close && step === 0 && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (close) { onClose(); requestFocus(`${scope}/more`); return; }
      if (step === 0) return;
      const at = all.indexOf(document.querySelector<HTMLElement>('.polish-nav__menu [data-focused="true"]')?.dataset.focusId ?? '');
      requestFocus(`${scope}/${all[Math.max(0, Math.min(all.length - 1, at + step))]}`);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, order, scope]);

  const choose = (id: string): void => {
    onClose();
    if (id === registry.activeId) return;
    // One with a PIN is asked for it at once, where "Who's watching?" asks.
    void switchProfile(id).then(() => navigate.home()).catch(() => navigate.push('profiles', { params: { pick: id } }));
  };
  return <>
    {registry.profiles.map((profile) => (
      <FocusButton key={profile.id} id={`menu-profile-${profile.id}`} tabIndex={0} className="polish-nav__menu-item mac-menu__profile"
        ariaPressed={profile.id === registry.activeId} onSelect={() => choose(profile.id)}>
        <ProfileOrb name={profile.name} hue={profile.hue} avatar={profile.avatar} /><span>{profile.name}</span>
        {profile.id === registry.activeId && <span className="mac-menu__tick" aria-hidden="true">✓</span>}
      </FocusButton>
    ))}
    <FocusButton id="menu-manage" tabIndex={0} className="polish-nav__menu-item mac-menu__first" onSelect={() => { onClose(); navigate.push('profiles', { params: { manage: true } }); }}>
      Manage profiles
    </FocusButton>
    {!kids && <FocusButton id="menu-settings" tabIndex={0} className="polish-nav__menu-item"
      onSelect={() => { onClose(); navigate.push('settings'); }}>Settings</FocusButton>}
  </>;
}
