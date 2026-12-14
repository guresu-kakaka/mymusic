import { http } from '@kit.NetworkKit';
import {
  AppSettings,
  PlaylistPlatform,
  PlaylistTrackRow,
  RawImportTrack,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { httpRequestText, upgradeHttps } from './HttpUtil';
import { searchMscdTracks } from './MscdService';

export interface ParsedPlaylistMeta {
  platform: PlaylistPlatform;
  originId: string;
  originUrl: string;
  name: string;
  description: string;
  coverUrl: string;
  tracks: RawImportTrack[];
}

interface NeteaseDetailPayload {
  playlist?: {
    name?: string;
    description?: string;
    coverImgUrl?: string;
    tracks?: Array<{
      id?: number;
      name?: string;
      ar?: Array<{ name?: string }>;
      al?: { name?: string };
      dt?: number;
    }>;
  };
}

interface QQCdPayload {
  cdlist?: Array<{
    dissname?: string;
    desc?: string;
    logo?: string;
    songlist?: Array<{
      songname?: string;
      singer?: Array<{ name?: string }>;
      albumname?: string;
      interval?: number;
    }>;
  }>;
}

export function extractCoreTitle(title: string): string {
  const stripped = title
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || title.trim();
}

function normalizeMatchText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\(\[（【][^)\]）】]*[\)\]）】]/g, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fa5\u3040-\u30ff]+/g, '')
    .trim();
}

export function scoreCandidate(raw: RawImportTrack, cand: TrackItem): number {
  const ntRaw = normalizeMatchText(raw.title);
  const ntCand = normalizeMatchText(cand.title);
  let titleScore = 0;
  if (ntRaw && ntRaw === ntCand) {
    titleScore = 62;
  } else if (ntRaw && ntCand && (ntCand.includes(ntRaw) || ntRaw.includes(ntCand))) {
    titleScore = 50;
  }

  const naRaw = normalizeMatchText(raw.artist);
  const naCand = normalizeMatchText(cand.artist);
  let artistScore = 0;
  if (!naRaw || naRaw === 'unknownartist') {
    artistScore = 16;
  } else if (naCand && (naCand.includes(naRaw) || naRaw.includes(naCand))) {
    artistScore = 30;
  }

  let durScore = 6;
  if (raw.durationMs > 0 && cand.durationMs > 0) {
    const diffSec = Math.abs(raw.durationMs - cand.durationMs) / 1000;
    if (diffSec <= 6) {
      durScore = 10;
    } else if (diffSec <= 20) {
      durScore = 5;
    } else if (diffSec > 45) {
      durScore = -6;
    }
  }

  return Math.max(0, Math.min(100, titleScore + artistScore + durScore));
}

export function parseBatchText(text: string): RawImportTrack[] {
  const lines = text.split(/\r?\n/);
  const out: RawImportTrack[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim().replace(/^\d+[\.、\)\s]+/, '').trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const parts = line.split(/\s*[-–—]\s*/);
    if (parts.length >= 2) {
      out.push({
        title: parts[0].trim(),
        artist: parts.slice(1).join(' - ').trim(),
        album: '',
        durationMs: 0,
      });
    } else {
      out.push({
        title: line,
        artist: '',
        album: '',
        durationMs: 0,
      });
    }
  }
  return out;
}

