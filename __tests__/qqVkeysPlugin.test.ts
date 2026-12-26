import {
  isVkeysPreviewOnly,
  parseSizeMb,
  parseVkeysIntervalMs,
  qqVkeysPlugin,
} from '../src/plugins/builtin/qqVkeysPlugin';

describe('qqVkeysPlugin (QQ Music HQ/FLAC source)', () => {
  it('parses Chinese and colon duration strings accurately', () => {
    expect(parseVkeysIntervalMs('5分2秒')).toBe(302_000);
    expect(parseVkeysIntervalMs('3分24秒')).toBe(204_000);
    expect(parseVkeysIntervalMs('04:06')).toBe(246_000);
    expect(parseVkeysIntervalMs('')).toBeUndefined();
  });

  it('parses file sizes and filters out 30s VIP preview snippets', () => {
    expect(parseSizeMb('11.56MB')).toBeCloseTo(11.56, 2);
    expect(parseSizeMb('32.39MB')).toBeCloseTo(32.39, 2);
    expect(parseSizeMb('512KB')).toBeCloseTo(0.5, 2);

    // 30s preview explicitly labeled or < 1.15MB for a >90s song
    expect(isVkeysPreviewOnly('音乐试听', '0.92MB', 269_000)).toBe(true);
    expect(isVkeysPreviewOnly('标准音质', '0.88MB', 240_000)).toBe(true);

    // Full HQ / FLAC tracks pass cleanly
    expect(isVkeysPreviewOnly('HQ高音质', '11.56MB', 302_000)).toBe(false);
    expect(isVkeysPreviewOnly('SQ无损音质', '32.39MB', 302_000)).toBe(false);
  });

  it('resolves full original Michita Cry For Me track and rejects preview-only tracks', async () => {
    const prevFetch = global.fetch;
    const mockFetch = jest.fn(async (url: string) => {
      if (url.includes('choose=')) {
        if (url.includes('Michita')) {
          return {
            ok: true,
            json: async () => ({
              code: 200,
              data: {
                mid: '004Drt082CV5gf',
                song: 'Cry For Me (feat. Ami)',
                singer: 'Michita',
                quality: 'HQ高音质',
                size: '11.56MB',
                interval: '5分2秒',
                url: 'http://ws.stream.qqmusic.qq.com/M80000145zmG37Aqx4.mp3?vkey=test',
              },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            code: 200,
            data: {
              mid: '0039MnYb0qxYhV',
              song: '晴天',
              singer: '周杰伦',
              quality: '音乐试听',
              size: '0.92MB',
              interval: '4分29秒',
              url: 'http://ws.stream.qqmusic.qq.com/RS020039MnYb0qxYhV.mp3?vkey=preview',
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          code: 200,
          data: [
            {
              id: 201288138,
              mid: '004Drt082CV5gf',
              song: 'Cry For Me (feat. Ami)',
              singer: 'Michita',
              album: 'Pureness',
              interval: '5分2秒',
              cover: 'http://y.gtimg.cn/music/photo_new/T002R300x300M000002z2.jpg',
            },
          ],
        }),
      };
    });
    (global as unknown as { fetch: unknown }).fetch = mockFetch;

    try {
      const searchRes = await qqVkeysPlugin.searchTracks('Cry For Me', 1, 5);
      expect(searchRes.items).toHaveLength(1);
      expect(searchRes.items[0].title).toBe('Cry For Me (feat. Ami)');
      expect(searchRes.items[0].artist).toBe('Michita');
      expect(searchRes.items[0].durationMs).toBe(302_000);

      const media = await qqVkeysPlugin.getMediaSource(searchRes.items[0]);
      expect(media?.url).toContain('M80000145zmG37Aqx4.mp3');
      expect(media?.quality).toBe('high');

      // Preview-only song must return null so LX/MSCD fallback handles it
      const previewMedia = await qqVkeysPlugin.getMediaSource({
        id: '0039MnYb0qxYhV',
        pluginId: 'builtin_qq_vkeys',
        title: '晴天',
        artist: '周杰伦',
        durationMs: 269_000,
      });
      expect(previewMedia).toBeNull();
    } finally {
      (global as unknown as { fetch: unknown }).fetch = prevFetch;
    }
  });
});
