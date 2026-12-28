import { loadSettings } from '@/db/settingsStorage';
import {
  DEFAULT_MSCD_NETEASE_BASE,
  upgradeToHttps,
} from '@/plugins/builtin/mscdPlugin';
import { PluginManager } from '@/plugins/manager';
import { TrackMeta } from '@/types';

export type MusicHotChartId =
  | 'soaring'
  | 'chinese'
  | 'english'
  | 'japanese'
  | 'korean';

export interface MusicHotChartDef {
  id: MusicHotChartId;
  labelKey: string;
  defaultTitle: string;
  subtitle: string;
  badge: string;
  neteasePlaylistId: string;
  appleCountry: 'cn' | 'us' | 'jp' | 'kr';
  fallbackQueries: string[];
  gradient: [string, string];
  accent: string;
}

export interface MusicHotChartData {
  def: MusicHotChartDef;
  tracks: TrackMeta[];
  updatedAt: number;
  source: 'netease' | 'apple' | 'search';
}

export const MUSIC_HOT_CHARTS: MusicHotChartDef[] = [
  {
    id: 'chinese',
    labelKey: 'charts.chinese',
    defaultTitle: '华语热播榜',
    subtitle: '华语流行 · 实时热听 Top 50',
    badge: '华语',
    neteasePlaylistId: '3778678', // 网易云热歌榜
    appleCountry: 'cn',
    fallbackQueries: ['周杰伦', '林俊杰', '陈奕迅', '邓紫棋', '陶喆'],
    gradient: ['#4E1D2D', '#19131C'],
    accent: '#FF7E8A',
  },
  {
    id: 'soaring',
    labelKey: 'charts.soaring',
    defaultTitle: '热歌飙升榜',
    subtitle: '全网热度飙升 · 实时榜',
    badge: '飙升',
    neteasePlaylistId: '19723756', // 网易云飙升榜
    appleCountry: 'cn',
    fallbackQueries: ['热门流行', '新歌热歌', '抖音热歌', '华语新歌'],
    gradient: ['#3F2B1A', '#171310'],
    accent: '#F5B863',
  },
  {
    id: 'english',
    labelKey: 'charts.english',
    defaultTitle: '英语热播榜',
    subtitle: '欧美 Billboard · 热门单曲',
    badge: '英语',
    neteasePlaylistId: '2809513713', // 网易云欧美热歌榜
    appleCountry: 'us',
    fallbackQueries: ['Taylor Swift', 'The Weeknd', 'Coldplay', 'Bruno Mars', 'Adele'],
    gradient: ['#1B2D4A', '#0F1522'],
    accent: '#6CB8FF',
  },
  {
    id: 'japanese',
    labelKey: 'charts.japanese',
    defaultTitle: '日语热播榜',
    subtitle: 'J-Pop / Oricon · 东京热听',
    badge: '日语',
    neteasePlaylistId: '5059644681', // 网易云日语榜
    appleCountry: 'jp',
    fallbackQueries: ['YOASOBI', '米津玄师', 'Vaundy', 'Aimer', 'Official髭男dism'],
    gradient: ['#2E2148', '#141122'],
    accent: '#C49BFF',
  },
  {
    id: 'korean',
    labelKey: 'charts.korean',
    defaultTitle: '韩语热播榜',
    subtitle: 'K-Pop · 实时人气榜单',
    badge: '韩语',
    neteasePlaylistId: '745956260', // 网易云韩语榜
    appleCountry: 'kr',
    fallbackQueries: ['BLACKPINK', 'IU', 'NewJeans', 'BIGBANG', 'BTS'],
    gradient: ['#173634', '#0E191A'],
    accent: '#5DE6C8',
  },
];

const CHART_CACHE_TTL_MS = 10 * 60 * 1000;
const chartCache = new Map<MusicHotChartId, MusicHotChartData>();

const UA_MOBILE =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

async function fetchWithTimeout(url: string, timeoutMs = 9000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': UA_MOBILE,
        Accept: 'application/json, text/plain, */*',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

interface RawNeteaseTrack {
  id?: number | string;
  name?: string;
  dt?: number;
  duration?: number;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string };
}

function mapNeteaseRawTrack(raw: RawNeteaseTrack): TrackMeta | null {
  if (!raw?.id || !raw?.name) return null;
  const artists = (raw.ar ?? raw.artists ?? [])
    .map((a) => a.name)
    .filter(Boolean)
    .join(' / ');
  const album = raw.al?.name ?? raw.album?.name ?? '';
  const cover = upgradeToHttps(raw.al?.picUrl ?? raw.album?.picUrl);
  const dur = Number(raw.dt ?? raw.duration ?? 0);
  return {
    id: String(raw.id),
    pluginId: 'builtin_mscd',
    title: raw.name.trim(),
    artist: artists || 'Unknown Artist',
    album,
    durationMs: dur > 1000 ? dur : dur * 1000,
    coverUrl: cover ? `${cover}?param=400y400` : undefined,
    extra: {
      songId: String(raw.id),
      source: 'netease',
      fromHotChart: true,
    },
  };
}

