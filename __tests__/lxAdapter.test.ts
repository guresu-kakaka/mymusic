import {
  isLxMusicScript,
  loadLxMusicPlugin,
  parseLxScriptMeta,
  pureMd5,
} from '@/plugins/lxAdapter';
import { loadPluginFromCode } from '@/plugins/runtime';
import { PRESET_LX_SOURCES } from '@/plugins/presets/lxPresets';

const SAMPLE_LX_SCRIPT = `
/**
 * @name Fish Demo Source
 * @version 1.9.0
 * @author Tester
 * @description Sample LX Music script
 */
const { EVENT_NAMES, on, send, request, utils } = globalThis.lx;
on(EVENT_NAMES.request, ({ source, action, info }) => {
  if (action !== 'musicUrl') return Promise.reject(new Error('unsupported'));
  const sig = utils.crypto.md5(info.musicInfo.songmid + ':' + info.type);
  return new Promise((resolve, reject) => {
    request('https://mock.lx.local/url?s=' + source + '&id=' + info.musicInfo.songmid + '&sig=' + sig, {
      method: 'GET',
    }, (err, resp, body) => {
      if (err) return reject(err);
      if (body && body.url) return resolve(body.url);
      reject(new Error('no url'));
    });
  });
});
send(EVENT_NAMES.inited, {
  status: true,
  sources: {
    tx: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] },
    wy: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] },
  },
});
`;

describe('LX Music protocol adapter', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('computes RFC 1321 MD5 correctly in pure JS', () => {
    expect(pureMd5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(pureMd5('hello')).toBe('5d41402abc4b2a76b9719d911017c592');
  });

  it('detects LX Music scripts and parses JSDoc metadata', () => {
    expect(isLxMusicScript(SAMPLE_LX_SCRIPT)).toBe(true);
    expect(
      isLxMusicScript('module.exports = { id: "a", searchTracks() {}, getMediaSource() {} };')
    ).toBe(false);

    const meta = parseLxScriptMeta(SAMPLE_LX_SCRIPT);
    expect(meta).toMatchObject({
      id: 'lx_fish_demo_source',
      name: 'Fish Demo Source',
      version: '1.9.0',
      author: 'Tester',
    });
  });

  it('loads LX script through loadPluginFromCode, bridges search, and resolves musicUrl', async () => {
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('c.y.qq.com/soso/fcgi-bin/client_search_cp')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              song: {
                list: [
                  {
                    mid: '0039MnYb0qxYhV',
                    id: 97773,
                    name: '晴天',
                    singer: [{ name: '周杰伦' }],
                    album: { name: '叶惠美', mid: '000MkMni19ClKG' },
                    interval: 269,
                    file: { media_mid: '003Qui1q2u1Zho' },
                  },
                ],
              },
            },
          }),
        });
      }
      if (url.includes('music.163.com/api/cloudsearch/pc')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ result: { songs: [] } }),
        });
      }
      if (url.includes('mock.lx.local/url')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Map([['content-type', 'application/json']]),
          text: async () =>
            JSON.stringify({
              url: 'http://isure6.stream.qqmusic.qq.com/C600003Qui1q2u1Zho.m4a',
            }),
        });
      }
      if (url.includes('c.y.qq.com/lyric')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ lyric: '[00:00.00]晴天 - 周杰伦' }),
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    }) as unknown as typeof fetch;

    const plugin = loadPluginFromCode(SAMPLE_LX_SCRIPT);
    expect(plugin.id).toBe('lx_fish_demo_source');
    expect(plugin.name).toBe('Fish Demo Source [LX]');

    const search = await plugin.searchTracks('周杰伦 晴天', 1, 10);
    expect(search.items).toHaveLength(1);
    expect(search.items[0]).toMatchObject({
      id: '0039MnYb0qxYhV',
      title: '晴天',
      artist: '周杰伦',
      album: '叶惠美',
    });

    const source = await plugin.getMediaSource(search.items[0]);
    expect(source).toMatchObject({
      url: 'http://isure6.stream.qqmusic.qq.com/C600003Qui1q2u1Zho.m4a',
      quality: 'high',
      mimeType: 'audio/mp4',
    });

    const lrc = await plugin.getLyric!(search.items[0]);
    expect(lrc).toContain('[00:00.00]晴天');
  });

  it('generates safe ASCII plugin id for stylized Unicode LX names', () => {
    const unicodeLx = `
      /**
       * @name 𝖧౿ᥣᥣ𝗈 Ԝ𝗈𝗋ᥣᑯ
       * @version 260925
       */
      globalThis.lx.on(globalThis.lx.EVENT_NAMES.request, async () => '');
      globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, { status: true, sources: { tx: { qualitys: ['320k'] } } });
    `;
    const plugin = loadLxMusicPlugin(unicodeLx);
    expect(plugin.id).toMatch(/^lx_[a-f0-9]{10}$/);
    expect(plugin.name).toContain('[LX]');
  });

  it('loads all 5 bundled LX preset scripts (doubao, dujia v7, changqing, fish, helloworld) cleanly', () => {
    expect(PRESET_LX_SOURCES).toHaveLength(5);
    for (const preset of PRESET_LX_SOURCES) {
      expect(isLxMusicScript(preset.code)).toBe(true);
      const loaded = loadPluginFromCode(preset.code);
      expect(loaded.id).toMatch(/^lx_/);
      expect(typeof loaded.searchTracks).toBe('function');
      expect(typeof loaded.getMediaSource).toBe('function');
    }
  });
});
