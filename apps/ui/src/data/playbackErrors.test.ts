import { describe, expect, it } from 'vitest';
import { playbackErrorMessage } from './playbackErrors';

describe('playback errors', () => {
  it('maps every unavailable reason to a real sentence', () => {
    expect(playbackErrorMessage('not-in-library')).toMatch(/TVM Premium/);
    expect(playbackErrorMessage('empty')).toMatch(/no streams/i);
    expect(playbackErrorMessage('needs-auth')).toBe("Your TVM Premium key isn't working.");
    expect(playbackErrorMessage('expired')).toBe('TVM Premium has run out.');
    expect(playbackErrorMessage('rate-limited')).toBe('TVM Premium is busy. Try again in a minute.');
    expect(playbackErrorMessage('no-config')).toBe("Can't reach TVM to set up TVM Premium.");
    expect(playbackErrorMessage('network')).toMatch(/core/);
    expect(playbackErrorMessage('unsupported')).toMatch(/TVM Premium/);
    expect(playbackErrorMessage('hours-cap')).toMatch(/weekly watch limit/);
    expect(playbackErrorMessage('hours-cap')).toMatch(/app owner/);
    expect(playbackErrorMessage('needs-converter')).toMatch(/MP4/);
    expect(playbackErrorMessage('needs-converter')).not.toMatch(/Install ffmpeg/);
  });

  it('tells the viewer when TVM Premium is off instead of showing empty streams', () => {
    expect(playbackErrorMessage('not-configured')).toBe('TVM Premium is off for this account.');
    expect(playbackErrorMessage('not-configured')).not.toMatch(/no streams/i);
    expect(playbackErrorMessage('empty')).toMatch(/no streams/i);
    expect(playbackErrorMessage('empty')).not.toMatch(/is off/i);
  });

  it('shows core error text instead of a generic unavailable line', () => {
    expect(playbackErrorMessage('Torrentio timed out')).toBe('Torrentio timed out');
    expect(playbackErrorMessage('')).not.toMatch(/unavailable/i);
  });
});
