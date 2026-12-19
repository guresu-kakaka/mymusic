import { i18n } from './I18n';
import { http } from '@kit.NetworkKit';
import {
  AppSettings,
  PlaylistPlatform,
  PlaylistTrackRow,
  RawImportTrack,
  TrackItem,
  UserPlaylist,
} from '../model/Types';
import { httpRequestText, upgradeHttps, httpResolveRedirect } from './HttpUtil';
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

interface NeteaseDetailTrack {
  id?: number;
  name?: string;
  ar?: NeteaseDetailArtist[];
  al?: NeteaseDetailAlbum;
  dt?: number;
}

interface NeteaseDetailArtist {
  name?: string;
}

interface NeteaseDetailAlbum {
  name?: string;
  picUrl?: string;
}

interface NeteaseDetailPlaylist {
  name?: string;
  description?: string;
  coverImgUrl?: string;
  tracks?: NeteaseDetailTrack[];
}

interface NeteaseDetailPayload {
  playlist?: NeteaseDetailPlaylist;
}

interface QQSinger {
  name?: string;
}

interface QQAlbum {
  name?: string;
}

interface QQSong {
  // 兼容新旧两种返回：new_format=1 用 name/album 对象，旧格式用 songname/albumname
  name?: string;
  title?: string;
  songname?: string;
  singer?: QQSinger[];
  album?: QQAlbum;
  albumname?: string;
  interval?: number;
}

interface QQPlaylist {
  dissname?: string;
  desc?: string;
  logo?: string;
  songlist?: QQSong[];
}

interface QQCdPayload {
  cdlist?: QQPlaylist[];
}

// QQ 歌单名/歌名常以 HTML 实体返回（如 &#127761;、&amp;），需解码为真实字符。
function codePointToString(cp: number): string {
  if (cp <= 0xFFFF) {
    return String.fromCharCode(cp);
  }
  const v = cp - 0x10000;
  return String.fromCharCode(0xD800 + (v >> 10), 0xDC00 + (v & 0x3FF));
}

function decodeHtmlEntities(input: string): string {
  if (!input) {
    return '';
  }
  let out = input;
  out = out.replace(/&#x([0-9a-fA-F]+);/g, (_m: string, hex: string) => {
    return codePointToString(parseInt(hex, 16));
  });
  out = out.replace(/&#(\d+);/g, (_m: string, dec: string) => {
    return codePointToString(parseInt(dec, 10));
  });
  out = out
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
  return out;
}

function resolveUrl(base: string, rel: string): string {
  if (/^https?:\/\//i.test(rel)) {
    return rel;
  }
  if (rel.startsWith('//')) {
    return 'https:' + rel;
  }
  if (rel.startsWith('/')) {
    const origin = base.match(/^(https?:\/\/[^/]+)/i);
    return (origin ? origin[1] : 'https://y.qq.com') + rel;
  }
  const dir = base.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
  return dir + rel;
}

// 从 QQ 歌单链接提取数字 ID，覆盖 ryqq/playlist、taoge.html?id、disstid/dissid 等形态。
function extractQqPlaylistId(url: string): string {
  const patterns: RegExp[] = [
    /\/playlist\/(\d+)/i,
    /[?&](?:disstid|dissid|playlistId|pid|tid|id)=(\d+)/i,
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = url.match(patterns[i]);
    if (m && m[1]) {
      return m[1];
    }
  }
  return '';
}

