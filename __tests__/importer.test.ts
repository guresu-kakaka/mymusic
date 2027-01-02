import {
  fetchExternalPlaylist,
  formatOriginPlatformLabel,
  parseAppleMusicHtml,
  parsePlaylistReference,
} from '@/services/importer/urlParser';
import { parseBatchPlaylistText } from '@/services/importer/textParser';
import {
  bigramSimilarity,
  matchPlaylistTracks,
  normalizeText,
  scoreTrackCandidate,
  selectBestMatch,
} from '@/services/importer/trackMatcher';
import { TrackMeta } from '@/types';

describe('QQ & Kugou URL parser', () => {
  it('parses QQ Music desktop and mobile share URLs', () => {
    const r1 = parsePlaylistReference(
      '分享歌单《夜航》 https://y.qq.com/n/ryqq/playlist/8765432109 快来看'
    );
    expect(r1).toEqual({
      platform: 'qq',
      playlistId: '8765432109',
      normalizedUrl: 'https://y.qq.com/n/ryqq/playlist/8765432109',
    });

    const r2 = parsePlaylistReference(
      'https://i.y.qq.com/n2/m/share/details/taoge.html?id=123456789'
    );
    expect(r2?.platform).toBe('qq');
    expect(r2?.playlistId).toBe('123456789');
  });

  it('parses Kugou Music special and gcid links', () => {
    const r1 = parsePlaylistReference(
      'https://www.kugou.com/yy/special/single/543210.html'
    );
    expect(r1?.platform).toBe('kugou');
    expect(r1?.playlistId).toBe('543210');

    const r2 = parsePlaylistReference('gcid_3z9abc123');
    expect(r2?.platform).toBe('kugou');
    expect(r2?.playlistId).toBe('gcid_3z9abc123');
  });

  it('parses direct numeric ID using platform hint', () => {
    const r = parsePlaylistReference('99887766', 'kugou');
    expect(r?.platform).toBe('kugou');
    expect(r?.playlistId).toBe('99887766');

    const ne = parsePlaylistReference('3778678', 'netease');
    expect(ne?.platform).toBe('netease');
    expect(ne?.playlistId).toBe('3778678');
  });

  it('parses NetEase Cloud Music playlist, album, mobile share text, and short URLs', () => {
    const desktop = parsePlaylistReference('https://music.163.com/#/playlist?id=3778678');
    expect(desktop?.platform).toBe('netease');
    expect(desktop?.playlistId).toBe('3778678');
    expect(desktop?.resourceType).toBe('playlist');

    const mobileShare = parsePlaylistReference(
      '分享创建的歌单「深夜循环」：（https://y.music.163.com/m/playlist?id=24381616&userid=12345）@网易云音乐'
    );
    expect(mobileShare?.platform).toBe('netease');
    expect(mobileShare?.playlistId).toBe('24381616');

    const album = parsePlaylistReference('https://music.163.com/#/album?id=18918');
    expect(album?.platform).toBe('netease');
    expect(album?.playlistId).toBe('18918');
    expect(album?.resourceType).toBe('album');

    const shortLink = parsePlaylistReference('https://163cn.tv/abcXYZ1（来自@网易云音乐）');
    expect(shortLink?.platform).toBe('netease');
    expect(shortLink?.playlistId).toBe('');
    expect(shortLink?.normalizedUrl).toBe('https://163cn.tv/abcXYZ1');
  });

  it('parses Apple Music editorial/user playlists, albums, songs, and direct pl IDs', () => {
    const pl = parsePlaylistReference(
      'https://music.apple.com/cn/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'
    );
    expect(pl?.platform).toBe('apple');
    expect(pl?.playlistId).toBe('pl.f4d106fed2bd41149aaacabb233eb5eb');
    expect(pl?.resourceType).toBe('playlist');
    expect(pl?.storefront).toBe('cn');

    const userPl = parsePlaylistReference(
      'https://music.apple.com/us/playlist/my-list/pl.u-aZb0N2xI123456'
    );
    expect(userPl?.platform).toBe('apple');
    expect(userPl?.playlistId).toBe('pl.u-aZb0N2xI123456');
    expect(userPl?.storefront).toBe('us');

    const directPl = parsePlaylistReference('pl.u-9988776655');
    expect(directPl?.platform).toBe('apple');
    expect(directPl?.playlistId).toBe('pl.u-9988776655');

    const alb = parsePlaylistReference(
      'https://music.apple.com/us/album/1989/1440935467'
    );
    expect(alb?.platform).toBe('apple');
    expect(alb?.playlistId).toBe('1440935467');
    expect(alb?.resourceType).toBe('album');

    const song = parsePlaylistReference(
      'https://music.apple.com/jp/song/one-last-kiss/1551234567'
    );
    expect(song?.platform).toBe('apple');
    expect(song?.playlistId).toBe('1551234567');
    expect(song?.resourceType).toBe('song');
    expect(song?.storefront).toBe('jp');
  });

  it('extracts Apple Music tracks from serialized-server-data and ld+json', () => {
    const ssrPayload = [
      {
        data: {
          sections: [
            {
              itemKind: 'containerDetailHeaderLockup',
              items: [
                {
                  title: 'My Apple Mix',
                  artwork: {
                    dictionary: {
                      url: 'https://is1-ssl.mzstatic.com/thumb/{w}x{h}bb.{f}',
                    },
                  },
                },
              ],
            },
            {
              itemKind: 'trackLockup',
              items: [
                {
                  title: 'One Last Kiss',
                  artistName: 'Hikaru Utada',
                  tertiaryLinks: [{ title: 'One Last Kiss - EP' }],
                  duration: 252000,
                },
              ],
            },
          ],
        },
      },
    ];
    const htmlSsr = `<html><script type="application/json" id="serialized-server-data">${JSON.stringify(
      ssrPayload
    )}</script></html>`;
    const parsedSsr = parseAppleMusicHtml(htmlSsr, 'Fallback');
    expect(parsedSsr.name).toBe('My Apple Mix');
    expect(parsedSsr.coverUrl).toBe('https://is1-ssl.mzstatic.com/thumb/600x600bb.jpg');
    expect(parsedSsr.tracks).toEqual([
      {
        title: 'One Last Kiss',
        artist: 'Hikaru Utada',
        album: 'One Last Kiss - EP',
        durationMs: 252000,
      },
    ]);

    const htmlLd = `<html><script type="application/ld+json">${JSON.stringify({
      '@type': 'MusicPlaylist',
      name: 'LD Playlist',
      track: [
        {
          name: 'Cruel Summer',
          duration: 'PT2M58S',
          byArtist: { name: 'Taylor Swift' },
        },
      ],
    })}</script></html>`;
    const parsedLd = parseAppleMusicHtml(htmlLd, 'Fallback');
    expect(parsedLd.name).toBe('LD Playlist');
    expect(parsedLd.tracks).toEqual([
      {
        title: 'Cruel Summer',
        artist: 'Taylor Swift',
        album: undefined,
        durationMs: 178000,
      },
    ]);

    expect(formatOriginPlatformLabel('netease', 'import')).toBe('网易云导入');
    expect(formatOriginPlatformLabel('apple', 'short')).toBe('Apple Music');
  });
});

