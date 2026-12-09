import { parsePlaylistReference } from '@/services/importer/urlParser';
import { parseBatchPlaylistText } from '@/services/importer/textParser';
import {
  bigramSimilarity,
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
});
