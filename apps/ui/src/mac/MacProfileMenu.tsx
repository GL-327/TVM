import { useEffect, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { ProfileOrb } from '../components/ProfileOrb';
import { fetchProfiles, isKidsProfile, peekActiveProfile, switchProfile, type ProfileRegistry } from '../data/profiles';
import { useNavigate } from '../nav/ViewStackContext';

/** The Windows app's menu under the round picture: the profiles, Manage profiles, Settings. */
export function MacProfileMenu({ onClose }: { onClose: () => void }): React.JSX.Element {
  const navigate = useNavigate();
  const [registry, setRegistry] = useState<ProfileRegistry>({ activeId: '', profiles: [] });
  useEffect(() => {
    let gone = false;
    void fetchProfiles().then((next) => { if (!gone) setRegistry(next); });
    return () => { gone = true; };
  }, []);
  const choose = (id: string): void => {
    onClose();
    if (id === registry.activeId) return;
    // One with a PIN is asked for it where "Who's watching?" asks.
    void switchProfile(id).then(() => navigate.home()).catch(() => navigate.push('profiles'));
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
    {!isKidsProfile(peekActiveProfile()) && <FocusButton id="menu-settings" tabIndex={0} className="polish-nav__menu-item"
      onSelect={() => { onClose(); navigate.push('settings'); }}>Settings</FocusButton>}
  </>;
}
