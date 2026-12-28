import { localStore } from './storage';
import { TrackItem } from './types';

export type PcMusicHotChartId =
  | 'chinese'
  | 'soaring'
  | 'english'
  | 'japanese'
  | 'korean';

export interface PcMusicHotChartDef {
  id: PcMusicHotChartId;
  title: string;
  subtitle: string;
  badge: string;
  neteasePlaylistId: string;
  appleCountry: 'cn' | 'us' | 'jp' | 'kr';
  fallbackQueries: string[];
  gradient: [string, string];
  accent: string;
}

export interface PcMusicHotChartData {
  def: PcMusicHotChartDef;
  tracks: TrackItem[];
  updatedAt: number;
  source: 'netease' | 'apple' | 'search';
}

export const PC_MUSIC_HOT_CHARTS: PcMusicHotChartDef[] = [
  {
    id: 'chinese',
    title: '华语热播榜',
    subtitle: '华语流行 · 实时热听 Top 50',
    badge: '华语',
    neteasePlaylistId: '3778678',
    appleCountry: 'cn',
    fallbackQueries: ['周杰伦', '林俊杰', '陈奕迅', '邓紫棋'],
    gradient: ['#5B1E32', '#19131C'],
    accent: '#FF7E8A',
  },
  {
    id: 'soaring',
    title: '热歌飙升榜',
    subtitle: '全网热度飙升 · 实时榜',
    badge: '飙升',
    neteasePlaylistId: '19723756',
    appleCountry: 'cn',
    fallbackQueries: ['热门流行', '华语新歌', '热门热歌'],
    gradient: ['#49311B', '#18130F'],
    accent: '#F5B863',
  },
  {
    id: 'english',
    title: '英语热播榜',
    subtitle: '欧美 Billboard · 热门单曲',
    badge: '英语',
    neteasePlaylistId: '2809513713',
    appleCountry: 'us',
    fallbackQueries: ['Taylor Swift', 'The Weeknd', 'Coldplay', 'Bruno Mars'],
    gradient: ['#1A3052', '#0E1522'],
    accent: '#6CB8FF',
  },
  {
    id: 'japanese',
    title: '日语热播榜',
    subtitle: 'J-Pop / Oricon · 东京热听',
    badge: '日语',
    neteasePlaylistId: '5059644681',
    appleCountry: 'jp',
    fallbackQueries: ['YOASOBI', '米津玄师', 'Vaundy', 'Aimer'],
    gradient: ['#342354', '#141122'],
    accent: '#C49BFF',
  },
  {
    id: 'korean',
    title: '韩语热播榜',
    subtitle: 'K-Pop · 实时人气榜单',
    badge: '韩语',
    neteasePlaylistId: '745956260',
    appleCountry: 'kr',
    fallbackQueries: ['BLACKPINK', 'IU', 'NewJeans', 'BIGBANG'],
    gradient: ['#163B38', '#0D191A'],
    accent: '#5DE6C8',
  },
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<PcMusicHotChartId, PcMusicHotChartData>();

const UA_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchJsonTimeout<T>(url: string, headers: Record<string, string> = {}, timeoutMs = 8500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': UA_WIN, Accept: 'application/json, text/plain, */*', ...headers },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RawNeteaseSong {
  id?: number | string;
  name?: string;
  dt?: number;
  duration?: number;
  ar?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  al?: { name?: string; picUrl?: string };
  album?: { name?: string; picUrl?: string };
}

function mapNeteaseSong(raw: RawNeteaseSong): TrackItem | null {
  if (!raw?.id || !raw?.name) return null;
  const artists = (raw.ar ?? raw.artists ?? [])
    .map((a) => a.name)
    .filter(Boolean)
    .join(' / ');
  const album = raw.al?.name ?? raw.album?.name ?? '';
  const pic = (raw.al?.picUrl ?? raw.album?.picUrl ?? '').replace(/^http:\/\//i, 'https://');
  const dur = Number(raw.dt ?? raw.duration ?? 0);
  const extId = String(raw.id);
  return {
    id: `builtin_mscd::${extId}`,
    pluginId: 'builtin_mscd',
    externalId: extId,
    title: raw.name.trim(),
    artist: artists || 'Unknown Artist',
    album,
    durationMs: dur > 1000 ? dur : dur * 1000,
    coverUrl: pic ? `${pic}?param=400y400` : undefined,
    qualityTag: 'HQ',
    extra: {
      songId: extId,
      source: 'netease',
      fromHotChart: true,
    },
  };
}

async function fetchNeteaseChart(playlistId: string, limit = 50): Promise<TrackItem[]> {
  const neteaseBase = (
    localStore.getState().settings.mscdNeteaseBaseUrl || 'https://zm.wwoyun.cn/'
  ).replace(/\/+$/, '');

  const endpoints = [
    `${neteaseBase}/playlist/track/all?id=${encodeURIComponent(playlistId)}&limit=${limit}&offset=0`,
    `https://music.163.com/api/v6/playlist/detail?id=${encodeURIComponent(playlistId)}&n=${limit}`,
  ];

  for (const url of endpoints) {
    const json = await fetchJsonTimeout<{
      songs?: RawNeteaseSong[];
      playlist?: { tracks?: RawNeteaseSong[] };
    }>(url, { Referer: 'https://music.163.com/', Cookie: 'os=pc; appver=2.9.7' });
    if (!json) continue;
    const rawList = Array.isArray(json.songs)
      ? json.songs
      : Array.isArray(json.playlist?.tracks)
        ? json.playlist.tracks
        : [];
    const mapped = rawList
      .map(mapNeteaseSong)
      .filter((x): x is TrackItem => Boolean(x))
      .slice(0, limit);
    if (mapped.length >= 6) return mapped;
  }
  return [];
}

async function fetchAppleChart(country: 'cn' | 'us' | 'jp' | 'kr', limit = 50): Promise<TrackItem[]> {
  const url = `https://rss.applemarketingtools.com/api/v2/${country}/music/most-played/${limit}/songs.json`;
  const json = await fetchJsonTimeout<{
    feed?: {
      results?: Array<{
        id?: string;
        name?: string;
        artistName?: string;
        artworkUrl100?: string;
      }>;
    };
  }>(url);
  const results = json?.feed?.results ?? [];
  return results
    .filter((r) => Boolean(r.id && r.name))
    .map((r) => ({
      id: `apple_chart_${country}::${r.id}`,
      pluginId: 'builtin_mscd',
      externalId: String(r.id),
      title: (r.name || '').trim(),
      artist: (r.artistName || 'Unknown Artist').trim(),
      album: '',
      durationMs: 0,
      coverUrl: (r.artworkUrl100 || '').replace('100x100bb', '400x400bb') || undefined,
      qualityTag: 'HQ',
      extra: {
        needsSourceResolve: true,
        fromHotChart: true,
      },
    }));
}

export async function fetchPcMusicHotChart(
  chartId: PcMusicHotChartId,
  forceRefresh = false,
  fallbackSearch?: (q: string) => Promise<TrackItem[]>
): Promise<PcMusicHotChartData> {
  const def = PC_MUSIC_HOT_CHARTS.find((c) => c.id === chartId) ?? PC_MUSIC_HOT_CHARTS[0];
  const cached = cache.get(def.id);
  if (!forceRefresh && cached && Date.now() - cached.updatedAt < CACHE_TTL_MS && cached.tracks.length > 0) {
    return cached;
  }

  let tracks = await fetchNeteaseChart(def.neteasePlaylistId, 50);
  let source: PcMusicHotChartData['source'] = 'netease';

  if (tracks.length < 6) {
    const appleTracks = await fetchAppleChart(def.appleCountry, 50);
    if (appleTracks.length >= 6) {
      tracks = appleTracks;
      source = 'apple';
    }
  }

  if (tracks.length === 0 && fallbackSearch) {
    const merged: TrackItem[] = [];
    const seen = new Set<string>();
    const results = await Promise.all(
      def.fallbackQueries.slice(0, 3).map((q) => fallbackSearch(q).catch(() => []))
    );
    for (const arr of results) {
      for (const t of arr) {
        const k = `${t.title.toLowerCase()}|${t.artist.toLowerCase()}`;
        if (!seen.has(k)) {
          seen.add(k);
          merged.push(t);
        }
      }
    }
    tracks = merged.slice(0, 30);
    source = 'search';
  }

  const data: PcMusicHotChartData = {
    def,
    tracks,
    updatedAt: Date.now(),
    source,
  };
  if (tracks.length > 0) cache.set(def.id, data);
  return data;
}

export async function fetchAllPcMusicHotCharts(
  forceRefresh = false,
  fallbackSearch?: (q: string) => Promise<TrackItem[]>
): Promise<PcMusicHotChartData[]> {
  return Promise.all(
    PC_MUSIC_HOT_CHARTS.map((c) =>
      fetchPcMusicHotChart(c.id, forceRefresh, fallbackSearch).catch(() => ({
        def: c,
        tracks: [],
        updatedAt: Date.now(),
        source: 'netease' as const,
      }))
    )
  );
}
