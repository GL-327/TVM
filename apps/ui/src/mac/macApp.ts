/**
 * Inside the Mac app (apps/mac), whose shell sets this flag before the page
 * runs. It is a computer, not a phone: it shows the desktop screens, with VLC
 * drawing the film under the page.
 */
export function inMacApp(): boolean {
  return typeof window !== 'undefined' && (window as Window & { tvmMacApp?: boolean }).tvmMacApp === true;
}

/** "155 min" the way the Windows title page writes it: 2h 35m. */
export function hoursAndMinutes(runtime: string): string {
  const minutes = /^(\d+)\s*min/.exec(runtime.trim());
  if (minutes === null) return runtime;
  const total = Number(minutes[1]);
  return total < 60 ? `${total}m` : `${Math.floor(total / 60)}h ${total % 60}m`;
}