async function fetchNeteaseChartTracks(
  playlistId: string,
  limit = 50
): Promise<TrackMeta[]> {
  const settings = loadSettings();
  const neteaseBase = (settings.mscdNeteaseBaseUrl || DEFAULT_MSCD_NETEASE_BASE).replace(
    /\/+$/,
    ''
  );

  const endpoints = [
    `${neteaseBase}/playlist/track/all?id=${encodeURIComponent(playlistId)}&limit=${limit}&offset=0`,
    `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=${limit}`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetchWithTimeout(url, 8500);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        songs?: RawNeteaseTrack[];
        playlist?: { tracks?: RawNeteaseTrack[] };
      };
      const rawList = Array.isArray(json.songs)
        ? json.songs
        : Array.isArray(json.playlist?.tracks)
          ? json.playlist.tracks
          : [];
      const mapped = rawList
        .map(mapNeteaseRawTrack)
        .filter((x): x is TrackMeta => Boolean(x))
        .slice(0, limit);
      if (mapped.length >= 6) {
        return mapped;
      }
    } catch {
      // try next endpoint
    }
  }
  return [];
}

async function fetchAppleMusicChartTracks(
  country: 'cn' | 'us' | 'jp' | 'kr',
  limit = 50
): Promise<TrackMeta[]> {
  const url = `https://rss.applemarketingtools.com/api/v2/${country}/music/most-played/${limit}/songs.json`;
  const res = await fetchWithTimeout(url, 9000);
  if (!res.ok) return [];
  const json = (await res.json()) as {
    feed?: {
      results?: Array<{
        id?: string;
        name?: string;
        artistName?: string;
        artworkUrl100?: string;
      }>;
    };
  };
  const results = json.feed?.results ?? [];
  return results
    .filter((r) => Boolean(r.id && r.name))
    .map((r) => ({
      id: `apple_chart_${country}_${r.id}`,
      pluginId: 'builtin_mscd',
      title: (r.name || '').trim(),
      artist: (r.artistName || 'Unknown Artist').trim(),
      album: '',
      durationMs: 0,
      coverUrl: (r.artworkUrl100 || '').replace('100x100bb', '400x400bb') || undefined,
      extra: {
        needsSourceResolve: true,
        fromHotChart: true,
        appleChartCountry: country,
      },
    }));
}

async function fetchFallbackSearchChart(def: MusicHotChartDef): Promise<TrackMeta[]> {
  const merged: TrackMeta[] = [];
  const seen = new Set<string>();
  const picks = def.fallbackQueries.slice(0, 3);
  const results = await Promise.all(
    picks.map((q) => PluginManager.searchAll(q, { page: 1, limit: 10 }).catch(() => ({ items: [] })))
  );
  for (const r of results) {
    for (const t of r.items) {
      const key = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(t);
    }
  }
  return merged.slice(0, 30);
}

export async function fetchMusicHotChart(
  chartId: MusicHotChartId,
  options?: { forceRefresh?: boolean; limit?: number }
): Promise<MusicHotChartData> {
  const def = MUSIC_HOT_CHARTS.find((c) => c.id === chartId) ?? MUSIC_HOT_CHARTS[0];
  const cached = chartCache.get(def.id);
  if (
    !options?.forceRefresh &&
    cached &&
    Date.now() - cached.updatedAt < CHART_CACHE_TTL_MS &&
    cached.tracks.length > 0
  ) {
    return cached;
  }

  const limit = options?.limit ?? 50;

  // 1. Primary: Real-time NetEase toplist (direct playable IDs + HQ covers + multi-source studio fallback)
  let tracks = await fetchNeteaseChartTracks(def.neteasePlaylistId, limit);
  let source: MusicHotChartData['source'] = 'netease';

  // 2. Secondary: Apple Music official real-time regional Top 50 (auto-resolved on playback)
  if (tracks.length < 6) {
    const appleTracks = await fetchAppleMusicChartTracks(def.appleCountry, limit).catch(() => []);
    if (appleTracks.length >= 6) {
      tracks = appleTracks;
      source = 'apple';
    }
  }

  // 3. Last resort: live multi-source search
  if (tracks.length === 0) {
    tracks = await fetchFallbackSearchChart(def);
    source = 'search';
  }

  const data: MusicHotChartData = {
    def,
    tracks,
    updatedAt: Date.now(),
    source,
  };
  if (tracks.length > 0) {
    chartCache.set(def.id, data);
  }
  return data;
}

export async function fetchAllMusicHotChartPreviews(
  forceRefresh = false
): Promise<MusicHotChartData[]> {
  return Promise.all(
    MUSIC_HOT_CHARTS.map((c) =>
      fetchMusicHotChart(c.id, { forceRefresh, limit: 50 }).catch(() => ({
        def: c,
        tracks: [],
        updatedAt: Date.now(),
        source: 'netease' as const,
      }))
    )
  );
}
