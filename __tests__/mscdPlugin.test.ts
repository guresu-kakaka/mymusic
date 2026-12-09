import {
  mscdPlugin,
  parseMscdConfigJs,
  upgradeToHttps,
} from '@/plugins/builtin/mscdPlugin';

describe('MSCD builtin plugin', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('parses meting and netease backends from MSCD config.js', () => {
    const sample = `
      export const config = {
        backend: 'https://api.qijieya.cn/meting/',
        backends: {
          meting: { base: 'https://api.qijieya.cn/meting/' },
          netease: { base: 'https://zm.wwoyun.cn/' },
        },
      };
    `;
    expect(parseMscdConfigJs(sample)).toEqual({
      metingBase: 'https://api.qijieya.cn/meting/',
      neteaseBase: 'https://zm.wwoyun.cn/',
    });
  });

  it('upgrades http URLs to https for Android cleartext safety', () => {
    expect(upgradeToHttps('http://p4.music.126.net/a.jpg')).toBe(
      'https://p4.music.126.net/a.jpg'
    );
    expect(upgradeToHttps('https://example.com/b.mp3')).toBe(
      'https://example.com/b.mp3'
    );
  });

  it('searches tracks via Netease cloudsearch and normalizes fields', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        result: {
          songCount: 1,
          songs: [
            {
              id: 2668397359,
              name: '晴天',
              ar: [{ name: '周杰伦' }],
              al: { name: '叶惠美', picUrl: 'http://p4.music.126.net/cover.jpg' },
              dt: 269000,
            },
          ],
        },
      }),
    } as unknown as Response);

    const res = await mscdPlugin.searchTracks('晴天', 1, 10);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      id: '2668397359',
      pluginId: 'builtin_mscd',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
      durationMs: 269000,
      coverUrl: 'https://p4.music.126.net/cover.jpg',
    });
  });

  it('resolves redirected audio URL via HEAD without downloading body', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: 'http://m701.music.126.net/stream.mp3',
      headers: new Map([['content-type', 'audio/mpeg']]),
    } as unknown as Response);

    const src = await mscdPlugin.getMediaSource({
      id: '2668397359',
      pluginId: 'builtin_mscd',
      title: '晴天',
      artist: '周杰伦',
    });
    expect(src?.url).toBe('https://m701.music.126.net/stream.mp3');
    expect(src?.quality).toBe('high');
  });

  it('loads LRC lyrics from Meting endpoint', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '[00:00.00]晴天 - 周杰伦',
    } as unknown as Response);

    const lrc = await mscdPlugin.getLyric!({
      id: '2668397359',
      pluginId: 'builtin_mscd',
      title: '晴天',
      artist: '周杰伦',
    });
    expect(lrc).toContain('[00:00.00]晴天');
  });
});
