import { findActiveLyricIndex, parseLrc } from '@/services/player/lrcParser';

describe('lrcParser', () => {
  it('parses standard LRC lines with centiseconds and milliseconds', () => {
    const raw = `
[ti:Test Song]
[00:05.50]First line
[00:12.125]Second line
[01:02.00]Third line
    `;
    const lines = parseLrc(raw);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toEqual({ timeMs: 5500, text: 'First line' });
    expect(lines[1]).toEqual({ timeMs: 12125, text: 'Second line' });
    expect(lines[2]).toEqual({ timeMs: 62000, text: 'Third line' });
  });

  it('expands multi-timestamp chorus lines and sorts chronologically', () => {
    const raw = `
[00:10.00][01:00.00]Chorus line
[00:30.00]Verse line
    `;
    const lines = parseLrc(raw);
    expect(lines.map((l) => l.timeMs)).toEqual([10000, 30000, 60000]);
    expect(lines[0].text).toBe('Chorus line');
    expect(lines[2].text).toBe('Chorus line');
  });

  it('applies [offset:] tag cleanly', () => {
    const raw = `[offset:500]\n[00:10.00]Shifted`;
    const lines = parseLrc(raw);
    expect(lines[0].timeMs).toBe(10500);
  });

  it('finds active lyric index via binary search', () => {
    const lines = parseLrc(`[00:05.00]A\n[00:15.00]B\n[00:25.00]C`);
    expect(findActiveLyricIndex(lines, 1000)).toBe(-1);
    expect(findActiveLyricIndex(lines, 5000)).toBe(0);
    expect(findActiveLyricIndex(lines, 14999)).toBe(0);
    expect(findActiveLyricIndex(lines, 15000)).toBe(1);
    expect(findActiveLyricIndex(lines, 99999)).toBe(2);
  });
});
