const MESSAGES: Readonly<Record<string, string>> = {
  'mobile-plan-required': 'Watching on a phone or tablet needs Premium, Ultra or MAX. Open Settings → Plans to upgrade.',
  'live-hls-required': 'This channel supplies raw MPEG-TS. Use an HLS (.m3u8) playlist from your provider, or connect to a home Core with FFmpeg.',
  'not-in-library': 'No playable stream was found on TVM Premium yet.',
  empty: 'No streams were found for this title. Try another episode, or retry later.',
  unsupported: 'This file could not be opened. TVM Premium may have returned a broken link, or the format is not playable.',
  'needs-converter':
    'This file is not MP4, M4V, MOV or HLS, so this device cannot play it. Try another title, or watch on desktop where TVM can convert.',
  'needs-auth': "Your TVM Premium key isn't working.",
  expired: 'TVM Premium has run out.',
  'rate-limited': 'TVM Premium is busy. Try again in a minute.',
  'no-config': "Can't reach TVM to set up TVM Premium.",
  'not-configured': 'TVM Premium is off for this account.',
  'hours-cap': 'This account has reached its weekly watch limit. Contact the app owner.',
  'live-server-offline': 'Live TV on this device comes through the TVM the dev account runs, and nobody is signed in to it as dev right now. Try again once they are.',
  /*
   * Live TV upstream failures, named rather than collapsed. "Playback failed"
   * read identically whether the subscription was rejected, the channel path
   * was gone, or the provider was simply down — which made an IPTV problem
   * impossible to tell apart from a TVM one.
   */
  'upstream-401': 'Your IPTV provider rejected this subscription. Check the username, password or host in Live TV settings.',
  'upstream-403': 'Your IPTV provider refused this channel. The subscription may have expired, be in use on another device, or not include this channel.',
  'upstream-404': 'This channel is no longer on your provider. Refresh the playlist in Live TV settings.',
  'upstream-empty': 'Your IPTV provider accepted the connection but sent no video. Many subscriptions allow only one device at a time.',
  'upstream-timeout': 'Your IPTV provider did not respond in time. Check the connection and try again.',
  unreachable: 'TVM could not reach your IPTV provider. Check the host address and that this network is not blocking it.',
  network: 'TVM could not reach the local core. Check that the app is running, then retry.',
  timeout: 'Finding a playable stream took too long. Press Retry, or Back to choose another title.',
  internal: 'Playback failed inside TVM. Retry, or check that core is running.',
  internal_error: 'Playback failed inside TVM. Retry, or check that core is running.',
};

export function playbackErrorMessage(reason: string): string {
  const known = MESSAGES[reason];
  if (known !== undefined) return known;
  const trimmed = reason.trim();
  return trimmed === '' ? MESSAGES.internal ?? 'Playback failed inside TVM. Retry, or check that core is running.' : trimmed;
}
