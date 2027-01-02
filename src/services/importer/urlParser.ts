import { PlaylistOriginPlatform, TrackMeta } from '@/types';
import { withTimeout } from '@/plugins/runtime';

export type ExternalImportPlatform = Exclude<PlaylistOriginPlatform, 'local'>;

export interface ParsedPlaylistReference {
  platform: ExternalImportPlatform;
  playlistId: string;
  normalizedUrl: string;
  resourceType?: 'playlist' | 'album' | 'song';
  storefront?: string;
}

export interface RawImportTrack {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  preMatched?: TrackMeta;
}

export interface ImportedPlaylistMetadata {
  platform: ExternalImportPlatform;
  originId: string;
  originUrl: string;
  name: string;
  description?: string;
  coverUrl?: string;
  tracks: RawImportTrack[];
  blockedByPlatform?: boolean;
  blockReason?: string;
}

export function formatOriginPlatformLabel(
  platform: PlaylistOriginPlatform | undefined,
  variant: 'short' | 'import' = 'import'
): string {
  switch (platform) {
    case 'netease':
      return variant === 'short' ? '网易云音乐' : '网易云导入';
    case 'apple':
      return variant === 'short' ? 'Apple Music' : 'Apple Music 导入';
    case 'qq':
      return variant === 'short' ? 'QQ音乐' : 'QQ音乐导入';
    case 'kugou':
      return variant === 'short' ? '酷狗' : '酷狗导入';
    default:
      return variant === 'short' ? '本地自建' : '本地歌单';
  }
}

function upgradeHttps(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url.replace(/^http:\/\//i, 'https://');
}

function cleanExtractedUrl(raw: string): string {
  return raw.replace(/[),.;!?。，！？）】》"'`]+$/g, '');
}

/**
 * Extracts NetEase Cloud Music, Apple Music, QQ Music, or Kugou Music
 * playlist / album identifier from share links, share text snippets, or direct IDs.
 */
export function parsePlaylistReference(
  input: string,
  hintPlatform?: ExternalImportPlatform
): ParsedPlaylistReference | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Extract first URL if the user pasted a full share message ("分享歌单 xxx https://...")
  // Restrict to RFC 3986 ASCII URL chars so adjacent Chinese text like "（来自@网易云音乐）" is never swallowed.
  const urlMatch = trimmed.match(/https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/i);
  const candidate = urlMatch ? cleanExtractedUrl(urlMatch[0]) : trimmed;

  // 1. NetEase Cloud Music URL patterns (desktop /#/playlist, mobile y.music.163.com, short 163cn.tv)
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

    // Short link (e.g. http://163cn.tv/xxxxxx)
    return {
      platform: 'netease',
      playlistId: '',
      resourceType: 'playlist',
      normalizedUrl: candidate,
    };
  }

  // 2. Apple Music URL patterns (music.apple.com / itunes.apple.com)
  if (/(?:music|itunes)\.apple\.com/i.test(candidate)) {
    const sfMatch = candidate.match(/apple\.com\/([a-z]{2})\//i);
    const storefront = (sfMatch?.[1] || 'cn').toLowerCase();

    // Playlist: /<sf>/playlist/<slug>/pl.xxx or /<sf>/playlist/pl.u-xxx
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

    // Single song: /<sf>/song/<slug>/<id>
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

    // Album (optionally with ?i=<trackId>): /<sf>/album/<slug>/<id>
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

  // 3. Direct Apple Music playlist ID (pl.xxxx or pl.u-xxxx)
  if (/^pl\.[a-zA-Z0-9._-]{6,}$/i.test(trimmed)) {
    return {
      platform: 'apple',
      playlistId: trimmed,
      resourceType: 'playlist',
      storefront: 'cn',
      normalizedUrl: `https://music.apple.com/cn/playlist/${trimmed}`,
    };
  }

  // 4. QQ Music URL patterns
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

  // 5. Kugou Music URL patterns
  if (/kugou\.com/i.test(candidate)) {
    const gcidMatch = candidate.match(/(gcid_[a-zA-Z0-9]+)/i);
    if (gcidMatch) {
      return {
        platform: 'kugou',
        playlistId: gcidMatch[1],
        normalizedUrl: candidate,
      };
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
    return {
      platform: 'kugou',
      playlistId: '',
      normalizedUrl: candidate,
    };
  }

  // 6. Direct Kugou gcid string
  if (/^gcid_[a-zA-Z0-9]+$/i.test(trimmed)) {
    return {
      platform: 'kugou',
      playlistId: trimmed,
      normalizedUrl: `https://m.kugou.com/share/zlist.html?listid=${trimmed}`,
    };
  }

  // 7. Direct numeric playlist ID with platform hint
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

function looksLikeAntiBotGate(body: string, status: number): boolean {
  if (status === 403 || status === 429) return true;
  const trimmed = body.trim();
  // Never false-positive on valid JSON payloads (e.g. a track titled "Captcha")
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
  const hours = Number(m[1] || 0);
  const mins = Number(m[2] || 0);
  const secs = Number(m[3] || 0);
  const totalMs = Math.round((hours * 3600 + mins * 60 + secs) * 1000);
  return totalMs > 0 ? totalMs : undefined;
}

async function resolveShortRedirect(url: string): Promise<string> {
  try {
    const res = await withTimeout(
      fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
        },
      }),
      9000,
      'Resolve redirect'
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
        /https?:\/\/(?:y\.music\.163\.com|music\.163\.com|y\.qq\.com|i\.y\.qq\.com|music\.apple\.com|www\.kugou\.com|m\.kugou\.com)\/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/i
      );
      if (embedded?.[0]) return decodeHtmlEntities(embedded[0]);
    }
    return res.url || url;
  } catch {
    return url;
  }
}

