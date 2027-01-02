import {
  artistsCompatible,
  computeMinFullAudioBytes,
  isNonOriginalVocalVariant,
} from '@/plugins/builtin/kuwoStudioPlugin';

describe('kuwoStudioPlugin original vocal & artist guards', () => {
  it('rejects karaoke, instrumental, cover, and unrequested live variants', () => {
    expect(isNonOriginalVocalVariant('晴天 (KTV版伴奏)', '周杰伦', '', '晴天')).toBe(true);
    expect(isNonOriginalVocalVariant('晴天 (原唱 周杰伦)', 'RyaVocal', '', '晴天')).toBe(true);
    expect(isNonOriginalVocalVariant('晴天 (抒情钢琴版)', '周杰伦', '', '晴天')).toBe(true);
    expect(isNonOriginalVocalVariant('晴天 (Live)', '周杰伦', '', '晴天')).toBe(true);
    expect(isNonOriginalVocalVariant('晴天 (DJ版)', '周杰伦', '', '晴天')).toBe(true);
  });

  it('accepts studio original vocal tracks and allows live when explicitly requested', () => {
    expect(isNonOriginalVocalVariant('晴天', '周杰伦', '叶惠美', '晴天 周杰伦')).toBe(false);
    expect(isNonOriginalVocalVariant('七里香', '周杰伦', '七里香', '七里香')).toBe(false);
    expect(isNonOriginalVocalVariant('晴天 (Live)', '周杰伦', '', '晴天 Live')).toBe(false);
  });

  it('rejects cover singers while matching cross-script and bilingual original artist aliases', () => {
    expect(artistsCompatible('RyaVocal', '周杰伦')).toBe(false);
    expect(artistsCompatible('周杰伦', '周杰伦')).toBe(true);
    expect(artistsCompatible('周杰倫', '周杰伦')).toBe(true);
    expect(artistsCompatible('周杰伦 / 费玉清', '周杰伦')).toBe(true);
    expect(artistsCompatible('TK from 凛として時雨', 'TK from 凛冽时雨')).toBe(true);
    expect(artistsCompatible('米津玄師', '米津玄师')).toBe(true);
    expect(artistsCompatible('The Chainsmokers&Coldplay', 'The Chainsmokers / Coldplay')).toBe(true);
    // Stop words like "from" alone must not cause false matches between unrelated artists
    expect(artistsCompatible('Aimer from Japan', 'TK from 凛冽时雨')).toBe(false);
  });

  it('rejects 25s-30s VIP preview byte sizes while accepting real full-length AAC/MP3/FLAC tracks', () => {
    // Something Just Like This (247s): 481KB NetEase 25s trial & 1.2MB 30s 320k trial must be rejected
    const sjltMin = computeMinFullAudioBytes(247_000, 'audio/mpeg', 'https://m702.music.126.net/a.mp3');
    expect(481_115).toBeLessThan(sjltMin);
    expect(1_200_000).toBeLessThan(sjltMin);
    // Real full AAC (3.02MB) and 320k MP3 (9.90MB) must pass cleanly
    expect(3_024_247).toBeGreaterThanOrEqual(sjltMin);
    expect(9_908_044).toBeGreaterThanOrEqual(sjltMin);

    // Unknown duration (0ms) still rejects 481KB 25s trial and 1.2MB 30s preview!
    const unknownMin = computeMinFullAudioBytes(0, 'audio/mpeg', 'https://example.com/a.mp3');
    expect(481_115).toBeLessThan(unknownMin);
    expect(1_200_000).toBeLessThan(unknownMin);
    expect(2_885_558).toBeGreaterThanOrEqual(unknownMin);

    // FLAC 30s preview (~3MB) must be rejected while full FLAC (~22MB) passes
    const flacMin = computeMinFullAudioBytes(240_000, 'audio/flac', 'https://example.com/a.flac');
    expect(3_000_000).toBeLessThan(flacMin);
    expect(22_000_000).toBeGreaterThanOrEqual(flacMin);
  });
});