// 展开分享短链（如 c6.y.qq.com/base/fcgi-bin/u?__=xxx）：逐跳读取 302 Location。
async function expandShortLink(startUrl: string): Promise<string> {
  let current = startUrl;
  const mobileUA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1';
  for (let hop = 0; hop < 4; hop++) {
    const loc = await httpResolveRedirect(
      current,
      { 'User-Agent': mobileUA, 'Referer': 'https://y.qq.com/' },
      8000
    );
    if (!loc) {
      break;
    }
    const next = resolveUrl(current, loc);
    if (!next || next === current) {
      break;
    }
    current = next;
  }
  return current;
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
  let candidate = urlMatch ? urlMatch[0] : trimmed;

  let platform: PlaylistPlatform = hint;
  let id = '';
  console.info(`[QQImport] fetch input=${trimmed.substring(0, 120)}`);

  if (/music\.163\.com|163cn\.tv/i.test(candidate)) {
    platform = 'netease';
    const m = candidate.match(/(?:\/playlist\/|[?&#](?:id|playlistId)=)(\d+)/i);
    id = m ? m[1] : '';
    if (!id) {
      const expanded = await expandShortLink(candidate);
      if (expanded !== candidate) {
        candidate = expanded;
        const m2 = candidate.match(/(?:\/playlist\/|[?&#](?:id|playlistId)=)(\d+)/i);
        id = m2 ? m2[1] : '';
      }
    }
  } else if (/qq\.com/i.test(candidate)) {
    platform = 'qq';
    id = extractQqPlaylistId(candidate);
    console.info(`[QQImport] qq initial id=${id} url=${candidate.substring(0, 140)}`);
    if (!id) {
      // QQ 分享短链（c6.y.qq.com/base/fcgi-bin/u?__=xxx）本身不含 ID，需跟随 302 展开。
      const expanded = await expandShortLink(candidate);
      console.info(`[QQImport] expanded=${expanded.substring(0, 180)}`);
      if (expanded !== candidate) {
        candidate = expanded;
        id = extractQqPlaylistId(candidate);
      }
    }
    console.info(`[QQImport] qq final id=${id}`);
  } else if (/^\d{5,15}$/.test(trimmed)) {
    id = trimmed;
  }

  if (!id) {
    throw new Error(i18n.str($r('app.string.importer_001')));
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
                artist: ar || i18n.str($r('app.string.common_016')),
                album: s.al?.name ?? '',
                durationMs: s.dt ?? 0,
                sourceId: s.id ? String(s.id) : '',
                coverUrl: s.al?.picUrl ? upgradeHttps(s.al.picUrl) : '',
              });
            }
            return {
              platform: 'netease',
              originId: id,
              originUrl: `https://music.163.com/#/playlist?id=${id}`,
              name: pl.name?.trim() || i18n.format($r('app.string.importer_002'), id),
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
    throw new Error(i18n.str($r('app.string.importer_003')));
  }

  if (platform === 'qq') {
    const qqId = encodeURIComponent(id);
    const qqEndpoints: string[] = [
      `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0&new_format=1&disstid=${qqId}&type=1&json=1&utf8=1&onlysong=0&g_tk=5381&loginUin=0&hostUin=0`,
      `https://i.y.qq.com/qzone-music/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0&disstid=${qqId}&type=1&json=1&utf8=1&onlysong=0&g_tk=5381&loginUin=0&hostUin=0`,
    ];
    let cd: QQPlaylist | null = null;
    for (let ei = 0; ei < qqEndpoints.length; ei++) {
      try {
        const res = await httpRequestText(
          qqEndpoints[ei],
          http.RequestMethod.GET,
          { 'Referer': 'https://y.qq.com/' },
          undefined,
          12000
        );
        console.info(`[QQImport] endpoint[${ei}] status=${res.statusCode} len=${res.body.length}`);
        if (res.statusCode < 200 || res.statusCode >= 300 || !res.body) {
          continue;
        }
        const jsonText = res.body.replace(/^[a-zA-Z0-9_]+\(/, '').replace(/\);?\s*$/, '');
        const parsed = JSON.parse(jsonText) as QQCdPayload;
        const candidateCd = parsed.cdlist && parsed.cdlist.length > 0 ? parsed.cdlist[0] : null;
        console.info(`[QQImport] cdlist=${parsed.cdlist ? parsed.cdlist.length : 0} songs=${candidateCd && candidateCd.songlist ? candidateCd.songlist.length : 0} name=${candidateCd ? candidateCd.dissname : ''}`);
        if (candidateCd && candidateCd.songlist && candidateCd.songlist.length > 0) {
          cd = candidateCd;
          break;
        }
        if (!cd && candidateCd) {
          cd = candidateCd;
        }
      } catch (e) {
        console.error(`[QQImport] endpoint[${ei}] error: ${e instanceof Error ? e.message : String(e)}`);
        // 尝试下一个端点
      }
    }
    if (!cd || !cd.songlist || cd.songlist.length === 0) {
      throw new Error(i18n.str($r('app.string.importer_004')));
    }
    const tracks: RawImportTrack[] = [];
    for (let i = 0; i < cd.songlist.length; i++) {
      const s = cd.songlist[i];
      const rawTitle = (s.name || s.songname || s.title || '').trim();
      if (!rawTitle) {
        continue;
      }
      const ar = (s.singer ?? []).map((sg) => sg.name ?? '').filter((n) => n.length > 0).join(' / ');
      const rawAlbum = (s.album && s.album.name ? s.album.name : (s.albumname ?? '')).trim();
      tracks.push({
        title: decodeHtmlEntities(rawTitle),
        artist: decodeHtmlEntities(ar || i18n.str($r('app.string.common_016'))),
        album: decodeHtmlEntities(rawAlbum),
        durationMs: s.interval ? s.interval * 1000 : 0,
      });
    }
    console.info(`[QQImport] qq tracks built=${tracks.length} name=${decodeHtmlEntities(cd.dissname || '')}`);
    if (tracks.length === 0) {
      throw new Error(i18n.str($r('app.string.importer_005')));
    }
    return {
      platform: 'qq',
      originId: id,
      originUrl: `https://y.qq.com/n/ryqq/playlist/${id}`,
      name: decodeHtmlEntities(cd.dissname || i18n.format($r('app.string.importer_006'), id)),
      description: decodeHtmlEntities(cd.desc ?? ''),
      coverUrl: cd.logo ? upgradeHttps(cd.logo) : '',
      tracks: tracks,
    };
  }

  throw new Error(i18n.str($r('app.string.importer_007')));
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

// 首页「推荐歌单」摘要（网易云个性化推荐）。
export interface NeteaseRecommendPlaylist {
  id: string;
  name: string;
  coverUrl: string;
  playCount: number;
  trackCount: number;
  description: string;
}

interface NeteasePersonalizedItem {
  id?: number;
  name?: string;
  picUrl?: string;
  playCount?: number;
  trackCount?: number;
  description?: string;
}

interface NeteasePersonalizedPayload {
  code?: number;
  result?: NeteasePersonalizedItem[];
}

/**
 * 拉取网易云个性化推荐歌单。优先自建后端（与音源同域、免直连证书问题），
 * 失败再回退官方接口。任何异常都返回空数组，由首页回退到本地切片合集。
 */
export async function fetchNeteaseRecommendPlaylists(
  settings: AppSettings,
  limit: number = 12
): Promise<NeteaseRecommendPlaylist[]> {
  const base = (settings.mscdNeteaseBaseUrl || 'https://zm.wwoyun.cn/').replace(/\/+$/, '');
  const urls: string[] = [
    `${base}/personalized/playlist?limit=${limit}`,
    `https://music.163.com/api/personalized/playlist?limit=${limit}`,
  ];
  const headers: Record<string, string> = {
    'Referer': 'https://music.163.com/',
    'Cookie': 'os=pc; appver=2.9.7',
  };

  for (let u = 0; u < urls.length; u++) {
    try {
      const res = await httpRequestText(urls[u], http.RequestMethod.GET, headers, undefined, 9000);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        continue;
      }
      const data = JSON.parse(res.body) as NeteasePersonalizedPayload;
      const list = data.result ?? [];
      const out: NeteaseRecommendPlaylist[] = [];
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (!it.id || !it.name) {
          continue;
        }
        out.push({
          id: String(it.id),
          name: it.name,
          coverUrl: it.picUrl ? upgradeHttps(it.picUrl) : '',
          playCount: Number(it.playCount ?? 0),
          trackCount: Number(it.trackCount ?? 0),
          description: it.description ?? '',
        });
      }
      if (out.length > 0) {
        return out;
      }
    } catch (e) {
      console.warn(`[NeteaseRec] source ${u} failed: ${(e as Error)?.message ?? e}`);
    }
  }
  return [];
}

/**
 * 网易云歌单详情自带歌曲 id，直接构造可播放 TrackItem（pluginId=builtin_mscd，
 * 播放时再由 MscdService 解析真实直链），无需逐首搜索匹配，打开即能播放全部。
 * 极少数缺失 id 的曲目保留为未匹配行，可在详情页手动换源。
 */
export function buildNeteaseDirectPlaylist(meta: ParsedPlaylistMeta): UserPlaylist {
  const rows: PlaylistTrackRow[] = [];
  for (let i = 0; i < meta.tracks.length; i++) {
    const raw = meta.tracks[i];
    const sid = raw.sourceId ?? '';
    if (sid) {
      const track: TrackItem = {
        id: sid,
        pluginId: 'builtin_mscd',
        title: raw.title,
        artist: raw.artist,
        album: raw.album,
        durationMs: raw.durationMs,
        coverUrl: raw.coverUrl ?? '',
        audioUrl: '',
      };
      rows.push({
        rowId: `row_${Date.now()}_${i}`,
        rawTitle: raw.title,
        rawArtist: raw.artist,
        rawDurationMs: raw.durationMs,
        matchStatus: 'matched',
        track,
      });
    } else {
      rows.push({
        rowId: `row_${Date.now()}_${i}`,
        rawTitle: raw.title,
        rawArtist: raw.artist,
        rawDurationMs: raw.durationMs,
        matchStatus: 'unmatched',
        track: null,
      });
    }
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