async function fetchMetingPlaylistFallback(
  server: 'netease' | 'tencent' | 'kugou',
  playlistId: string
): Promise<RawImportTrack[]> {
  try {
    const url =
      `https://api.qijieya.cn/meting/?server=${encodeURIComponent(server)}` +
      `&type=playlist&id=${encodeURIComponent(playlistId)}`;
    const res = await withTimeout(
      fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36',
        },
      }),
      9000,
      `Fetch Meting ${server} playlist`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      name?: string;
      title?: string;
      artist?: string;
      author?: string;
    }>;
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => {
        const title = (item.name || item.title || '').trim();
        if (!title) return null;
        const artist = (item.artist || item.author || '').trim() || 'Unknown Artist';
        return { title, artist } as RawImportTrack;
      })
      .filter((t): t is RawImportTrack => Boolean(t));
  } catch {
    return [];
  }
}

/* ============================================================================
 * 1. NetEase Cloud Music (网易云音乐) Parser — Playlists & Albums
 * ========================================================================== */

interface NeteaseSongItem {
  id?: number;
  name?: string;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  al?: { name?: string };
  album?: { name?: string };
  dt?: number;
  duration?: number;
}

function mapNeteaseSong(s: NeteaseSongItem): RawImportTrack | null {
  const title = s.name?.trim();
  if (!title) return null;
  const artistList = s.ar ?? s.artists ?? [];
  const artist =
    artistList
      .map((a) => a.name?.trim())
      .filter(Boolean)
      .join(' / ') || 'Unknown Artist';
  const album = s.al?.name?.trim() || s.album?.name?.trim() || undefined;
  const durationMs = s.dt || s.duration || undefined;
  return { title, artist, album, durationMs };
}

async function fetchNeteaseSongsByIds(ids: number[]): Promise<Map<number, RawImportTrack>> {
  const result = new Map<number, RawImportTrack>();
  const CHUNK_SIZE = 200;
  const capped = ids.slice(0, 500);

  for (let i = 0; i < capped.length; i += CHUNK_SIZE) {
    const chunk = capped.slice(i, i + CHUNK_SIZE);
    const payload = 'c=' + encodeURIComponent(JSON.stringify(chunk.map((id) => ({ id }))));
    try {
      const res = await withTimeout(
        fetch('https://music.163.com/api/v3/song/detail', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: 'https://music.163.com/',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
          },
          body: payload,
        }),
        9000,
        'Fetch NetEase song batch'
      );
      if (!res.ok) continue;
      const data = (await res.json()) as { songs?: NeteaseSongItem[] };
      for (const song of data.songs ?? []) {
        if (!song.id) continue;
        const mapped = mapNeteaseSong(song);
        if (mapped) result.set(song.id, mapped);
      }
    } catch {
      // Keep partial tracks if one chunk fails
    }
  }
  return result;
}