describe('Batch text / M3U / CSV / JSON playlist parser', () => {
  it('parses numbered title-artist lines', () => {
    const text = `
01. 晴天 - 周杰伦
02. 夜曲 - 周杰伦
3、起风了 - 买辣椒也用券
    `;
    const list = parseBatchPlaylistText(text, 'title-artist');
    expect(list).toHaveLength(3);
    expect(list[0]).toEqual({ title: '晴天', artist: '周杰伦' });
    expect(list[2]).toEqual({ title: '起风了', artist: '买辣椒也用券' });
  });

  it('parses M3U #EXTINF entries', () => {
    const m3u = `#EXTM3U\n#EXTINF:245,Jay Chou - Sunny Day\n/local/a.mp3`;
    const list = parseBatchPlaylistText(m3u);
    expect(list).toEqual([
      { title: 'Sunny Day', artist: 'Jay Chou', durationMs: 245000 },
    ]);
  });

  it('parses JSON array exports', () => {
    const json = JSON.stringify([
      { title: 'Track A', artist: 'Artist A', duration: 180 },
    ]);
    const list = parseBatchPlaylistText(json);
    expect(list).toEqual([
      {
        title: 'Track A',
        artist: 'Artist A',
        album: undefined,
        durationMs: 180000,
      },
    ]);
  });
});

