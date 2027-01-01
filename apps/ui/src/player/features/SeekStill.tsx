import { useEffect, useState } from 'react';
import { inMacApp } from '../../mac/macApp';
import { uiExtraEnabled, useExtraPrefs } from '../../data/uiExtras';
import { usePlayerSession } from '../PlayerRoot';

type MacShell = { still?: (seconds: number) => Promise<string | null> };

const STEP_SECONDS = 10;
const stills = new Map<string, string>();

/**
 * The picture at a point on the timeline. Only the Mac app can take one (the
 * Windows app does the same with a second mpv), so elsewhere this is nothing.
 */
export function SeekStill({ time }: { time: number }): React.JSX.Element | null {
  const prefs = useExtraPrefs();
  const wanted = inMacApp() && uiExtraEnabled('seekPreviews', prefs);
  const at = Math.floor(time / STEP_SECONDS) * STEP_SECONDS;
  const key = `${usePlayerSession()?.mediaId ?? ''}|${at}`;
  const [still, setStill] = useState<string | null>(null);

  useEffect(() => {
    if (!wanted) return undefined;
    const held = stills.get(key);
    if (held !== undefined) { setStill(held); return undefined; }
    // Never the last place's picture under this place's time.
    setStill(null);
    let gone = false;
    // A moment's rest first, so a sweep along the bar asks for one picture and not fifty.
    const timer = window.setTimeout(() => {
      const shell = (window as Window & { __tvmMac?: MacShell }).__tvmMac;
      void shell?.still?.(at).then((picture) => {
        if (picture === null) return;
        if (stills.size > 200) stills.clear();
        stills.set(key, picture);
        if (!gone) setStill(picture);
      }).catch(() => undefined);
    }, 120);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [at, key, wanted]);

  if (!wanted || still === null) return null;
  return <img className="tvm-progress__still" src={still} alt="" />;
}