async function fetchNeteasePlaylistMetadata(
  playlistId: string,
  originUrl: string,
  resourceType: 'playlist' | 'album' | 'song' = 'playlist'
): Promise<ImportedPlaylistMetadata> {
  const headers = {
    Referer: 'https://music.163.com/',
    Cookie: 'os=pc; appver=2.9.7',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
  };

  if (resourceType === 'album') {
    const res = await withTimeout(
      fetch(`https://music.163.com/api/v1/album/${encodeURIComponent(playlistId)}`, {
        headers,
      }),
      9000,
      'Fetch NetEase album'
    );
    const text = await res.text();
    if (looksLikeAntiBotGate(text, res.status)) {
      return {
        platform: 'netease',
        originId: playlistId,
        originUrl,
        name: `网易云专辑 ${playlistId}`,
        tracks: [],
        blockedByPlatform: true,
        blockReason: '网易云接口暂时受限，请稍后重试或改用「文本批量导入」。',
      };
    }
    try {
      const data = JSON.parse(text) as {
        album?: { name?: string; description?: string; picUrl?: string };
        songs?: NeteaseSongItem[];
      };
      const tracks = (data.songs ?? [])
        .map(mapNeteaseSong)
        .filter((t): t is RawImportTrack => Boolean(t));
      if (tracks.length === 0) {
        return {
          platform: 'netease',
          originId: playlistId,
          originUrl,
          name: data.album?.name || `网易云专辑 ${playlistId}`,
          tracks: [],
          blockedByPlatform: true,
          blockReason: '未读取到该网易云专辑曲目，请检查链接是否有效。',
        };
      }
      return {
        platform: 'netease',
        originId: playlistId,
        originUrl,
        name: data.album?.name || `网易云专辑 ${playlistId}`,
        description: data.album?.description || undefined,
        coverUrl: upgradeHttps(data.album?.picUrl),
        tracks,
      };
    } catch {
      return {
        platform: 'netease',
        originId: playlistId,
        originUrl,
        name: `网易云专辑 ${playlistId}`,
        tracks: [],
        blockedByPlatform: true,
        blockReason: '网易云专辑解析失败，请改用「文本批量导入」。',
      };
    }
  }

  // Playlist: try v6/playlist/detail, v3/playlist/detail, and legacy playlist/detail
  const urls = [
    `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=1000`,
    `https://music.163.com/api/v3/playlist/detail?id=${encodeURIComponent(playlistId)}&n=1000`,
    `https://music.163.com/api/playlist/detail?id=${encodeURIComponent(playlistId)}`,
  ];

  for (const apiUrl of urls) {
    try {
      const res = await withTimeout(fetch(apiUrl, { headers }), 9000, 'Fetch NetEase playlist');
      const text = await res.text();
      if (looksLikeAntiBotGate(text, res.status)) {
        continue;
      }

      const data = JSON.parse(text) as {
        code?: number;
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

      const directTracksById = new Map<number, RawImportTrack>();
      const directList: RawImportTrack[] = [];
      for (const s of pl.tracks ?? []) {
        const mapped = mapNeteaseSong(s);
        if (!mapped) continue;
        directList.push(mapped);
        if (s.id) directTracksById.set(s.id, mapped);
      }

      const allTrackIds = (data.playlist?.trackIds ?? [])
        .map((x) => x.id)
        .filter((id): id is number => typeof id === 'number' && id > 0);

      let finalTracks: RawImportTrack[] = directList;

      // NetEase often returns only first 10-20 full `tracks` for non-editorial playlists,
      // while returning the complete `trackIds` list. Hydrate the missing tracks in batches.
      if (allTrackIds.length > directList.length) {
        const missingIds = allTrackIds.filter((id) => !directTracksById.has(id));
        const hydrated = await fetchNeteaseSongsByIds(missingIds);
        const ordered: RawImportTrack[] = [];
        for (const id of allTrackIds.slice(0, 500)) {
          const item = directTracksById.get(id) ?? hydrated.get(id);
          if (item) ordered.push(item);
        }
        if (ordered.length > finalTracks.length) {
          finalTracks = ordered;
        }
      }

      if (finalTracks.length > 0) {
        return {
          platform: 'netease',
          originId: playlistId,
          originUrl,
          name: pl.name?.trim() || `网易云歌单 ${playlistId}`,
          description: pl.description || undefined,
          coverUrl: upgradeHttps(pl.coverImgUrl),
          tracks: finalTracks,
        };
      }
    } catch {
      // Try next fallback URL
    }
  }

  // Fallback 1: Meting NetEase playlist API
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

  // Fallback 2: NetEase public web SSR page (<ul class="f-hide"><li><a href="/song?id=...">Title</a></li>)
  try {
    const htmlRes = await withTimeout(
      fetch(`https://music.163.com/playlist?id=${encodeURIComponent(playlistId)}`, {
        headers,
      }),
      9000,
      'Fetch NetEase playlist HTML'
    );
    const html = await htmlRes.text();
    if (!looksLikeAntiBotGate(html, htmlRes.status)) {
      const ulMatch = html.match(/<ul[^>]*class=["'][^"']*f-hide[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
      const songIds: number[] = [];
      const fallbackTitles: RawImportTrack[] = [];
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
        const tracks: RawImportTrack[] = [];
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
            name: titleMatch?.[1]
              ? decodeHtmlEntities(titleMatch[1].trim())
              : `网易云歌单 ${playlistId}`,
            coverUrl: upgradeHttps(imgMatch?.[1]),
            tracks,
          };
        }
      }
    }
  } catch {
    // Ignore HTML fallback error
  }

  return {
    platform: 'netease',
    originId: playlistId,
    originUrl,
    name: `网易云歌单 ${playlistId}`,
    tracks: [],
    blockedByPlatform: true,
    blockReason:
      '未读取到网易云公开曲目（可能为私密歌单、已删除或接口风控），请确认歌单设为公开或改用「文本批量导入」。',
  };
}

