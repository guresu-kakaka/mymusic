import { localStore } from './storage';
import {
  PlaylistOriginPlatform,
  PlaylistTrackRow,
  TrackItem,
  UserPlaylist,
} from './types';

export type ExternalImportPlatform = Exclude<PlaylistOriginPlatform, 'local'>;

interface ParsedRef {
  platform: ExternalImportPlatform;
  playlistId: string;
  normalizedUrl: string;
  resourceType?: 'playlist' | 'album' | 'song';
  storefront?: string;
}

interface RawImportEntry {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  preMatched?: TrackItem;
}

interface ParsedPlaylistResult {
  platform: ExternalImportPlatform;
  originId: string;
  originUrl: string;
  name: string;
  description?: string;
  coverUrl?: string;
  tracks: RawImportEntry[];
  blockReason?: string;
}

const UA_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const UA_MOBILE =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

function upgradeHttps(url?: string | null): string | undefined {
  if (!url) return undefined;
  const clean = url.trim();
  if (!clean) return undefined;
  return clean.replace(/^http:\/\//i, 'https://');
}

function cleanExtractedUrl(raw: string): string {
  return raw.replace(/[),.;!?。，！？）】》"'`]+$/g, '');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function parseIsoDurationMs(iso?: string): number | undefined {
  if (!iso) return undefined;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!m) return undefined;
  const totalMs = Math.round(
    (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) * 1000
  );
  return totalMs > 0 ? totalMs : undefined;
}

function looksLikeAntiBotGate(body: string, status: number): boolean {
  if (status === 403 || status === 429) return true;
  const trimmed = body.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return false;
  const lower = trimmed.toLowerCase();
  return (
    lower.includes('captcha') ||
    lower.includes('verify you are human') ||
    lower.includes('滑块验证') ||
    lower.includes('安全验证') ||
    lower.includes('人机验证')
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': UA_WIN,
        ...(init.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function parsePlaylistReference(
  input: string,
  hintPlatform?: ExternalImportPlatform
): ParsedRef | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i);
  const candidate = urlMatch ? cleanExtractedUrl(urlMatch[0]) : trimmed;

  // 1. NetEase Cloud Music
  if (/(?:music\.163\.com|163cn\.tv)/i.test(candidate)) {
    const albumMatch =
      candidate.match(/\/album(?:\/|\?[^#]*[?&]?id=)(\d+)/i) ||
      candidate.match(/#\/album\?[^#\s]*id=(\d+)/i);
    if (albumMatch) {
      return {
        platform: 'netease',
        playlistId: albumMatch[1],
        resourceType: 'album',
        normalizedUrl: `https://music.163.com/#/album?id=${albumMatch[1]}`,
      };
    }
    const playlistMatch =
      candidate.match(/\/playlist\/(\d+)/i) ||
      candidate.match(/[?&#](?:id|playlistId)=(\d+)/i);
    if (playlistMatch) {
      return {
        platform: 'netease',
        playlistId: playlistMatch[1],
        resourceType: 'playlist',
        normalizedUrl: `https://music.163.com/#/playlist?id=${playlistMatch[1]}`,
      };
    }
    return {
      platform: 'netease',
      playlistId: '',
      resourceType: 'playlist',
      normalizedUrl: candidate,
    };
  }

  // 2. Apple Music
  if (/(?:music|itunes)\.apple\.com/i.test(candidate)) {
    const sfMatch = candidate.match(/apple\.com\/([a-z]{2})\//i);
    const storefront = (sfMatch?.[1] || 'cn').toLowerCase();

    const plMatch = candidate.match(/\/playlist\/(?:[^/?#]+\/)?(pl\.[a-zA-Z0-9._-]+)/i);
    if (plMatch) {
      return {
        platform: 'apple',
        playlistId: plMatch[1],
        resourceType: 'playlist',
        storefront,
        normalizedUrl: candidate.split('#')[0],
      };
    }
    const songMatch = candidate.match(/\/song\/(?:[^/?#]+\/)?(\d{5,15})/i);
    if (songMatch) {
      return {
        platform: 'apple',
        playlistId: songMatch[1],
        resourceType: 'song',
        storefront,
        normalizedUrl: candidate.split('#')[0],
      };
    }
    const albMatch = candidate.match(/\/album\/(?:[^/?#]+\/)?(\d{5,15})/i);
    if (albMatch) {
      return {
        platform: 'apple',
        playlistId: albMatch[1],
        resourceType: 'album',
        storefront,
        normalizedUrl: candidate.split('#')[0],
      };
    }
    return {
      platform: 'apple',
      playlistId: '',
      resourceType: 'playlist',
      storefront,
      normalizedUrl: candidate,
    };
  }

  if (/^pl\.[a-zA-Z0-9._-]{6,}$/i.test(trimmed)) {
    return {
      platform: 'apple',
      playlistId: trimmed,
      resourceType: 'playlist',
      storefront: 'cn',
      normalizedUrl: `https://music.apple.com/cn/playlist/${trimmed}`,
    };
  }

  // 3. QQ Music (including short links like c6.y.qq.com/base/fcgi-bin/u?__=...)
  if (/qq\.com/i.test(candidate)) {
    const idMatch =
      candidate.match(/\/playlist\/(\d+)/i) ||
      candidate.match(/[?&](?:id|tid|dissid)=(\d+)/i) ||
      candidate.match(/\/(\d{6,15})(?:\.html)?(?:[?#]|$)/);
    if (idMatch) {
      return {
        platform: 'qq',
        playlistId: idMatch[1],
        normalizedUrl: `https://y.qq.com/n/ryqq/playlist/${idMatch[1]}`,
      };
    }
    return {
      platform: 'qq',
      playlistId: '',
      normalizedUrl: candidate,
    };
  }

  // 4. Kugou Music
  if (/kugou\.com/i.test(candidate)) {
    const gcidMatch = candidate.match(/(gcid_[a-zA-Z0-9]+)/i);
    if (gcidMatch) {
      return { platform: 'kugou', playlistId: gcidMatch[1], normalizedUrl: candidate };
    }
    const idMatch =
      candidate.match(/\/special\/single\/(\d+)/i) ||
      candidate.match(/\/plist\/list\/(\d+)/i) ||
      candidate.match(/[?&](?:specialid|listid|id)=(\d+)/i);
    if (idMatch) {
      return {
        platform: 'kugou',
        playlistId: idMatch[1],
        normalizedUrl: `https://www.kugou.com/yy/special/single/${idMatch[1]}.html`,
      };
    }
    return { platform: 'kugou', playlistId: '', normalizedUrl: candidate };
  }

  if (/^gcid_[a-zA-Z0-9]+$/i.test(trimmed)) {
    return {
      platform: 'kugou',
      playlistId: trimmed,
      normalizedUrl: `https://m.kugou.com/share/zlist.html?listid=${trimmed}`,
    };
  }

  // 5. Generic short URL (e.g. t.cn / b23 / unknown shortener) -> try redirect first
  if (/^https?:\/\//i.test(candidate)) {
    return {
      platform: hintPlatform ?? 'netease',
      playlistId: '',
      normalizedUrl: candidate,
    };
  }

  // 6. Direct numeric ID
  if (/^\d{5,15}$/.test(trimmed)) {
    const platform = hintPlatform ?? 'netease';
    if (platform === 'netease') {
      return {
        platform: 'netease',
        playlistId: trimmed,
        resourceType: 'playlist',
        normalizedUrl: `https://music.163.com/#/playlist?id=${trimmed}`,
      };
    }
    if (platform === 'apple') {
      return {
        platform: 'apple',
        playlistId: trimmed,
        resourceType: 'album',
        storefront: 'cn',
        normalizedUrl: `https://music.apple.com/cn/album/${trimmed}`,
      };
    }
    return {
      platform,
      playlistId: trimmed,
      normalizedUrl:
        platform === 'qq'
          ? `https://y.qq.com/n/ryqq/playlist/${trimmed}`
          : `https://www.kugou.com/yy/special/single/${trimmed}.html`,
    };
  }

  return null;
}

async function resolveShortRedirect(url: string): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      url,
      { method: 'GET', redirect: 'follow', headers: { 'User-Agent': UA_MOBILE } },
      10_000
    );
    if (res.url && res.url !== url) {
      const parsed = parsePlaylistReference(res.url);
      if (parsed?.playlistId) return res.url;
    }
    const html = await res.text().catch(() => '');
    if (html) {
      const metaRefresh = html.match(
        /<meta[^>]*http-equiv=["']refresh["'][^>]*content=["'][^"']*url=([^"'>\s]+)/i
      );
      if (metaRefresh?.[1]) return decodeHtmlEntities(metaRefresh[1]);
      const jsRedirect = html.match(
        /(?:window\.)?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']/i
      );
      if (jsRedirect?.[1]) return decodeHtmlEntities(jsRedirect[1]);
      const canonical = html.match(
        /<link[^>]*rel=["']canonical["'][^>]*href=["'](https?:\/\/[^"']+)["']/i
      );
      if (canonical?.[1]) return decodeHtmlEntities(canonical[1]);
      const embedded = html.match(
        /https?:\/\/(?:y\.music\.163\.com|music\.163\.com|y\.qq\.com|i\.y\.qq\.com|music\.apple\.com|www\.kugou\.com|m\.kugou\.com)\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/i
      );
      if (embedded?.[0]) return decodeHtmlEntities(embedded[0]);
      // QQ short page sometimes embeds disstid/tid directly in JSON script
      const qqTid = html.match(/["'](?:dissid|tid|playlistId)["']\s*:\s*["']?(\d{6,15})["']?/i);
      if (qqTid?.[1] && /qq\.com/i.test(url + res.url)) {
        return `https://y.qq.com/n/ryqq/playlist/${qqTid[1]}`;
      }
    }
    return res.url || url;
  } catch {
    return url;
  }
}

async function fetchMetingPlaylistFallback(
  server: 'netease' | 'tencent' | 'kugou',
  playlistId: string
): Promise<RawImportEntry[]> {
  const configured = localStore.getState().settings.mscdMetingBaseUrl || 'https://api.qijieya.cn/meting/';
  const bases = Array.from(
    new Set([
      configured.endsWith('/') ? configured : `${configured}/`,
      'https://api.qijieya.cn/meting/',
      'https://api.injahow.cn/meting/',
    ])
  );

  for (const base of bases) {
    try {
      const sep = base.includes('?') ? '&' : '?';
      const url = `${base}${sep}server=${encodeURIComponent(server)}&type=playlist&id=${encodeURIComponent(playlistId)}`;
      const res = await fetchWithTimeout(url, { headers: { 'User-Agent': UA_MOBILE } }, 9500);
      if (!res.ok) continue;
      const data = (await res.json()) as Array<{
        name?: string;
        title?: string;
        artist?: string;
        author?: string;
        pic?: string;
        url?: string;
      }>;
      if (!Array.isArray(data) || data.length === 0) continue;

      const entries: RawImportEntry[] = [];
      for (const item of data) {
        const title = (item.name || item.title || '').trim();
        if (!title) continue;
        const artist = (item.artist || item.author || '').trim() || 'Unknown Artist';
        let preMatched: TrackItem | undefined;
        // Extract NetEase or QQ song id from Meting url if present
        if (server === 'netease' && item.url) {
          const idM = item.url.match(/[?&]id=(\d+)/);
          if (idM?.[1]) {
            preMatched = {
              id: `builtin_mscd::${idM[1]}`,
              pluginId: 'builtin_mscd',
              externalId: idM[1],
              title,
              artist,
              durationMs: 0,
              coverUrl: upgradeHttps(item.pic),
              qualityTag: 'HQ',
            };
          }
        } else if (server === 'tencent' && item.url) {
          const idM = item.url.match(/[?&]id=([A-Za-z0-9]+)/);
          if (idM?.[1]) {
            preMatched = {
              id: `builtin_qq_vkeys::${idM[1]}`,
              pluginId: 'builtin_qq_vkeys',
              externalId: idM[1],
              title,
              artist,
              durationMs: 0,
              coverUrl: upgradeHttps(item.pic),
              qualityTag: 'HQ',
              extra: { mid: idM[1], source: 'qq_vkeys' },
            };
          }
        }
        entries.push({ title, artist, preMatched });
      }
      if (entries.length > 0) return entries;
    } catch {
      // try next Meting mirror
    }
  }
  return [];
}

/* ─── 1. NetEase Cloud Music ────────────────────────────────────────────── */
interface NeteaseSongItem {
  id?: number;
  name?: string;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string };
  dt?: number;
  duration?: number;
}

function mapNeteaseSong(s: NeteaseSongItem): RawImportEntry | null {
  const title = s.name?.trim();
  if (!title) return null;
  const artistList = s.ar ?? s.artists ?? [];
  const artist = artistList.map((a) => a.name?.trim()).filter(Boolean).join(' / ') || 'Unknown Artist';
  const albumObj = s.al ?? s.album;
  const album = albumObj?.name?.trim() || undefined;
  const durationMs = s.dt || s.duration || 0;
  const coverUrl = upgradeHttps(albumObj?.picUrl);
  const preMatched: TrackItem | undefined = s.id
    ? {
        id: `builtin_mscd::${s.id}`,
        pluginId: 'builtin_mscd',
        externalId: String(s.id),
        title,
        artist,
        album,
        durationMs,
        coverUrl,
        qualityTag: 'HQ',
      }
    : undefined;
  return { title, artist, album, durationMs, preMatched };
}

async function fetchNeteaseSongsByIds(ids: number[]): Promise<Map<number, RawImportEntry>> {
  const result = new Map<number, RawImportEntry>();
  // Support full large playlists without 300/500 cap (batched 200 IDs per request, 3 concurrent)
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) {
    chunks.push(ids.slice(i, i + 200));
  }
  let cIdx = 0;
  const runChunkWorker = async () => {
    while (cIdx < chunks.length) {
      const chunk = chunks[cIdx++];
      const payload = 'c=' + encodeURIComponent(JSON.stringify(chunk.map((id) => ({ id }))));
      try {
        const res = await fetchWithTimeout(
          'https://music.163.com/api/v3/song/detail',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: 'https://music.163.com/',
              Cookie: 'os=pc; appver=2.9.7',
            },
            body: payload,
          },
          10_500
        );
        if (!res.ok) continue;
        const data = (await res.json()) as { songs?: NeteaseSongItem[] };
        for (const song of data.songs ?? []) {
          if (!song.id) continue;
          const mapped = mapNeteaseSong(song);
          if (mapped) result.set(song.id, mapped);
        }
      } catch {
        // keep partial
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, () => runChunkWorker()));
  return result;
}

async function fetchNeteasePlaylist(
  playlistId: string,
  originUrl: string,
  resourceType: 'playlist' | 'album' | 'song' = 'playlist'
): Promise<ParsedPlaylistResult> {
  const headers = {
    Referer: 'https://music.163.com/',
    Cookie: 'os=pc; appver=2.9.7',
    'User-Agent': UA_WIN,
  };

  if (resourceType === 'album') {
    try {
      const res = await fetchWithTimeout(
        `https://music.163.com/api/v1/album/${encodeURIComponent(playlistId)}`,
        { headers },
        9500
      );
      const text = await res.text();
      if (!looksLikeAntiBotGate(text, res.status)) {
        const data = JSON.parse(text) as {
          album?: { name?: string; description?: string; picUrl?: string };
          songs?: NeteaseSongItem[];
        };
        const tracks = (data.songs ?? [])
          .map(mapNeteaseSong)
          .filter((t): t is RawImportEntry => Boolean(t));
        if (tracks.length > 0) {
          return {
            platform: 'netease',
            originId: playlistId,
            originUrl,
            name: data.album?.name || `网易云专辑 ${playlistId}`,
            description: data.album?.description,
            coverUrl: upgradeHttps(data.album?.picUrl),
            tracks,
          };
        }
      }
    } catch {
      // fall through
    }
    return {
      platform: 'netease',
      originId: playlistId,
      originUrl,
      name: `网易云专辑 ${playlistId}`,
      tracks: [],
      blockReason: '未读取到该网易云专辑曲目，请检查链接或改用「文本批量导入」。',
    };
  }

  // Try official NetEase detail endpoints + user's configured NetEase API proxy
  const customNeteaseBase = (
    localStore.getState().settings.mscdNeteaseBaseUrl || 'https://zm.wwoyun.cn/'
  ).replace(/\/+$/, '');

  const urls = [
    `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=1000`,
    `https://music.163.com/api/v3/playlist/detail?id=${encodeURIComponent(playlistId)}&n=1000`,
    `https://music.163.com/api/playlist/detail?id=${encodeURIComponent(playlistId)}`,
    `${customNeteaseBase}/playlist/detail?id=${encodeURIComponent(playlistId)}`,
  ];

  for (const apiUrl of urls) {
    try {
      const res = await fetchWithTimeout(apiUrl, { headers }, 9000);
      const text = await res.text();
      if (looksLikeAntiBotGate(text, res.status)) continue;
      const data = JSON.parse(text) as {
        playlist?: {
          name?: string;
          description?: string;
          coverImgUrl?: string;
          tracks?: NeteaseSongItem[];
          trackIds?: Array<{ id?: number }>;
        };
        result?: {
          name?: string;
          description?: string;
          coverImgUrl?: string;
          tracks?: NeteaseSongItem[];
        };
      };
      const pl = data.playlist ?? data.result;
      if (!pl) continue;

      const byId = new Map<number, RawImportEntry>();
      const direct: RawImportEntry[] = [];
      for (const s of pl.tracks ?? []) {
        const m = mapNeteaseSong(s);
        if (!m) continue;
        direct.push(m);
        if (s.id) byId.set(s.id, m);
      }

      const allIds = (data.playlist?.trackIds ?? [])
        .map((x) => x.id)
        .filter((id): id is number => typeof id === 'number' && id > 0);

      let finalTracks = direct;
      if (allIds.length > direct.length) {
        const missing = allIds.filter((id) => !byId.has(id));
        const hydrated = await fetchNeteaseSongsByIds(missing);
        const ordered: RawImportEntry[] = [];
        for (const id of allIds) {
          const item = byId.get(id) ?? hydrated.get(id);
          if (item) ordered.push(item);
        }
        if (ordered.length > finalTracks.length) finalTracks = ordered;
      }

      if (finalTracks.length > 0) {
        return {
          platform: 'netease',
          originId: playlistId,
          originUrl,
          name: pl.name?.trim() || `网易云歌单 ${playlistId}`,
          description: pl.description,
          coverUrl: upgradeHttps(pl.coverImgUrl),
          tracks: finalTracks,
        };
      }
    } catch {
      // next endpoint
    }
  }

  // Fallback 1: Meting API
  const metingTracks = await fetchMetingPlaylistFallback('netease', playlistId);
  if (metingTracks.length > 0) {
    return {
      platform: 'netease',
      originId: playlistId,
      originUrl,
      name: `网易云歌单 ${playlistId}`,
      tracks: metingTracks,
    };
  }

  // Fallback 2: NetEase public HTML SSR
  try {
    const htmlRes = await fetchWithTimeout(
      `https://music.163.com/playlist?id=${encodeURIComponent(playlistId)}`,
      { headers },
      9500
    );
    const html = await htmlRes.text();
    if (!looksLikeAntiBotGate(html, htmlRes.status)) {
      const ulMatch = html.match(/<ul[^>]*class=["'][^"']*f-hide[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
      const songIds: number[] = [];
      const fallbackTitles: RawImportEntry[] = [];
      if (ulMatch?.[1]) {
        const aRe = /<a[^>]*href=["']\/song\?id=(\d+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let m: RegExpExecArray | null;
        while ((m = aRe.exec(ulMatch[1])) !== null) {
          const idNum = Number(m[1]);
          const title = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '').trim());
          if (idNum > 0) songIds.push(idNum);
          if (title) fallbackTitles.push({ title, artist: 'Unknown Artist' });
        }
      }
      if (songIds.length > 0) {
        const hydrated = await fetchNeteaseSongsByIds(songIds);
        const tracks: RawImportEntry[] = [];
        for (let i = 0; i < songIds.length; i++) {
          const found = hydrated.get(songIds[i]) ?? fallbackTitles[i];
          if (found) tracks.push(found);
        }
        if (tracks.length > 0) {
          const titleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
          const imgMatch = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
          return {
            platform: 'netease',
            originId: playlistId,
            originUrl,
            name: titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1].trim()) : `网易云歌单 ${playlistId}`,
            coverUrl: upgradeHttps(imgMatch?.[1]),
            tracks,
          };
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    platform: 'netease',
    originId: playlistId,
    originUrl,
    name: `网易云歌单 ${playlistId}`,
    tracks: [],
    blockReason: '未读取到网易云公开曲目（可能为私密歌单、已删除或接口受限），请确认歌单公开或改用「文本批量导入」。',
  };
}

/* ─── 2. QQ Music (Full Paginated >300-Song Import) ────────────────────── */
interface QQRawSongItem {
  // Legacy format (new_format=0)
  songmid?: string;
  songid?: number | string;
  songname?: string;
  albumname?: string;
  albummid?: string;
  // Modern format (musicu.fcg & new_format=1)
  id?: number | string;
  mid?: string;
  name?: string;
  title?: string;
  album?: { name?: string; mid?: string; pmid?: string };
  singer?: Array<{ name?: string; title?: string }>;
  interval?: number;
}

function mapQQSongToEntry(s: QQRawSongItem): { key: string; entry: RawImportEntry } | null {
  const rawTitle = (s.name || s.songname || s.title || '').trim();
  if (!rawTitle) return null;
  const title = decodeHtmlEntities(rawTitle);
  const artistRaw = (s.singer ?? [])
    .map((sg) => sg.name || sg.title)
    .filter(Boolean)
    .join(' / ');
  const artist = decodeHtmlEntities(artistRaw || 'Unknown Artist');
  const albumRaw = (s.album?.name || s.albumname || '').trim();
  const album = albumRaw ? decodeHtmlEntities(albumRaw) : undefined;
  const mid = String(s.mid || s.songmid || s.id || s.songid || '').trim();
  const albumMid = String(s.album?.pmid || s.album?.mid || s.albummid || '').trim();
  const cover = albumMid
    ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`
    : undefined;
  const durationMs = s.interval && s.interval > 0 ? Math.round(s.interval * 1000) : 0;

  const preMatched: TrackItem | undefined = mid
    ? {
        id: `builtin_qq_vkeys::${mid}`,
        pluginId: 'builtin_qq_vkeys',
        externalId: mid,
        title,
        artist,
        album,
        durationMs,
        coverUrl: cover,
        qualityTag: 'HQ',
        extra: { mid, numericId: s.id ?? s.songid, source: 'qq_vkeys' },
      }
    : undefined;

  const key = mid || `${title.toLowerCase()}::${artist.toLowerCase()}`;
  return {
    key,
    entry: { title, artist, album, durationMs, preMatched },
  };
}

async function fetchQQPlaylistViaMusicu(
  playlistId: string,
  originUrl: string
): Promise<ParsedPlaylistResult | null> {
  const disstid = Number(playlistId);
  if (!Number.isSafeInteger(disstid) || disstid <= 0) return null;

  const PAGE_SIZE = 300;
  const MAX_SONGS = 5000;
  const headers = {
    Referer: 'https://y.qq.com/',
    Origin: 'https://y.qq.com',
    'User-Agent': UA_WIN,
    'Content-Type': 'application/json',
  };

  const fetchPage = async (begin: number, withMeta: boolean) => {
    const payload = {
      req_0: {
        module: 'music.srfDissInfo.aiDissInfo',
        method: 'uniform_get_Dissinfo',
        param: {
          disstid,
          enc_host_uin: '',
          tag: 1,
          userinfo: withMeta ? 1 : 0,
          song_begin: begin,
          song_num: PAGE_SIZE,
          onlysonglist: withMeta ? 0 : 1,
        },
      },
      comm: { g_tk: 5381, uin: 0, format: 'json', ct: 24, cv: 0 },
    };
    const res = await fetchWithTimeout(
      'https://u.y.qq.com/cgi-bin/musicu.fcg',
      { method: 'POST', headers, body: JSON.stringify(payload) },
      10_000
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      req_0?: {
        code?: number;
        data?: {
          total_song_num?: number;
          dirinfo?: { title?: string; desc?: string; picurl?: string };
          songlist?: QQRawSongItem[];
        };
      };
    };
    return json.req_0?.data ?? null;
  };

  try {
    const first = await fetchPage(0, true);
    const firstSongs = first?.songlist ?? [];
    if (!first || firstSongs.length === 0) return null;

    const totalNum = Math.min(
      Math.max(Number(first.total_song_num || 0), firstSongs.length),
      MAX_SONGS
    );

    const pageResults: QQRawSongItem[][] = [firstSongs];
    if (totalNum > firstSongs.length && firstSongs.length > 0) {
      const step = firstSongs.length >= PAGE_SIZE ? PAGE_SIZE : firstSongs.length;
      const begins: number[] = [];
      for (let b = firstSongs.length; b < totalNum; b += step) {
        begins.push(b);
      }

      // Controlled concurrency = 2 to stay fast (~1.5s for 1500+ songs) without hitting QQ rate limits
      const extraPages: Array<QQRawSongItem[]> = new Array(begins.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < begins.length) {
          const idx = cursor++;
          try {
            const pageData = await fetchPage(begins[idx], false);
            extraPages[idx] = pageData?.songlist ?? [];
          } catch {
            extraPages[idx] = [];
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(2, begins.length) }, () => worker()));
      for (const p of extraPages) {
        if (p && p.length > 0) pageResults.push(p);
      }
    }

    const seen = new Set<string>();
    const tracks: RawImportEntry[] = [];
    for (const chunk of pageResults) {
      for (const rawSong of chunk) {
        const mapped = mapQQSongToEntry(rawSong);
        if (!mapped || seen.has(mapped.key)) continue;
        seen.add(mapped.key);
        tracks.push(mapped.entry);
      }
    }

    if (tracks.length === 0) return null;
    const rawName = first.dirinfo?.title?.trim();
    const rawDesc = first.dirinfo?.desc?.trim();
    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: rawName ? decodeHtmlEntities(rawName) : `QQ 歌单 ${playlistId}`,
      description: rawDesc ? decodeHtmlEntities(rawDesc) : undefined,
      coverUrl: upgradeHttps(first.dirinfo?.picurl),
      tracks,
    };
  } catch {
    return null;
  }
}

async function fetchQQPlaylist(
  playlistId: string,
  originUrl: string
): Promise<ParsedPlaylistResult> {
  // 1. Primary: Official musicu.fcg uniform_get_Dissinfo with full 300/page pagination (breaks 300-song cap!)
  const musicuResult = await fetchQQPlaylistViaMusicu(playlistId, originUrl);
  if (musicuResult && musicuResult.tracks.length > 0) {
    return musicuResult;
  }

  // 2. Fallback: Legacy fcg_ucc_getcdinfo_byids_cp with new_format=1 + automatic song_begin/song_num pagination
  const qqBaseUrls = [
    `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(playlistId)}&format=json`,
    `https://i.y.qq.com/qzone-music/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(playlistId)}&format=json`,
  ];

  const parseCdResponse = (text: string) => {
    const jsonText = text.replace(/^[a-zA-Z0-9_]+\(/, '').replace(/\);?\s*$/, '');
    const data = JSON.parse(jsonText) as {
      cdlist?: Array<{
        dissname?: string;
        desc?: string;
        logo?: string;
        total_song_num?: number;
        songnum?: number;
        songlist?: QQRawSongItem[];
      }>;
    };
    return data.cdlist?.[0] ?? null;
  };

  for (const baseUrl of qqBaseUrls) {
    try {
      const res = await fetchWithTimeout(
        baseUrl,
        { headers: { Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com', 'User-Agent': UA_WIN } },
        11_000
      );
      const text = await res.text();
      if (looksLikeAntiBotGate(text, res.status)) continue;

      const cd = parseCdResponse(text);
      if (!cd?.songlist?.length) continue;

      const allRaw: QQRawSongItem[] = [...cd.songlist];
      const expectedTotal = Math.min(Number(cd.total_song_num || cd.songnum || allRaw.length), 5000);

      // If server truncated first response (e.g. at 300), paginate remaining slices cleanly
      if (allRaw.length < expectedTotal) {
        let begin = allRaw.length;
        const pageSize = 300;
        let guard = 0;
        while (begin < expectedTotal && guard < 18) {
          guard++;
          try {
            const pageRes = await fetchWithTimeout(
              `${baseUrl}&song_begin=${begin}&song_num=${pageSize}`,
              { headers: { Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com', 'User-Agent': UA_WIN } },
              10_000
            );
            const pageText = await pageRes.text();
            if (looksLikeAntiBotGate(pageText, pageRes.status)) break;
            const pageCd = parseCdResponse(pageText);
            const batch = pageCd?.songlist ?? [];
            if (batch.length === 0) break;
            allRaw.push(...batch);
            begin += batch.length;
            if (batch.length < pageSize) break;
          } catch {
            break;
          }
        }
      }

      const seen = new Set<string>();
      const tracks: RawImportEntry[] = [];
      for (const rawSong of allRaw) {
        const mapped = mapQQSongToEntry(rawSong);
        if (!mapped || seen.has(mapped.key)) continue;
        seen.add(mapped.key);
        tracks.push(mapped.entry);
      }

      if (tracks.length > 0) {
        return {
          platform: 'qq',
          originId: playlistId,
          originUrl,
          name: cd.dissname ? decodeHtmlEntities(cd.dissname) : `QQ 歌单 ${playlistId}`,
          description: cd.desc ? decodeHtmlEntities(cd.desc) : undefined,
          coverUrl: upgradeHttps(cd.logo),
          tracks,
        };
      }
    } catch {
      // try next endpoint
    }
  }

  // 3. Fallback: Meting QQ playlist
  const metingTracks = await fetchMetingPlaylistFallback('tencent', playlistId);
  if (metingTracks.length > 0) {
    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: `QQ 歌单 ${playlistId}`,
      tracks: metingTracks,
    };
  }

  return {
    platform: 'qq',
    originId: playlistId,
    originUrl,
    name: `QQ 歌单 ${playlistId}`,
    tracks: [],
    blockReason: '未读取到 QQ 音乐公开曲目（可能为私密歌单或接口风控），请确认歌单公开或改用「文本批量导入」。',
  };
}

/* ─── 3. Apple Music ────────────────────────────────────────────────────── */
function parseAppleMusicHtml(html: string, fallbackName: string) {
  let name = fallbackName;
  let description: string | undefined;
  let coverUrl: string | undefined;
  const tracks: RawImportEntry[] = [];

  const ssrMatch = html.match(/<script[^>]*id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i);
  if (ssrMatch?.[1]) {
    try {
      const ssr = JSON.parse(ssrMatch[1]) as unknown;
      let headerArtist = '';
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const it of node) walk(it);
          return;
        }
        const obj = node as Record<string, unknown>;
        if (
          (obj.itemKind === 'containerDetailHeaderLockup' ||
            obj.itemKind === 'albumHeaderLockup' ||
            obj.itemKind === 'musicDetailHeaderLockup') &&
          Array.isArray(obj.items) &&
          obj.items[0]
        ) {
          const h = obj.items[0] as Record<string, unknown>;
          if (typeof h.title === 'string' && h.title.trim()) name = h.title.trim();
          if (Array.isArray(h.subtitleLinks) && !headerArtist) {
            headerArtist = h.subtitleLinks
              .map((l) => (l as Record<string, unknown>)?.title)
              .filter(Boolean)
              .join(' / ');
          }
          const tpl = ((h.artwork as Record<string, unknown>)?.dictionary as Record<string, unknown>)?.url;
          if (typeof tpl === 'string' && tpl.includes('{w}')) {
            coverUrl = tpl.replace('{w}', '600').replace('{h}', '600').replace('{f}', 'jpg');
          }
        }
        if (obj.itemKind === 'trackLockup' && Array.isArray(obj.items)) {
          for (const rawItem of obj.items) {
            const item = rawItem as Record<string, unknown>;
            const title = typeof item.title === 'string' ? item.title.trim() : '';
            if (!title) continue;
            const artistFromLinks = Array.isArray(item.subtitleLinks)
              ? item.subtitleLinks.map((l) => (l as Record<string, unknown>)?.title).filter(Boolean).join(' / ')
              : '';
            const artist =
              (typeof item.artistName === 'string' && item.artistName.trim()) ||
              artistFromLinks ||
              headerArtist ||
              'Unknown Artist';
            const durationMs =
              typeof item.duration === 'number' && item.duration > 0 ? item.duration : undefined;
            tracks.push({ title, artist, durationMs });
          }
        }
        for (const v of Object.values(obj)) walk(v);
      };
      walk(ssr);
    } catch {
      // fallback to JSON-LD
    }
  }

  if (tracks.length === 0) {
    const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m: RegExpExecArray | null;
    while ((m = ldRe.exec(html)) !== null) {
      try {
        const ld = JSON.parse(m[1]) as {
          name?: string;
          image?: string;
          byArtist?: { name?: string } | Array<{ name?: string }>;
          track?: Array<{
            name?: string;
            duration?: string;
            byArtist?: { name?: string } | Array<{ name?: string }>;
          }>;
        };
        if (ld.name && name === fallbackName) name = decodeHtmlEntities(ld.name.trim());
        if (ld.image && !coverUrl) coverUrl = ld.image;
        const defArtist = Array.isArray(ld.byArtist)
          ? ld.byArtist.map((a) => a.name).filter(Boolean).join(' / ')
          : ld.byArtist?.name || '';
        if (Array.isArray(ld.track) && ld.track.length > 0) {
          for (const t of ld.track) {
            const title = t.name ? decodeHtmlEntities(t.name.trim()) : '';
            if (!title) continue;
            const artist = Array.isArray(t.byArtist)
              ? t.byArtist.map((a) => a.name).filter(Boolean).join(' / ')
              : t.byArtist?.name || defArtist || 'Unknown Artist';
            tracks.push({
              title,
              artist: decodeHtmlEntities(artist),
              durationMs: parseIsoDurationMs(t.duration),
            });
          }
          break;
        }
      } catch {
        // ignore
      }
    }
  }

  return { name, description, coverUrl, tracks };
}

async function fetchApplePlaylist(ref: ParsedRef): Promise<ParsedPlaylistResult> {
  const storefront = ref.storefront || 'cn';
  const fallbackName = `Apple Music ${ref.playlistId}`;

  const urls = [ref.normalizedUrl];
  if (storefront === 'cn' && ref.normalizedUrl.includes('/cn/')) {
    urls.push(ref.normalizedUrl.replace('/cn/', '/us/'));
  }

  for (const targetUrl of urls) {
    try {
      const res = await fetchWithTimeout(
        targetUrl,
        {
          headers: {
            'User-Agent': UA_WIN,
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        },
        16_000
      );
      const html = await res.text();
      if (!looksLikeAntiBotGate(html, res.status)) {
        const parsed = parseAppleMusicHtml(html, fallbackName);
        if (parsed.tracks.length > 0) {
          return {
            platform: 'apple',
            originId: ref.playlistId,
            originUrl: ref.normalizedUrl,
            ...parsed,
          };
        }
      }
    } catch {
      // try next
    }
  }

  // Fallback for numeric album/song IDs via iTunes Lookup API
  if (/^\d+$/.test(ref.playlistId)) {
    try {
      const res = await fetchWithTimeout(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(ref.playlistId)}&entity=song&country=${encodeURIComponent(storefront)}`,
        {},
        9000
      );
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{
            wrapperType?: string;
            collectionName?: string;
            trackName?: string;
            artistName?: string;
            artworkUrl100?: string;
            trackTimeMillis?: number;
          }>;
        };
        const songs = (data.results ?? []).filter((r) => r.wrapperType === 'track' && r.trackName);
        if (songs.length > 0) {
          const col = (data.results ?? []).find((r) => r.wrapperType === 'collection');
          const cov = (col?.artworkUrl100 ?? songs[0].artworkUrl100)?.replace('100x100bb', '600x600bb');
          return {
            platform: 'apple',
            originId: ref.playlistId,
            originUrl: ref.normalizedUrl,
            name: col?.collectionName || songs[0].collectionName || fallbackName,
            coverUrl: cov,
            tracks: songs.map((s) => ({
              title: s.trackName!.trim(),
              artist: s.artistName?.trim() || 'Unknown Artist',
              album: s.collectionName,
              durationMs: s.trackTimeMillis,
            })),
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    platform: 'apple',
    originId: ref.playlistId,
    originUrl: ref.normalizedUrl,
    name: fallbackName,
    tracks: [],
    blockReason: '未能从 Apple Music 读取到公开曲目（请确认歌单已公开且网络可访问 music.apple.com）。',
  };
}

/* ─── 4. Kugou Music ────────────────────────────────────────────────────── */
async function fetchKugouPlaylist(
  playlistId: string,
  originUrl: string
): Promise<ParsedPlaylistResult> {
  try {
    const res = await fetchWithTimeout(
      `https://m.kugou.com/plist/list/${encodeURIComponent(playlistId)}?json=true`,
      { headers: { Referer: 'https://m.kugou.com/', 'User-Agent': UA_MOBILE } },
      9500
    );
    const text = await res.text();
    if (!looksLikeAntiBotGate(text, res.status)) {
      const data = JSON.parse(text) as {
        info?: { list?: { specialname?: string; intro?: string; imgurl?: string } };
        list?: { list?: { info?: Array<{ filename?: string; duration?: number; remark?: string }> } };
      };
      const rawList = data.list?.list?.info ?? [];
      const tracks: RawImportEntry[] = rawList
        .filter((it) => Boolean(it.filename))
        .map((it) => {
          const parts = it.filename!.split(/\s*-\s*/);
          return {
            artist: parts.length >= 2 ? parts[0].trim() : 'Unknown Artist',
            title: parts.length >= 2 ? parts.slice(1).join(' - ').trim() : it.filename!.trim(),
            album: it.remark || undefined,
            durationMs: it.duration ? it.duration * 1000 : undefined,
          };
        });
      if (tracks.length > 0) {
        return {
          platform: 'kugou',
          originId: playlistId,
          originUrl,
          name: data.info?.list?.specialname || `酷狗歌单 ${playlistId}`,
          description: data.info?.list?.intro,
          coverUrl: upgradeHttps(data.info?.list?.imgurl?.replace('{size}', '400')),
          tracks,
        };
      }
    }
  } catch {
    // fallback
  }

  const metingTracks = await fetchMetingPlaylistFallback('kugou', playlistId);
  if (metingTracks.length > 0) {
    return {
      platform: 'kugou',
      originId: playlistId,
      originUrl,
      name: `酷狗歌单 ${playlistId}`,
      tracks: metingTracks,
    };
  }

  return {
    platform: 'kugou',
    originId: playlistId,
    originUrl,
    name: `酷狗歌单 ${playlistId}`,
    tracks: [],
    blockReason: '未能从酷狗公开接口读取到曲目列表，请改用「文本批量导入」。',
  };
}

/* ─── Unified Entry + Concurrent Cross-Source Matching ──────────────────── */
export async function importExternalPlaylistFull(
  input: {
    mode: 'url' | 'text';
    urlOrId?: string;
    textContent?: string;
    textFormat?: 'title-artist' | 'artist-title';
    playlistName?: string;
    platformHint?: ExternalImportPlatform;
  },
  searchFn: (query: string, opts?: { limit?: number }) => Promise<TrackItem[]>
): Promise<UserPlaylist> {
  let platform: PlaylistOriginPlatform = 'local';
  let originId: string | undefined;
  let originUrl: string | undefined;
  let name = input.playlistName?.trim() || '导入歌单';
  let description: string | undefined;
  let coverUrl: string | undefined;
  let rawEntries: RawImportEntry[] = [];

  if (input.mode === 'text') {
    const lines = (input.textContent || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      const cleaned = line.replace(/^\d+[.)、\s]+/, '').trim();
      const parts = cleaned.split(/\s*[-–—]\s*/);
      if (parts.length >= 2) {
        if (input.textFormat === 'artist-title') {
          rawEntries.push({ artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() });
        } else {
          rawEntries.push({ title: parts[0].trim(), artist: parts.slice(1).join(' - ').trim() });
        }
      } else if (cleaned) {
        rawEntries.push({ title: cleaned, artist: '' });
      }
    }
    if (rawEntries.length === 0) {
      throw new Error('请输入至少一行曲目（例如：晴天 - 周杰伦）');
    }
  } else {
    let ref = parsePlaylistReference(input.urlOrId || '', input.platformHint);
    if (!ref) {
      throw new Error(
        '无法识别该歌单链接或 ID，支持网易云 / QQ 音乐 / Apple Music / 酷狗歌单链接、分享文案或数字 ID'
      );
    }

    if (!ref.playlistId && /^https?:\/\//i.test(ref.normalizedUrl)) {
      const resolvedUrl = await resolveShortRedirect(ref.normalizedUrl);
      const resolvedRef = parsePlaylistReference(resolvedUrl, ref.platform);
      if (resolvedRef?.playlistId) {
        ref = resolvedRef;
      }
    }

    if (!ref.playlistId) {
      throw new Error('未能从该短链中解析出歌单 ID，请尝试复制浏览器完整歌单链接或直接输入歌单 ID');
    }

    let fetched: ParsedPlaylistResult;
    switch (ref.platform) {
      case 'netease':
        fetched = await fetchNeteasePlaylist(ref.playlistId, ref.normalizedUrl, ref.resourceType);
        break;
      case 'qq':
        fetched = await fetchQQPlaylist(ref.playlistId, ref.normalizedUrl);
        break;
      case 'apple':
        fetched = await fetchApplePlaylist(ref);
        break;
      case 'kugou':
        fetched = await fetchKugouPlaylist(ref.playlistId, ref.normalizedUrl);
        break;
    }

    if (fetched.tracks.length === 0) {
      throw new Error(fetched.blockReason || '未读取到任何公开曲目，请检查歌单权限或改用文本批量导入');
    }

    platform = fetched.platform;
    originId = fetched.originId;
    originUrl = fetched.originUrl;
    if (!input.playlistName?.trim() && fetched.name) name = fetched.name;
    description = fetched.description;
    coverUrl = fetched.coverUrl;
    rawEntries = fetched.tracks;
  }

  // Full playlist import with NO 300-song truncation:
  // - All preMatched tracks (NetEase / QQ / Kugou) are preserved instantly at full count (1000s+)
  // - For non-preMatched entries (Apple Music / text paste), eagerly match the first 120 tracks
  //   concurrently and preserve ALL remaining entries intact for instant on-play auto-matching!
  const items: PlaylistTrackRow[] = new Array(rawEntries.length);
  const nowBase = Date.now();
  const EAGER_SEARCH_LIMIT = 120;
  const eagerIndices: number[] = [];

  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    if (entry.preMatched) {
      items[i] = {
        rowId: `row_${nowBase}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        rawTitle: entry.title,
        rawArtist: entry.artist || 'Unknown Artist',
        rawDurationMs: entry.durationMs ?? entry.preMatched.durationMs ?? 0,
        matchStatus: 'matched',
        track: entry.preMatched,
      };
    } else if (eagerIndices.length < EAGER_SEARCH_LIMIT) {
      eagerIndices.push(i);
    } else {
      // Preserve full track metadata for lazy on-play auto-resolution
      items[i] = {
        rowId: `row_${nowBase}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        rawTitle: entry.title,
        rawArtist: entry.artist || 'Unknown Artist',
        rawDurationMs: entry.durationMs ?? 0,
        matchStatus: 'unmatched',
        track: null,
      };
    }
  }

  const CONCURRENCY = 8;
  let cursor = 0;

  const worker = async () => {
    while (cursor < eagerIndices.length) {
      const i = eagerIndices[cursor++];
      const entry = rawEntries[i];
      const kw = `${entry.title} ${entry.artist === 'Unknown Artist' ? '' : entry.artist}`.trim();
      const hits = await searchFn(kw, { limit: 4 }).catch(() => []);
      const matched = hits[0] ?? null;
      items[i] = {
        rowId: `row_${nowBase}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        rawTitle: entry.title,
        rawArtist: entry.artist || 'Unknown Artist',
        rawDurationMs: entry.durationMs ?? matched?.durationMs ?? 0,
        matchStatus: matched ? 'matched' : 'unmatched',
        track: matched,
      };
    }
  };

  if (eagerIndices.length > 0) {
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, eagerIndices.length) }, () => worker())
    );
  }

  const now = Date.now();
  const playlist: UserPlaylist = {
    id: `pl_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    description,
    coverUrl: coverUrl || items.find((r) => r.track?.coverUrl)?.track?.coverUrl,
    originPlatform: platform,
    originId,
    originUrl,
    createdAt: now,
    updatedAt: now,
    items,
  };

  const current = localStore.getState().playlists;
  localStore.setPlaylists([playlist, ...current]);
  return playlist;
}
