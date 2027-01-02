import crypto from 'crypto';
import {
  extractPrimaryArtist,
  md5Hex,
  parseBiliDurationSec,
  resolveBilibiliMediaSource,
  scoreBilibiliCandidate,
} from '@/plugins/builtin/bilibiliAudioPlugin';

describe('bilibiliAudioPlugin (pure TS MD5, scoring & DASH M4A resolution)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('computes RFC 1321 MD5 digests accurately (including UTF-8 CJK)', () => {
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
    expect(md5Hex('周杰伦')).toBe(crypto.createHash('md5').update('周杰伦', 'utf8').digest('hex'));
    expect(md5Hex('keyword=Avid&page_size=12&search_type=video&wts=1798879000')).toBe(
      crypto
        .createHash('md5')
        .update('keyword=Avid&page_size=12&search_type=video&wts=1798879000', 'utf8')
        .digest('hex')
    );
  });

  it('extracts primary artist cleanly from multi-artist strings', () => {
    expect(extractPrimaryArtist('SawanoHiroyuki[nZk] / 瑞葵')).toBe('SawanoHiroyuki');
    expect(extractPrimaryArtist('Justin Timberlake / Carey Mulligan / Stark Sands')).toBe('Justin Timberlake');
    expect(extractPrimaryArtist('TK from 凛冽时雨')).toBe('TK from 凛冽时雨');
    expect(extractPrimaryArtist('Unknown Artist')).toBe('');
  });

  it('scores original studio / Hi-Res uploads far above covers, reactions, and wrong-artist tracks', () => {
    const studioScore = scoreBilibiliCandidate(
      {
        bvid: 'BV1good123456',
        title: '【无损音质】《Love In The Dark》- Adele【Hi-Res】',
        typename: '音乐综合',
        duration: '4:48',
        play: 350000,
      },
      'Love In The Dark',
      'Adele',
      285_000
    );
    const coverScore = scoreBilibiliCandidate(
      {
        bvid: 'BV1cov1234567',
        title: '【钢琴翻唱】Love In The Dark 吉他弹唱教学',
        typename: '翻唱',
        duration: '4:45',
        play: 800000,
      },
      'Love In The Dark',
      'Adele',
      285_000
    );
    const wrongArtistScore = scoreBilibiliCandidate(
      {
        bvid: 'BV1oth1234567',
        title: '《Countdown》『Girls²』MV',
        typename: 'MV',
        duration: '3:17',
        play: 500000,
      },
      'Countdown',
      'PaTemrce',
      133_000
    );
    const rightArtistScore = scoreBilibiliCandidate(
      {
        bvid: 'BV1pat1234567',
        title: 'PaTemrce - Countdown (Official Audio)',
        typename: '音乐综合',
        duration: '2:13',
        play: 5000,
      },
      'Countdown',
      'PaTemrce',
      133_000
    );

    expect(studioScore).toBeGreaterThan(coverScore + 120);
    expect(rightArtistScore).toBeGreaterThan(wrongArtistScore + 100);
    expect(parseBiliDurationSec('4:09')).toBe(249);
    expect(parseBiliDurationSec('1:02:03')).toBe(3723);
  });

  it('resolves high-bitrate DASH M4A audio with credentials:omit (zero Android CookieJar 412)', async () => {
    const seenInits: Array<{ url: string; init?: RequestInit }> = [];
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      seenInits.push({ url, init });
      if (url.includes('/finger/spi')) {
        return { ok: true, json: async () => ({ data: { b_3: 'test-buvid3', b_4: 'test-buvid4' } }) };
      }
      if (url.includes('/web-interface/nav')) {
        return {
          ok: true,
          json: async () => ({
            data: {
              wbi_img: {
                img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
              },
            },
          }),
        };
      }
      if (url.includes('/wbi/search/type')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              result: [
                {
                  bvid: 'BV1testUnravel',
                  title: 'TK from 凛冽时雨「<em class="keyword">unravel</em>」Official Audio',
                  typename: '音乐综合',
                  duration: '3:58',
                  play: 1200000,
                },
              ],
            },
          }),
        };
      }
      if (url.includes('/x/player/pagelist')) {
        return { ok: true, json: async () => ({ data: [{ cid: 987654321 }] }) };
      }
      if (url.includes('/x/player/playurl')) {
        return {
          ok: true,
          json: async () => ({
            data: {
              dash: {
                audio: [
                  {
                    bandwidth: 130000,
                    baseUrl: 'https://upos-sz-mirrorcos.bilivideo.com/low.m4s',
                  },
                  {
                    bandwidth: 320000,
                    baseUrl: 'https://upos-sz-mirrorcos.bilivideo.com/high320.m4s',
                    backupUrl: ['https://upos-sz-mirrorhw.bilivideo.com/high320.m4s'],
                  },
                ],
              },
            },
          }),
        };
      }
      return { ok: false };
    }) as unknown as typeof fetch;

    const src = await resolveBilibiliMediaSource({
      title: 'unravel',
      artist: 'TK from 凛冽时雨',
      durationMs: 238_000,
    });

    expect(src).not.toBeNull();
    expect(src?.url).toBe('https://upos-sz-mirrorcos.bilivideo.com/high320.m4s');
    expect(src?.mimeType).toBe('audio/mp4');
    expect(src?.quality).toBe('high');
    expect(src?.headers?.Referer).toBe('https://www.bilibili.com/');
    expect(src?.biliBvid).toBe('BV1testUnravel');
    expect(src?.fallbackUrls).toContain('https://upos-sz-mirrorhw.bilivideo.com/high320.m4s');

    // EVERY Bilibili request must pass credentials:'omit' so React Native Android OkHttp uses CookieJar.NO_COOKIES!
    expect(seenInits.length).toBeGreaterThanOrEqual(3);
    for (const entry of seenInits) {
      expect(entry.init?.credentials).toBe('omit');
    }
    const playurlEntry = seenInits.find((e) => e.url.includes('/x/player/playurl'));
    expect(playurlEntry).toBeDefined();
    expect((playurlEntry?.init?.headers as Record<string, string>)?.Cookie).toBeUndefined();
  });
});
