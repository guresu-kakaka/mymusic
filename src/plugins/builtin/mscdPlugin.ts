import {
  MediaSourceResult,
  MscdBitrate,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { loadSettings } from '@/db/settingsStorage';
import { withTimeout } from '../runtime';

export const DEFAULT_MSCD_SITE_URL = 'https://mscdownload.pages.dev/';
export const DEFAULT_MSCD_METING_BASE = 'https://api.qijieya.cn/meting/';
export const DEFAULT_MSCD_NETEASE_BASE = 'https://zm.wwoyun.cn/';

const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export function upgradeToHttps(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://')) {
    return `https://${trimmed.slice(7)}`;
  }
  return trimmed;
}

function normalizeBaseUrl(raw: string, fallback: string): string {
  const clean = upgradeToHttps(raw || fallback).trim();
  if (!/^https?:\/\//i.test(clean)) return fallback;
  return clean.endsWith('/') ? clean : `${clean}/`;
}

function getMscdRuntimeConfig(): {
  siteUrl: string;
  metingBase: string;
  neteaseBase: string;
  quality: MscdBitrate;
} {
  const s = loadSettings();
  return {
    siteUrl: normalizeBaseUrl(s.mscdSiteUrl, DEFAULT_MSCD_SITE_URL),
    metingBase: normalizeBaseUrl(s.mscdMetingBaseUrl, DEFAULT_MSCD_METING_BASE),
    neteaseBase: normalizeBaseUrl(s.mscdNeteaseBaseUrl, DEFAULT_MSCD_NETEASE_BASE),
    quality: s.mscdQuality ?? 320,
  };
}

function buildMetingUrl(
  metingBase: string,
  params: Record<string, string | number>
): string {
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const sep = metingBase.includes('?') ? '&' : '?';
  return `${metingBase}${sep}${qs}`;
}

function buildNeteaseUrl(
  neteaseBase: string,
  path: string,
  params: Record<string, string | number>
): string {
  const base = neteaseBase.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${base}${cleanPath}?${qs}`;
}

export function parseMscdConfigJs(jsSource: string): {
  metingBase?: string;
  neteaseBase?: string;
} {
  const metingBlock = jsSource.match(
    /meting\s*:\s*\{[\s\S]*?base\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/i
  );
  const fallbackBackend = jsSource.match(
    /backend\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/i
  );
  const neteaseBlock = jsSource.match(
    /netease\s*:\s*\{[\s\S]*?base\s*:\s*['"`](https?:\/\/[^'"`]+)['"`]/i
  );

  return {
    metingBase: metingBlock?.[1] ?? fallbackBackend?.[1],
    neteaseBase: neteaseBlock?.[1],
  };
}

export async function syncMscdConfigFromSite(siteUrl: string): Promise<{
  siteUrl: string;
  metingBase: string;
  neteaseBase: string;
}> {
  const normalizedSite = normalizeBaseUrl(siteUrl, DEFAULT_MSCD_SITE_URL);
  const configUrl = `${normalizedSite}config.js`;
  const res = await withTimeout(
    fetch(configUrl, { headers: { 'User-Agent': USER_AGENT } }),
    10000,
    'MSCD.syncConfig'
  );
  if (!res.ok) {
    throw new Error(`无法读取站点配置（HTTP ${res.status}）`);
  }
  const text = await res.text();
  const parsed = parseMscdConfigJs(text);
  if (!parsed.metingBase && !parsed.neteaseBase) {
    throw new Error('站点 config.js 中未找到有效的 Meting/Netease 后端地址');
  }
  const current = getMscdRuntimeConfig();
  return {
    siteUrl: normalizedSite,
    metingBase: normalizeBaseUrl(
      parsed.metingBase ?? current.metingBase,
      DEFAULT_MSCD_METING_BASE
    ),
    neteaseBase: normalizeBaseUrl(
      parsed.neteaseBase ?? current.neteaseBase,
      DEFAULT_MSCD_NETEASE_BASE
    ),
  };
}

interface NeteaseRawSong {
  id?: string | number;
  name?: string;
  title?: string;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  artist?: string | string[];
  al?: { name?: string; picUrl?: string; pic?: string };
  album?: string | { name?: string; picUrl?: string; pic?: string };
  dt?: number;
  duration?: number;
  pic?: string;
  cover?: string;
  url?: string;
  lrc?: string;
}

function normalizeTrack(raw: NeteaseRawSong): TrackMeta | null {
  const id = String(raw.id ?? '').trim();
  const title = String(raw.name ?? raw.title ?? '').trim();
  if (!id || !title) return null;

  let artist = '';
  if (Array.isArray(raw.ar) && raw.ar.length > 0) {
    artist = raw.ar
      .map((a) => a?.name)
      .filter(Boolean)
      .join(' / ');
  } else if (Array.isArray(raw.artists) && raw.artists.length > 0) {
    artist = raw.artists
      .map((a) => a?.name)
      .filter(Boolean)
      .join(' / ');
  } else if (Array.isArray(raw.artist)) {
    artist = raw.artist.filter(Boolean).join(' / ');
  } else if (typeof raw.artist === 'string') {
    artist = raw.artist;
  }

  const albumObj = raw.al ?? (typeof raw.album === 'object' ? raw.album : undefined);
  const album =
    typeof raw.album === 'string'
      ? raw.album
      : albumObj?.name ?? undefined;

  const rawPic = albumObj?.picUrl ?? albumObj?.pic ?? raw.pic ?? raw.cover ?? '';
  const coverUrl = rawPic ? upgradeToHttps(rawPic) : undefined;

  let durationMs: number | undefined;
  const rawDur = Number(raw.dt ?? raw.duration ?? 0);
  if (Number.isFinite(rawDur) && rawDur > 0) {
    durationMs = rawDur > 10000 ? Math.round(rawDur) : Math.round(rawDur * 1000);
  }

  return {
    id,
    pluginId: 'builtin_mscd',
    title,
    artist: artist || 'Unknown Artist',
    album,
    durationMs,
    coverUrl,
    extra: {
      source: 'mscd',
      lrcUrl: raw.lrc ? upgradeToHttps(raw.lrc) : undefined,
    },
  };
}

function mapQualityTag(br: MscdBitrate): 'standard' | 'high' | 'lossless' {
  if (br >= 2000) return 'lossless';
  if (br >= 320) return 'high';
  return 'standard';
}

async function resolveFromMetingUrl(
  metingBase: string,
  trackId: string,
  br: MscdBitrate
): Promise<string | null> {
  const metingUrl = buildMetingUrl(metingBase, {
    server: 'netease',
    type: 'url',
    id: trackId,
    br,
  });

  // Use lightweight Range GET (instead of HEAD, which many Meting PHP nodes reject with 405/empty!)
  try {
    const res = await withTimeout(
      fetch(metingUrl, {
        method: 'GET',
        redirect: 'follow',
        credentials: 'omit',
        headers: {
          'User-Agent': USER_AGENT,
          Range: 'bytes=0-1023',
        },
      }),
      4000,
      'MSCD.metingUrlRange'
    );
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) {
      return null;
    }
    const finalUrl = upgradeToHttps(res.url);
    if (
      (res.status === 200 || res.status === 206) &&
      finalUrl &&
      !/music\.163\.com\/404/i.test(finalUrl)
    ) {
      if (finalUrl !== upgradeToHttps(metingUrl)) {
        return finalUrl;
      }
      if (ct.includes('audio/') || ct.includes('octet-stream')) {
        return upgradeToHttps(metingUrl);
      }
    }
  } catch {
    // Fall through to Netease fallback
  }

  return null;
}