describe('Track normalizer & matcher', () => {
  it('strips noise suffixes like (Live) and (feat. ...)', () => {
    expect(normalizeText('晴天 (Live)（伴奏）')).toBe('晴天');
    expect(normalizeText('Starlight (feat. Vocalist) [Remastered]')).toContain(
      'starlight'
    );
  });

  it('scores exact title + artist + matching duration highest', () => {
    const raw = { title: 'Starlight', artist: 'Rhodes Band', durationMs: 210000 };
    const good: TrackMeta = {
      id: '1',
      pluginId: 'p1',
      title: 'Starlight (Live)',
      artist: 'Rhodes Band',
      durationMs: 212000,
    };
    const bad: TrackMeta = {
      id: '2',
      pluginId: 'p1',
      title: 'Completely Different Song',
      artist: 'Other Artist',
      durationMs: 300000,
    };

    expect(bigramSimilarity('Starlight', 'Starlight (Live)')).toBe(1);
    expect(scoreTrackCandidate(raw, good)).toBeGreaterThan(90);
    expect(scoreTrackCandidate(raw, bad)).toBeLessThan(30);

    const best = selectBestMatch(raw, [bad, good]);
    expect(best.track?.id).toBe('1');
  });

  it('prefers LX sources first, MSCD second, and completely excludes fish source', () => {
    const raw = { title: '晴天', artist: '周杰伦', durationMs: 269000 };
    const fishCand: TrackMeta = {
      id: 'fish-1',
      pluginId: 'lx_fish_music',
      title: '晴天',
      artist: '周杰伦',
      durationMs: 269000,
    };
    const lxCand: TrackMeta = {
      id: 'lx-1',
      pluginId: 'lx_doubao_agg',
      title: '晴天',
      artist: '周杰伦',
      durationMs: 269000,
    };
    const mscdCand: TrackMeta = {
      id: '186016',
      pluginId: 'builtin_mscd',
      title: '晴天',
      artist: '周杰伦',
      durationMs: 269000,
    };

    // LX wins first when both LX and MSCD match
    const picked = selectBestMatch(raw, [fishCand, mscdCand, lxCand]);
    expect(picked.track?.pluginId).toBe('lx_doubao_agg');
    expect(picked.track?.id).toBe('lx-1');

    // When only MSCD and Jamendo/Fish are present, MSCD wins second
    const pickedMscd = selectBestMatch(raw, [fishCand, mscdCand]);
    expect(pickedMscd.track?.pluginId).toBe('builtin_mscd');

    // If only fish is present, it must NOT be selected
    const fishOnly = selectBestMatch(raw, [fishCand]);
    expect(fishOnly.track).toBeNull();
  });

  it('paginates QQ Music musicu.fcg playlists beyond 300 songs and instant-matches via songmid', async () => {
    const prevFetch = global.fetch;
    const totalSongs = 650;
    const mockFetch = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as {
        req_0?: { param?: { song_begin?: number; song_num?: number } };
      };
      const begin = body.req_0?.param?.song_begin ?? 0;
      const num = body.req_0?.param?.song_num ?? 300;
      const count = Math.max(0, Math.min(num, totalSongs - begin));
      const songlist = Array.from({ length: count }, (_, idx) => {
        const n = begin + idx + 1;
        return {
          id: 100000 + n,
          mid: `00MID${String(n).padStart(4, '0')}`,
          name: `Song &amp; #${n}`,
          singer: [{ name: `Artist ${n}` }],
          album: { name: `Album ${n}`, mid: `00ALB${n}` },
          interval: 210,
        };
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          req_0: {
            code: 0,
            data: {
              total_song_num: totalSongs,
              dirinfo: {
                title: 'Big QQ &amp; List',
                desc: 'Over 300 tracks',
                picurl: 'http://qpic.y.qq.com/cover.jpg',
              },
              songlist,
            },
          },
        }),
      };
    });
    (global as unknown as { fetch: unknown }).fetch = mockFetch;

    try {
      const fetched = await fetchExternalPlaylist(
        'https://y.qq.com/n/ryqq/playlist/7729596131',
        'qq'
      );
      expect(fetched.platform).toBe('qq');
      expect(fetched.name).toBe('Big QQ & List');
      expect(fetched.coverUrl).toBe('https://qpic.y.qq.com/cover.jpg');
      expect(fetched.tracks).toHaveLength(650);
      expect(fetched.tracks[0].title).toBe('Song & #1');
      expect(fetched.tracks[649].title).toBe('Song & #650');
      expect(fetched.tracks[649].preMatched?.id).toBe('00MID0650');
      expect(fetched.tracks[649].preMatched?.pluginId).toBe('builtin_qq_vkeys');

      const outcomes = await matchPlaylistTracks(fetched.tracks);
      expect(outcomes).toHaveLength(650);
      expect(outcomes[649].status).toBe('matched');
      expect(outcomes[649].matchedTrack?.id).toBe('00MID0650');
    } finally {
      (global as unknown as { fetch: unknown }).fetch = prevFetch;
    }
  });
});