/* ============================================================================
 * 2. Apple Music Parser — Playlists (pl.xxx / pl.u-xxx), Albums & Songs
 * ========================================================================== */

interface AppleSsrNode {
  itemKind?: string;
  items?: Array<Record<string, any>>;
  [key: string]: unknown;
}

/**
 * Extracts playlist/album metadata and tracks from Apple Music public web HTML
 * (`serialized-server-data` JSON + `application/ld+json` + OpenGraph fallbacks).
 * Exported for unit testing.
 */
export function parseAppleMusicHtml(
  html: string,
  fallbackName: string
): {
  name: string;
  description?: string;
  coverUrl?: string;
  tracks: RawImportTrack[];
} {
  let name = fallbackName;
  let description: string | undefined;
  let coverUrl: string | undefined;
  const tracks: RawImportTrack[] = [];

  // Strategy A: Apple Music SSR `serialized-server-data` JSON (complete tracklist + durations + artwork)
  const ssrMatch = html.match(
    /<script[^>]*id=["']serialized-server-data["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (ssrMatch?.[1]) {
    try {
      const ssr = JSON.parse(ssrMatch[1]) as unknown;
      let headerArtist = '';

      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const obj = node as AppleSsrNode;

        // Header block (playlist or album title, cover, description, album artist)
        if (
          (obj.itemKind === 'containerDetailHeaderLockup' ||
            obj.itemKind === 'albumHeaderLockup' ||
            obj.itemKind === 'musicDetailHeaderLockup') &&
          Array.isArray(obj.items) &&
          obj.items[0]
        ) {
          const h = obj.items[0];
          if (typeof h.title === 'string' && h.title.trim()) {
            name = h.title.trim();
          }
          if (
            Array.isArray(h.subtitleLinks) &&
            h.subtitleLinks.length > 0 &&
            !headerArtist
          ) {
            headerArtist = h.subtitleLinks
              .map((l: any) => l?.title)
              .filter(Boolean)
              .join(' / ');
          }
          const tpl = h.artwork?.dictionary?.url;
          if (typeof tpl === 'string' && tpl.includes('{w}')) {
            coverUrl = tpl
              .replace('{w}', '600')
              .replace('{h}', '600')
              .replace('{f}', 'jpg');
          }
          const desc =
            h.modalPresentationDescriptor?.paragraphText ||
            h.editorialNotes?.standard ||
            h.editorialNotes?.short;
          if (typeof desc === 'string' && desc.trim()) {
            description = desc.trim();
          }
        }

        // Track rows (supports multi-disc albums with multiple trackLockup sections)
        if (obj.itemKind === 'trackLockup' && Array.isArray(obj.items)) {
          for (const item of obj.items) {
            const title = typeof item.title === 'string' ? item.title.trim() : '';
            if (!title) continue;

            const artistFromLinks = Array.isArray(item.subtitleLinks)
              ? item.subtitleLinks
                  .map((l: any) => l?.title)
                  .filter(Boolean)
                  .join(' / ')
              : '';
            const artist =
              (typeof item.artistName === 'string' && item.artistName.trim()) ||
              artistFromLinks ||
              headerArtist ||
              'Unknown Artist';

            const album =
              (Array.isArray(item.tertiaryLinks) &&
                typeof item.tertiaryLinks[0]?.title === 'string' &&
                item.tertiaryLinks[0].title.trim()) ||
              undefined;

            const durationMs =
              typeof item.duration === 'number' && item.duration > 0
                ? item.duration
                : undefined;

            tracks.push({ title, artist, album, durationMs });
          }
        }

        for (const val of Object.values(obj)) {
          walk(val);
        }
      };

      walk(ssr);
    } catch {
      // Fall through to JSON-LD fallback
    }
  }

  // Strategy B: Schema.org JSON-LD (`MusicPlaylist` / `MusicAlbum`)
  if (tracks.length === 0) {
    const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m: RegExpExecArray | null;
    while ((m = ldRegex.exec(html)) !== null) {
      try {
        const ld = JSON.parse(m[1]) as {
          '@type'?: string;
          name?: string;
          description?: string;
          image?: string;
          byArtist?: { name?: string } | Array<{ name?: string }>;
          track?: Array<{
            name?: string;
            duration?: string;
            byArtist?: { name?: string } | Array<{ name?: string }>;
            inAlbum?: { name?: string };
          }>;
        };
        if (ld.name && name === fallbackName) name = decodeHtmlEntities(ld.name.trim());
        if (ld.description && !description) {
          description = decodeHtmlEntities(ld.description.trim());
        }
        if (ld.image && !coverUrl) coverUrl = ld.image;

        const defaultArtist = Array.isArray(ld.byArtist)
          ? ld.byArtist.map((a) => a.name).filter(Boolean).join(' / ')
          : ld.byArtist?.name || '';

        if (Array.isArray(ld.track) && ld.track.length > 0) {
          for (const t of ld.track) {
            const title = t.name ? decodeHtmlEntities(t.name.trim()) : '';
            if (!title) continue;
            const tArtist = Array.isArray(t.byArtist)
              ? t.byArtist.map((a) => a.name).filter(Boolean).join(' / ')
              : t.byArtist?.name || defaultArtist || 'Unknown Artist';
            tracks.push({
              title,
              artist: decodeHtmlEntities(tArtist),
              album: t.inAlbum?.name ? decodeHtmlEntities(t.inAlbum.name) : undefined,
              durationMs: parseIsoDurationMs(t.duration),
            });
          }
          break;
        }
      } catch {
        // Ignore malformed JSON-LD block
      }
    }
  }

  // OpenGraph fallback for name/cover
  if (name === fallbackName) {
    const ogTitle = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
    if (ogTitle?.[1]) {
      name = decodeHtmlEntities(ogTitle[1].replace(/\s*[-–—]\s*Apple Music.*$/i, '').trim());
    }
  }
  if (!coverUrl) {
    const ogImg = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
    if (ogImg?.[1]) coverUrl = ogImg[1];
  }

  return { name, description, coverUrl, tracks };
}

async function fetchAppleItunesLookupFallback(
  id: string,
  storefront: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata | null> {
  try {
    const res = await withTimeout(
      fetch(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=song&country=${encodeURIComponent(storefront)}`
      ),
      9000,
      'Fetch iTunes lookup'
    );
    if (!res.ok) return null;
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
    const results = data.results ?? [];
    if (results.length === 0) return null;

    const collection = results.find((r) => r.wrapperType === 'collection');
    const songItems = results.filter((r) => r.wrapperType === 'track' && r.trackName);
    if (songItems.length === 0) return null;

    const coverRaw = collection?.artworkUrl100 ?? songItems[0]?.artworkUrl100;
    const coverUrl = coverRaw ? coverRaw.replace('100x100bb', '600x600bb') : undefined;

    return {
      platform: 'apple',
      originId: id,
      originUrl,
      name:
        collection?.collectionName ||
        songItems[0]?.collectionName ||
        songItems[0]?.trackName ||
        `Apple Music ${id}`,
      coverUrl,
      tracks: songItems.map((s) => ({
        title: s.trackName!.trim(),
        artist: s.artistName?.trim() || 'Unknown Artist',
        album: s.collectionName || undefined,
        durationMs: s.trackTimeMillis || undefined,
      })),
    };
  } catch {
    return null;
  }
}

async function fetchAppleMusicMetadata(
  ref: ParsedPlaylistReference
): Promise<ImportedPlaylistMetadata> {
  const storefront = ref.storefront || 'cn';
  const fallbackName = `Apple Music 歌单 ${ref.playlistId}`;

  // 1. For single song links, iTunes Lookup API is direct and instant
  if (ref.resourceType === 'song' && /^\d+$/.test(ref.playlistId)) {
    const direct = await fetchAppleItunesLookupFallback(
      ref.playlistId,
      storefront,
      ref.normalizedUrl
    );
    if (direct && direct.tracks.length > 0) return direct;
  }

  // 2. Fetch public Apple Music web page (works for editorial playlists, user-shared pl.u-xxx playlists, and albums)
  const candidateUrls = [ref.normalizedUrl];
  if (storefront === 'cn' && ref.normalizedUrl.includes('/cn/')) {
    candidateUrls.push(ref.normalizedUrl.replace('/cn/', '/us/'));
  }

  for (const targetUrl of candidateUrls) {
    try {
      const res = await withTimeout(
        fetch(targetUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        }),
        18000,
        'Fetch Apple Music page'
      );

      const html = await res.text();
      if (!looksLikeAntiBotGate(html, res.status)) {
        const parsed = parseAppleMusicHtml(html, fallbackName);
        if (parsed.tracks.length > 0) {
          return {
            platform: 'apple',
            originId: ref.playlistId,
            originUrl: ref.normalizedUrl,
            name: parsed.name,
            description: parsed.description,
            coverUrl: parsed.coverUrl,
            tracks: parsed.tracks,
          };
        }
      }
    } catch {
      // Try next storefront or iTunes Lookup fallback
    }
  }

  // 3. Fallback to official iTunes Lookup API for numeric album/song IDs
  if (/^\d+$/.test(ref.playlistId)) {
    const lookup = await fetchAppleItunesLookupFallback(
      ref.playlistId,
      storefront,
      ref.normalizedUrl
    );
    if (lookup && lookup.tracks.length > 0) return lookup;
  }

  return {
    platform: 'apple',
    originId: ref.playlistId,
    originUrl: ref.normalizedUrl,
    name: fallbackName,
    tracks: [],
    blockedByPlatform: true,
    blockReason:
      '未能从该 Apple Music 链接读取到公开曲目（请确认歌单已设为「在个人资料和搜索中显示」公开分享，或当前网络可访问 music.apple.com；也可切换「文本批量导入」）。',
  };
}

/* ============================================================================
 * 3. QQ Music (Full Paginated >300-Song Instant Import) & Kugou Music Parsers
 * ========================================================================== */

interface QQRawSongMobile {
  songmid?: string;
  songid?: number | string;
  songname?: string;
  albumname?: string;
  albummid?: string;
  id?: number | string;
  mid?: string;
  name?: string;
  title?: string;
  album?: { name?: string; mid?: string; pmid?: string };
  singer?: Array<{ name?: string; title?: string }>;
  interval?: number;
}

function decodeQQEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : _;
    })
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function mapQQSongMobile(s: QQRawSongMobile): { key: string; track: RawImportTrack } | null {
  const rawTitle = (s.name || s.songname || s.title || '').trim();
  if (!rawTitle) return null;
  const title = decodeQQEntities(rawTitle);
  const artistRaw = (s.singer ?? [])
    .map((sg) => sg.name || sg.title)
    .filter(Boolean)
    .join(' / ');
  const artist = decodeQQEntities(artistRaw || 'Unknown Artist');
  const albumRaw = (s.album?.name || s.albumname || '').trim();
  const album = albumRaw ? decodeQQEntities(albumRaw) : undefined;
  const mid = String(s.mid || s.songmid || s.id || s.songid || '').trim();
  const albumMid = String(s.album?.pmid || s.album?.mid || s.albummid || '').trim();
  const coverUrl = albumMid
    ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`
    : undefined;
  const durationMs = s.interval && s.interval > 0 ? Math.round(s.interval * 1000) : undefined;

  const preMatched: TrackMeta | undefined = mid
    ? {
        id: mid,
        pluginId: 'builtin_qq_vkeys',
        title,
        artist,
        album,
        durationMs,
        coverUrl,
        extra: {
          lxSource: 'tx',
          songmid: mid,
          mediaMid: mid,
          numericId: s.id ?? s.songid,
          source: 'qq_vkeys',
        },
      }
    : undefined;

  const key = mid || `${title.toLowerCase()}::${artist.toLowerCase()}`;
  return {
    key,
    track: { title, artist, album, durationMs, preMatched },
  };
}

async function fetchQQPlaylistViaMusicuMobile(
  playlistId: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata | null> {
  const disstid = Number(playlistId);
  if (!Number.isSafeInteger(disstid) || disstid <= 0) return null;

  const PAGE_SIZE = 300;
  const MAX_SONGS = 5000;
  const headers = {
    Referer: 'https://y.qq.com/',
    Origin: 'https://y.qq.com',
    'Content-Type': 'application/json',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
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
    const res = await withTimeout(
      fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      }),
      10_000,
      'Fetch QQ musicu playlist page'
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      req_0?: {
        data?: {
          total_song_num?: number;
          dirinfo?: { title?: string; desc?: string; picurl?: string };
          songlist?: QQRawSongMobile[];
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

    const pages: QQRawSongMobile[][] = [firstSongs];
    if (totalNum > firstSongs.length && firstSongs.length > 0) {
      const step = firstSongs.length >= PAGE_SIZE ? PAGE_SIZE : firstSongs.length;
      const begins: number[] = [];
      for (let b = firstSongs.length; b < totalNum; b += step) {
        begins.push(b);
      }

      const extraPages: Array<QQRawSongMobile[]> = new Array(begins.length);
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
        if (p && p.length > 0) pages.push(p);
      }
    }

    const seen = new Set<string>();
    const tracks: RawImportTrack[] = [];
    for (const chunk of pages) {
      for (const rawSong of chunk) {
        const mapped = mapQQSongMobile(rawSong);
        if (!mapped || seen.has(mapped.key)) continue;
        seen.add(mapped.key);
        tracks.push(mapped.track);
      }
    }

    if (tracks.length === 0) return null;
    const rawName = first.dirinfo?.title?.trim();
    const rawDesc = first.dirinfo?.desc?.trim();
    return {
      platform: 'qq',
      originId: playlistId,
      originUrl,
      name: rawName ? decodeQQEntities(rawName) : `QQ 歌单 ${playlistId}`,
      description: rawDesc ? decodeQQEntities(rawDesc) : undefined,
      coverUrl: upgradeHttps(first.dirinfo?.picurl),
      tracks,
    };
  } catch {
    return null;
  }
}

async function fetchQQPlaylistMetadata(
  playlistId: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata> {
  // 1. Primary: Official musicu.fcg with full pagination (supports 1000+ songs cleanly)
  const musicu = await fetchQQPlaylistViaMusicuMobile(playlistId, originUrl);
  if (musicu && musicu.tracks.length > 0) {
    return musicu;
  }

  // 2. Fallback: Legacy fcg_ucc_getcdinfo_byids_cp with new_format=1 & automatic pagination
  const qqBaseUrls = [
    `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(playlistId)}&format=json`,
    `https://i.y.qq.com/qzone-music/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(playlistId)}&format=json`,
  ];

  const parseCd = (text: string) => {
    const jsonText = text.replace(/^[a-zA-Z0-9_]+\(/, '').replace(/\);?\s*$/, '');
    const data = JSON.parse(jsonText) as {
      cdlist?: Array<{
        dissname?: string;
        desc?: string;
        logo?: string;
        total_song_num?: number;
        songnum?: number;
        songlist?: QQRawSongMobile[];
      }>;
    };
    return data.cdlist?.[0] ?? null;
  };

  for (const baseUrl of qqBaseUrls) {
    try {
      const res = await withTimeout(
        fetch(baseUrl, {
          headers: {
            Referer: 'https://y.qq.com/',
            Origin: 'https://y.qq.com',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
          },
        }),
        10_000,
        'Fetch QQ playlist'
      );

      const text = await res.text();
      if (looksLikeAntiBotGate(text, res.status)) continue;

      const cd = parseCd(text);
      if (!cd || !cd.songlist || cd.songlist.length === 0) continue;

      const allRaw: QQRawSongMobile[] = [...cd.songlist];
      const expectedTotal = Math.min(Number(cd.total_song_num || cd.songnum || allRaw.length), 5000);

      if (allRaw.length < expectedTotal) {
        let begin = allRaw.length;
        const pageSize = 300;
        let guard = 0;
        while (begin < expectedTotal && guard < 18) {
          guard++;
          try {
            const pRes = await withTimeout(
              fetch(`${baseUrl}&song_begin=${begin}&song_num=${pageSize}`, {
                headers: {
                  Referer: 'https://y.qq.com/',
                  Origin: 'https://y.qq.com',
                  'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
                },
              }),
              9500,
              'Fetch QQ playlist page'
            );
            const pText = await pRes.text();
            if (looksLikeAntiBotGate(pText, pRes.status)) break;
            const pCd = parseCd(pText);
            const batch = pCd?.songlist ?? [];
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
      const tracks: RawImportTrack[] = [];
      for (const rawSong of allRaw) {
        const mapped = mapQQSongMobile(rawSong);
        if (!mapped || seen.has(mapped.key)) continue;
        seen.add(mapped.key);
        tracks.push(mapped.track);
      }

      if (tracks.length > 0) {
        return {
          platform: 'qq',
          originId: playlistId,
          originUrl,
          name: cd.dissname ? decodeQQEntities(cd.dissname) : `QQ 歌单 ${playlistId}`,
          description: cd.desc ? decodeQQEntities(cd.desc) : undefined,
          coverUrl: upgradeHttps(cd.logo),
          tracks,
        };
      }
    } catch {
      // Try next QQ endpoint
    }
  }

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
    blockedByPlatform: true,
    blockReason: '未读取到 QQ 音乐公开曲目（可能为私密歌单或接口风控），请确认公开或使用「文本批量导入」。',
  };
}

async function fetchKugouPlaylistMetadata(
  playlistId: string,
  originUrl: string
): Promise<ImportedPlaylistMetadata> {
  try {
    const apiUrl = `https://m.kugou.com/plist/list/${encodeURIComponent(playlistId)}?json=true`;
    const res = await withTimeout(
      fetch(apiUrl, {
        headers: {
          Referer: 'https://m.kugou.com/',
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
        },
      }),
      9000,
      'Fetch Kugou playlist'
    );

    const text = await res.text();
    if (!looksLikeAntiBotGate(text, res.status)) {
      const data = JSON.parse(text) as {
        info?: {
          list?: {
            specialname?: string;
            intro?: string;
            imgurl?: string;
          };
        };
        list?: {
          list?: {
            info?: Array<{
              filename?: string;
              duration?: number;
              remark?: string;
            }>;
          };
        };
      };

      const meta = data.info?.list;
      const rawList = data.list?.list?.info ?? [];
      if (rawList.length > 0) {
        const tracks: RawImportTrack[] = rawList
          .filter((item) => Boolean(item.filename))
          .map((item) => {
            const parts = item.filename!.split(/\s*-\s*/);
            const artist = parts.length >= 2 ? parts[0].trim() : 'Unknown Artist';
            const title =
              parts.length >= 2 ? parts.slice(1).join(' - ').trim() : item.filename!.trim();
            return {
              title,
              artist,
              album: item.remark || undefined,
              durationMs: item.duration ? item.duration * 1000 : undefined,
            };
          });
        if (tracks.length > 0) {
          return {
            platform: 'kugou',
            originId: playlistId,
            originUrl,
            name: meta?.specialname || `酷狗歌单 ${playlistId}`,
            description: meta?.intro,
            coverUrl: upgradeHttps(meta?.imgurl?.replace('{size}', '400')),
            tracks,
          };
        }
      }
    }
  } catch {
    // Try Meting fallback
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
    blockedByPlatform: true,
    blockReason: '未能从酷狗公开接口获取曲目列表，请改用「文本批量导入」。',
  };
}

/* ============================================================================
 * 4. Unified External Playlist Fetch Entry
 * ========================================================================== */

export async function fetchExternalPlaylist(
  input: string,
  hintPlatform?: ExternalImportPlatform
): Promise<ImportedPlaylistMetadata> {
  let ref = parsePlaylistReference(input, hintPlatform);
  if (!ref) {
    throw new Error(
      '无法识别歌单链接或 ID，请输入网易云音乐 / Apple Music / QQ 音乐 / 酷狗的公开歌单或专辑链接'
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
    return {
      platform: ref.platform,
      originId: 'unknown',
      originUrl: ref.normalizedUrl,
      name: formatOriginPlatformLabel(ref.platform, 'import'),
      tracks: [],
      blockedByPlatform: true,
      blockReason: '未能从短链中解析出歌单 ID，请改用完整歌单链接或「文本批量导入」。',
    };
  }

  switch (ref.platform) {
    case 'netease':
      return fetchNeteasePlaylistMetadata(
        ref.playlistId,
        ref.normalizedUrl,
        ref.resourceType
      );
    case 'apple':
      return fetchAppleMusicMetadata(ref);
    case 'qq':
      return fetchQQPlaylistMetadata(ref.playlistId, ref.normalizedUrl);
    case 'kugou':
      return fetchKugouPlaylistMetadata(ref.playlistId, ref.normalizedUrl);
  }
}