async function resolveFromNeteaseOuter(trackId: string): Promise<string | null> {
  const outerUrl = `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(trackId)}.mp3`;
  try {
    const res = await withTimeout(
      fetch(outerUrl, {
        method: 'GET',
        redirect: 'follow',
        credentials: 'omit',
        headers: { 'User-Agent': USER_AGENT, Range: 'bytes=0-1023' },
      }),
      3500,
      'MSCD.neteaseOuter'
    );
    const finalUrl = upgradeToHttps(res.url);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (
      (res.status === 200 || res.status === 206) &&
      finalUrl &&
      !/music\.163\.com\/404/i.test(finalUrl) &&
      !ct.includes('text/html')
    ) {
      return finalUrl;
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolveFromNeteaseApi(
  neteaseBase: string,
  trackId: string,
  br: MscdBitrate
): Promise<string | null> {
  const brLevel = br >= 2000 ? 999000 : br >= 320 ? 320000 : br >= 192 ? 192000 : 128000;
  const level = br >= 2000 ? 'lossless' : br >= 320 ? 'exhigh' : 'standard';

  const probe = async (url: string, label: string): Promise<string | null> => {
    try {
      const res = await withTimeout(
        fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
        4000,
        label
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { data?: Array<{ url?: string }> };
      const resolved = data?.data?.[0]?.url;
      return resolved ? upgradeToHttps(resolved) : null;
    } catch {
      return null;
    }
  };

  // Race /song/url and /song/url/v1 concurrently instead of two 8s serial waits
  const tasks = [
    probe(buildNeteaseUrl(neteaseBase, '/song/url', { id: trackId, br: brLevel }), 'MSCD.neteaseSongUrl'),
    probe(buildNeteaseUrl(neteaseBase, '/song/url/v1', { id: trackId, level }), 'MSCD.neteaseSongUrlV1'),
  ];
  return new Promise<string | null>((resolve) => {
    let remaining = tasks.length;
    let settled = false;
    for (const p of tasks) {
      p.then((u) => {
        if (settled) return;
        if (u) {
          settled = true;
          resolve(u);
        } else {
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        }
      }).catch(() => {
        if (settled) return;
        remaining -= 1;
        if (remaining <= 0) {
          settled = true;
          resolve(null);
        }
      });
    }
  });
}

export async function testMscdConnectivity(): Promise<{
  ok: boolean;
  latencyMs: number;
  sampleTrack?: string;
  detail: string;
}> {
  const started = Date.now();
  try {
    const result = await mscdPlugin.searchTracks('晴天', 1, 3);
    const latencyMs = Date.now() - started;
    if (result.items.length === 0) {
      return {
        ok: false,
        latencyMs,
        detail: '搜索接口已响应，但未返回歌曲结果',
      };
    }
    const first = result.items[0];
    const src = await mscdPlugin.getMediaSource(first);
    if (!src?.url) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        sampleTrack: `${first.title} - ${first.artist}`,
        detail: '搜索正常，但音频流解析失败，请检查 Meting 接口',
      };
    }
    return {
      ok: true,
      latencyMs: Date.now() - started,
      sampleTrack: `${first.title} - ${first.artist}`,
      detail: `搜索与音频解析均正常（${Date.now() - started}ms）`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      detail: err instanceof Error ? err.message : '网络请求失败',
    };
  }
}

async function fetchNeteaseCloudSearch(
  neteaseBase: string,
  clean: string,
  limit: number,
  offset: number,
  timeoutMs = 7000
): Promise<SearchTracksResult> {
  const url = buildNeteaseUrl(neteaseBase, '/cloudsearch', {
    keywords: clean,
    type: 1,
    limit,
    offset,
  });
  const res = await withTimeout(
    fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
    timeoutMs,
    'MSCD.cloudsearch'
  );
  if (!res.ok) {
    throw new Error(`CloudSearch HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    result?: { songs?: NeteaseRawSong[]; songCount?: number };
  };
  const songs = data?.result?.songs ?? [];
  const items = songs
    .map(normalizeTrack)
    .filter((x): x is TrackMeta => Boolean(x));
  const total = data?.result?.songCount ?? items.length;
  return {
    items,
    hasMore: offset + items.length < total && items.length > 0,
  };
}

async function fetchDirectNeteasePcSearch(
  clean: string,
  limit: number,
  offset: number,
  timeoutMs = 7000
): Promise<SearchTracksResult> {
  const body =
    `s=${encodeURIComponent(clean)}` +
    `&type=1&limit=${encodeURIComponent(String(limit))}` +
    `&offset=${encodeURIComponent(String(offset))}&total=true`;
  const res = await withTimeout(
    fetch('https://music.163.com/api/cloudsearch/pc', {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        Referer: 'https://music.163.com/',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    }),
    timeoutMs,
    'MSCD.directCloudsearch'
  );
  if (!res.ok) {
    throw new Error(`DirectSearch HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    result?: { songs?: NeteaseRawSong[]; songCount?: number };
  };
  const songs = data?.result?.songs ?? [];
  const items = songs
    .map(normalizeTrack)
    .filter((x): x is TrackMeta => Boolean(x));
  const total = data?.result?.songCount ?? items.length;
  return {
    items,
    hasMore: offset + items.length < total && items.length > 0,
  };
}

function firstSuccessfulSearch(
  tasks: Array<Promise<SearchTracksResult>>
): Promise<SearchTracksResult | null> {
  return new Promise((resolve) => {
    let remaining = tasks.length;
    let settled = false;
    let emptySuccess: SearchTracksResult | null = null;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    for (const task of tasks) {
      task
        .then((res) => {
          if (settled) return;
          if (res.items.length > 0) {
            settled = true;
            resolve(res);
          } else {
            emptySuccess = res;
            remaining -= 1;
            if (remaining === 0) resolve(emptySuccess);
          }
        })
        .catch(() => {
          if (settled) return;
          remaining -= 1;
          if (remaining === 0) resolve(emptySuccess);
        });
    }
  });
}

/**
 * Built-in MSCD (https://mscdownload.pages.dev/) configurable audio source plugin.
 * Supports NetEase CloudSearch + Meting API audio/lyric resolution with automatic fallbacks.
 */
export const mscdPlugin: MusicPlugin = {
  id: 'builtin_mscd',
  name: 'MSCD 音源 (Meting)',
  version: '1.1.0',
  author: 'PRTS Builtin',
  description: '基于 mscdownload.pages.dev (MSCD / Meting) 的可配置音源，支持歌词与多音质',
  isBuiltin: true,
  supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

  async searchTracks(query: string, page = 1, limit = 20): Promise<SearchTracksResult> {
    const clean = query.trim();
    if (!clean) return { items: [], hasMore: false };

    const { metingBase, neteaseBase } = getMscdRuntimeConfig();
    const offset = Math.max(0, (page - 1) * limit);

    // 1. Race configured NetEase backend against fast direct NetEase PC search
    //    so intermittent zm.wwoyun.cn stalls never block search results.
    const isDefaultNetease =
      neteaseBase.replace(/\/+$/, '') === DEFAULT_MSCD_NETEASE_BASE.replace(/\/+$/, '');

    if (isDefaultNetease) {
      const raced = await firstSuccessfulSearch([
        fetchNeteaseCloudSearch(neteaseBase, clean, limit, offset, 7000),
        fetchDirectNeteasePcSearch(clean, limit, offset, 7000),
      ]);
      if (raced && raced.items.length > 0) {
        return raced;
      }
    } else {
      try {
        const primary = await fetchNeteaseCloudSearch(
          neteaseBase,
          clean,
          limit,
          offset,
          9000
        );
        if (primary.items.length > 0) return primary;
      } catch {
        // Fallback to direct search next
      }
      try {
        const direct = await fetchDirectNeteasePcSearch(clean, limit, offset, 7000);
        if (direct.items.length > 0) return direct;
      } catch {
        // Fallback to Meting search next
      }
    }

    // 2. Fallback: Meting search endpoint
    const fallbackUrl = buildMetingUrl(metingBase, {
      server: 'netease',
      type: 'search',
      id: clean,
      limit,
      page,
    });
    const res = await withTimeout(
      fetch(fallbackUrl, { headers: { 'User-Agent': USER_AGENT } }),
      9000,
      'MSCD.metingSearch'
    );
    if (!res.ok) {
      throw new Error(`MSCD 搜索失败（HTTP ${res.status}）`);
    }
    const payload = (await res.json()) as
      | NeteaseRawSong[]
      | { data?: NeteaseRawSong[]; result?: NeteaseRawSong[]; songs?: NeteaseRawSong[] };
    const rawList = Array.isArray(payload)
      ? payload
      : payload?.data ?? payload?.result ?? payload?.songs ?? [];
    const items = rawList
      .map(normalizeTrack)
      .filter((x): x is TrackMeta => Boolean(x));

    return {
      items,
      hasMore: items.length >= limit,
    };
  },

  async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
    const { metingBase, neteaseBase, quality } = getMscdRuntimeConfig();

    const isUsableUrl = (u: string | null): u is string =>
      Boolean(
        u &&
          /^https?:\/\//i.test(u) &&
          !/music\.163\.com\/404/i.test(u) &&
          !/\.html?(\?|$)/i.test(u)
      );

    // Race configured Meting, fast backup Meting mirrors, AND NetEase backend concurrently
    // so a slow/stalled default mirror (e.g. qijieya 2-8s) never delays playback!
    const metingMirrors = Array.from(
      new Set([
        metingBase,
        'https://api.injahow.cn/meting/',
        'https://api.qijieya.cn/meting/',
      ])
    );

    const racers: Array<Promise<string | null>> = [
      ...metingMirrors.map((b) => resolveFromMetingUrl(b, track.id, quality)),
      resolveFromNeteaseApi(neteaseBase, track.id, quality),
      resolveFromNeteaseOuter(track.id),
    ];

    const winner = await new Promise<string | null>((resolve) => {
      let remaining = racers.length;
      let settled = false;
      for (const p of racers) {
        p.then((u) => {
          if (settled) return;
          if (isUsableUrl(u)) {
            settled = true;
            resolve(u);
          } else {
            remaining -= 1;
            if (remaining <= 0) {
              settled = true;
              resolve(null);
            }
          }
        }).catch(() => {
          if (settled) return;
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        });
      }
    });

    if (winner) {
      return {
        url: winner,
        quality: mapQualityTag(quality),
        mimeType: quality >= 2000 ? 'audio/flac' : 'audio/mpeg',
      };
    }

    return null;
  },

  async getLyric(track: TrackMeta): Promise<string | null> {
    const { metingBase, neteaseBase } = getMscdRuntimeConfig();

    // 1. Primary: Meting LRC endpoint
    try {
      const lrcUrl = buildMetingUrl(metingBase, {
        server: 'netease',
        type: 'lrc',
        id: track.id,
      });
      const res = await withTimeout(
        fetch(lrcUrl, { headers: { 'User-Agent': USER_AGENT } }),
        8000,
        'MSCD.metingLyric'
      );
      if (res.ok) {
        const text = (await res.text()).trim();
        if (text) return text;
      }
    } catch {
      // Fallback to NetEase lyric API
    }

    // 2. Fallback: NetEase /lyric
    try {
      const url = buildNeteaseUrl(neteaseBase, '/lyric', { id: track.id });
      const res = await withTimeout(
        fetch(url, { headers: { 'User-Agent': USER_AGENT } }),
        6000,
        'MSCD.neteaseLyric'
      );
      if (res.ok) {
        const data = (await res.json()) as { lrc?: { lyric?: string } };
        const lrc = data?.lrc?.lyric?.trim();
        if (lrc) return lrc;
      }
    } catch {
      // Try direct NetEase lyric fallback next
    }

    // 3. Fallback: Direct NetEase lyric API
    try {
      const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(
        track.id
      )}&lv=1&tv=-1`;
      const res = await withTimeout(
        fetch(url, {
          headers: {
            'User-Agent': USER_AGENT,
            Referer: 'https://music.163.com/',
          },
        }),
        6000,
        'MSCD.directLyric'
      );
      if (res.ok) {
        const data = (await res.json()) as { lrc?: { lyric?: string } };
        const lrc = data?.lrc?.lyric?.trim();
        if (lrc) return lrc;
      }
    } catch {
      // Ignore
    }

    return null;
  },
};
