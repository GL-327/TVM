/**
 * Inside the Mac app (apps/mac), whose shell sets this flag before the page
 * runs. It is a computer, not a phone: it shows the desktop screens, with VLC
 * drawing the film under the page.
 */
export function inMacApp(): boolean {
  return typeof window !== 'undefined' && (window as Window & { tvmMacApp?: boolean }).tvmMacApp === true;
}
