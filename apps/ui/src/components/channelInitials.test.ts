import { describe, expect, it } from 'vitest';
import { channelInitials } from './ChannelCard';

describe('channelInitials', () => {
  it('takes one letter from the start of each word, up to three', () => {
    expect(channelInitials('World Report')).toBe('WR');
    expect(channelInitials('BBC One HD Extra')).toBe('BOH');
    expect(channelInitials('Al-Jazeera')).toBe('AJ');
    expect(channelInitials('Replay')).toBe('R');
  });

  it('falls back to # when the name has no letters', () => {
    expect(channelInitials('  ')).toBe('#');
  });
});
