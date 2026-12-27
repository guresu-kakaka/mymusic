import {
  artistsCompatible,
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

  it('rejects cover singers when matching original artist', () => {
    expect(artistsCompatible('RyaVocal', '周杰伦')).toBe(false);
    expect(artistsCompatible('周杰伦', '周杰伦')).toBe(true);
    expect(artistsCompatible('周杰伦 / 费玉清', '周杰伦')).toBe(true);
  });
});