export async function fetchExternalPlaylist(
  input: string,
  hint: PlaylistPlatform = 'netease'
): Promise<ParsedPlaylistMeta> {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/i);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  let platform: PlaylistPlatform = hint;
  let id = '';

  if (/music\.163\.com|163cn\.tv/i.test(candidate)) {
    platform = 'netease';
    const m = candidate.match(/(?:\/playlist\/|[?&#](?:id|playlistId)=)(\d+)/i);
    id = m ? m[1] : '';
  } else if (/qq\.com/i.test(candidate)) {
    platform = 'qq';
    const m = candidate.match(/(?:\/playlist\/|[?&](?:id|tid|dissid)=)(\d+)/i);
    id = m ? m[1] : '';
  } else if (/^\d{5,15}$/.test(trimmed)) {
    id = trimmed;
  }

  if (!id) {
    throw new Error('请粘贴包含歌单 ID 的网易云 / QQ 音乐完整链接，或直接使用「文本批量导入」');
  }

  if (platform === 'netease') {
    const urls = [
      `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(id)}&n=1000`,
      `https://music.163.com/api/v3/playlist/detail?id=${encodeURIComponent(id)}&n=1000`,
    ];
    for (let u = 0; u < urls.length; u++) {
      try {
        const res = await httpRequestText(
          urls[u],
          http.RequestMethod.GET,
          {
            'Referer': 'https://music.163.com/',
            'Cookie': 'os=pc; appver=2.9.7',
          },
          undefined,
          9000
        );
        if (res.statusCode >= 200 && res.statusCode < 300) {
          const data = JSON.parse(res.body) as NeteaseDetailPayload;
          const pl = data.playlist;
          if (pl && pl.tracks && pl.tracks.length > 0) {
            const tracks: RawImportTrack[] = [];
            for (let i = 0; i < pl.tracks.length; i++) {
              const s = pl.tracks[i];
              if (!s.name) {
                continue;
              }
              const ar = (s.ar ?? []).map((a) => a.name ?? '').filter((n) => n.length > 0).join(' / ');
              tracks.push({
                title: s.name.trim(),
                artist: ar || '未知歌手',
                album: s.al?.name ?? '',
                durationMs: s.dt ?? 0,
              });
            }
            return {
              platform: 'netease',
              originId: id,
              originUrl: `https://music.163.com/#/playlist?id=${id}`,
              name: pl.name?.trim() || `网易云歌单 ${id}`,
              description: pl.description ?? '',
              coverUrl: pl.coverImgUrl ? upgradeHttps(pl.coverImgUrl) : '',
              tracks: tracks,
            };
          }
        }
      } catch {
        // Try next endpoint
      }
    }
    throw new Error('未能读取网易云公开歌单曲目，请确认歌单公开或改用「文本批量导入」');
  }

  if (platform === 'qq') {
    const qqUrl =
      `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&disstid=${encodeURIComponent(id)}&format=json`;
    const res = await httpRequestText(
      qqUrl,
      http.RequestMethod.GET,
      { 'Referer': 'https://y.qq.com/' },
      undefined,
      9000
    );
    const jsonText = res.body.replace(/^[a-zA-Z0-9_]+\(/, '').replace(/\);?\s*$/, '');
    const parsed = JSON.parse(jsonText) as QQCdPayload;
    const cd = parsed.cdlist && parsed.cdlist.length > 0 ? parsed.cdlist[0] : null;
    if (!cd || !cd.songlist || cd.songlist.length === 0) {
      throw new Error('未能读取 QQ 音乐公开曲目，请改用「文本批量导入」');
    }
    const tracks: RawImportTrack[] = [];
    for (let i = 0; i < cd.songlist.length; i++) {
      const s = cd.songlist[i];
      if (!s.songname) {
        continue;
      }
      const ar = (s.singer ?? []).map((sg) => sg.name ?? '').filter((n) => n.length > 0).join(' / ');
      tracks.push({
        title: s.songname.trim(),
        artist: ar || '未知歌手',
        album: s.albumname ?? '',
        durationMs: s.interval ? s.interval * 1000 : 0,
      });
    }
    return {
      platform: 'qq',
      originId: id,
      originUrl: `https://y.qq.com/n/ryqq/playlist/${id}`,
      name: cd.dissname || `QQ 歌单 ${id}`,
      description: cd.desc ?? '',
      coverUrl: cd.logo ? upgradeHttps(cd.logo) : '',
      tracks: tracks,
    };
  }

  throw new Error('当前链接暂请改用「文本批量导入」');
}

/**
 * MSCD-first 3-round progressive matcher (strictly excludes fish source).
 */
export async function matchTrackWithMscd(
  raw: RawImportTrack,
  settings: AppSettings
): Promise<TrackItem | null> {
  const core = extractCoreTitle(raw.title);
  const firstArtist = raw.artist ? raw.artist.split(/[\/、&,，]/)[0].trim() : '';
  const queries: string[] = [];
  if (firstArtist) {
    queries.push(`${raw.title} ${firstArtist}`);
    if (core !== raw.title) {
      queries.push(`${core} ${firstArtist}`);
    }
  }
  queries.push(core);

  let best: TrackItem | null = null;
  let bestScore = -1;

  for (let i = 0; i < queries.length; i++) {
    const candidates = await searchMscdTracks(queries[i], settings, 8);
    for (let j = 0; j < candidates.length; j++) {
      const cand = candidates[j];
      if (cand.pluginId.startsWith('lx_fish')) {
        continue;
      }
      const sc = scoreCandidate(raw, cand);
      if (sc > bestScore) {
        bestScore = sc;
        best = cand;
      }
    }
    if (best && bestScore >= 48) {
      return best;
    }
  }

  return best && bestScore >= 34 ? best : null;
}

export async function buildMatchedPlaylist(
  meta: ParsedPlaylistMeta,
  settings: AppSettings,
  onProgress?: (done: number, total: number) => void
): Promise<UserPlaylist> {
  const rows: PlaylistTrackRow[] = [];
  const total = meta.tracks.length;
  for (let i = 0; i < total; i++) {
    const raw = meta.tracks[i];
    onProgress?.(i + 1, total);
    const matched = await matchTrackWithMscd(raw, settings);
    rows.push({
      rowId: `row_${Date.now()}_${i}`,
      rawTitle: raw.title,
      rawArtist: raw.artist,
      rawDurationMs: raw.durationMs,
      matchStatus: matched ? 'matched' : 'unmatched',
      track: matched,
    });
  }

  let cover = meta.coverUrl;
  if (!cover) {
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].track?.coverUrl) {
        cover = rows[i].track!.coverUrl;
        break;
      }
    }
  }

  return {
    id: `pl_${Date.now()}`,
    name: meta.name,
    description: meta.description,
    coverUrl: cover,
    originPlatform: meta.platform,
    originId: meta.originId,
    originUrl: meta.originUrl,
    createdAt: Date.now(),
    items: rows,
  };
}
