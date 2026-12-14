import { http } from '@kit.NetworkKit';
import { AppSettings, LyricLine, TrackItem } from '../model/Types';
import { httpRequestText, upgradeHttps } from './HttpUtil';

interface NeteaseArtistObj {
  name?: string;
}

interface NeteaseAlbumObj {
  name?: string;
  picUrl?: string;
}

interface NeteaseSongObj {
  id?: number | string;
  name?: string;
  title?: string;
  ar?: NeteaseArtistObj[];
  artists?: NeteaseArtistObj[];
  al?: NeteaseAlbumObj;
  album?: NeteaseAlbumObj;
  dt?: number;
  duration?: number;
}

interface NeteaseSearchPayload {
  result?: {
    songs?: NeteaseSongObj[];
  };
}

interface NeteaseUrlDataItem {
  url?: string;
}

interface NeteaseUrlPayload {
  data?: NeteaseUrlDataItem[];
}

interface NeteaseLyricPayload {
  lrc?: {
    lyric?: string;
  };
}

function normalizeBase(raw: string, fallback: string): string {
  const clean = upgradeHttps(raw || fallback);
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    return fallback;
  }
  return clean.endsWith('/') ? clean : clean + '/';
}

function mapSongToTrack(raw: NeteaseSongObj): TrackItem | null {
  const id = raw.id !== undefined ? String(raw.id).trim() : '';
  const title = (raw.name ?? raw.title ?? '').trim();
  if (!id || !title) {
    return null;
  }

  const artistList = raw.ar ?? raw.artists ?? [];
  const names: string[] = [];
  for (let i = 0; i < artistList.length; i++) {
    const n = artistList[i].name?.trim() ?? '';
    if (n) {
      names.push(n);
    }
  }
  const artist = names.length > 0 ? names.join(' / ') : '未知歌手';
  const albumObj = raw.al ?? raw.album;
  const album = albumObj?.name?.trim() ?? '';
  const coverUrl = albumObj?.picUrl ? upgradeHttps(albumObj.picUrl) : '';
  const rawDur = Number(raw.dt ?? raw.duration ?? 0);
  const durationMs = rawDur > 10000 ? Math.round(rawDur) : Math.round(rawDur * 1000);

  return {
    id: id,
    pluginId: 'builtin_mscd',
    title: title,
    artist: artist,
    album: album,
    durationMs: durationMs > 0 ? durationMs : 0,
    coverUrl: coverUrl,
    audioUrl: '',
  };
}

export async function searchMscdTracks(
  query: string,
  settings: AppSettings,
  limit: number = 20
): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) {
    return [];
  }

  // 1. Direct fast NetEase PC CloudSearch
  try {
    const form =
      `s=${encodeURIComponent(clean)}&type=1&limit=${limit}&offset=0&total=true`;
    const res = await httpRequestText(
      'https://music.163.com/api/cloudsearch/pc',
      http.RequestMethod.POST,
      {
        'Referer': 'https://music.163.com/',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      form,
      7000
    );
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const parsed = JSON.parse(res.body) as NeteaseSearchPayload;
      const songs = parsed.result?.songs ?? [];
      const out: TrackItem[] = [];
      for (let i = 0; i < songs.length; i++) {
        const mapped = mapSongToTrack(songs[i]);
        if (mapped) {
          out.push(mapped);
        }
      }
      if (out.length > 0) {
        return out;
      }
    }
  } catch {
    // Fall through to configured NetEase API backend
  }

  // 2. Fallback: configured NetEase API backend (e.g. zm.wwoyun.cn)
  try {
    const base = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/');
    const url = `${base}cloudsearch?keywords=${encodeURIComponent(clean)}&type=1&limit=${limit}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 8000);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const parsed = JSON.parse(res.body) as NeteaseSearchPayload;
      const songs = parsed.result?.songs ?? [];
      const out: TrackItem[] = [];
      for (let i = 0; i < songs.length; i++) {
        const mapped = mapSongToTrack(songs[i]);
        if (mapped) {
          out.push(mapped);
        }
      }
      return out;
    }
  } catch {
    // Return empty
  }

  return [];
}

export async function resolveMscdAudioUrl(
  track: TrackItem,
  settings: AppSettings
): Promise<string> {
  if (track.pluginId === 'builtin_podcast' && track.audioUrl) {
    return track.audioUrl;
  }

  const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
  const neteaseBase = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/');
  const br = settings.mscdQuality || 320;
  const brLevel = br >= 2000 ? 999000 : br >= 320 ? 320000 : br >= 192 ? 192000 : 128000;

  // 1. Try NetEase API /song/url
  try {
    const url = `${neteaseBase}song/url?id=${encodeURIComponent(track.id)}&br=${brLevel}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const payload = JSON.parse(res.body) as NeteaseUrlPayload;
      const found = payload.data && payload.data.length > 0 ? payload.data[0].url : '';
      if (found && found.startsWith('http')) {
        return upgradeHttps(found);
      }
    }
  } catch {
    // Continue to Meting redirect URL
  }

  // 2. Direct Meting redirect URL (AVPlayer follows 302 cleanly)
  const sep = metingBase.includes('?') ? '&' : '?';
  return `${metingBase}${sep}server=netease&type=url&id=${encodeURIComponent(track.id)}&br=${br}`;
}

export async function fetchTrackLyrics(
  track: TrackItem,
  settings: AppSettings
): Promise<LyricLine[]> {
  if (track.pluginId === 'builtin_podcast') {
    return [];
  }

  // 1. Direct NetEase lyric API
  try {
    const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(track.id)}&lv=1&tv=-1`;
    const res = await httpRequestText(
      url,
      http.RequestMethod.GET,
      { 'Referer': 'https://music.163.com/' },
      undefined,
      6000
    );
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const data = JSON.parse(res.body) as NeteaseLyricPayload;
      const rawLrc = data.lrc?.lyric ?? '';
      if (rawLrc.trim()) {
        return parseLrc(rawLrc);
      }
    }
  } catch {
    // Try Meting LRC fallback
  }

  try {
    const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
    const sep = metingBase.includes('?') ? '&' : '?';
    const lrcUrl = `${metingBase}${sep}server=netease&type=lrc&id=${encodeURIComponent(track.id)}`;
    const res = await httpRequestText(lrcUrl, http.RequestMethod.GET, undefined, undefined, 6000);
    if (res.statusCode >= 200 && res.statusCode < 300 && res.body.trim()) {
      return parseLrc(res.body);
    }
  } catch {
    // Ignore
  }

  return [];
}

export function parseLrc(raw: string): LyricLine[] {
  if (!raw) {
    return [];
  }
  const lines = raw.split(/\r?\n/);
  const result: LyricLine[] = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      continue;
    }
    const text = line.replace(timeRegex, '').trim();
    if (!text) {
      continue;
    }
    timeRegex.lastIndex = 0;
    let match = timeRegex.exec(line);
    while (match !== null) {
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracStr = match[3] ?? '0';
      const ms = fracStr.length === 2 ? Number(fracStr) * 10 : Number(fracStr);
      result.push({
        timeMs: min * 60000 + sec * 1000 + ms,
        text: text,
      });
      match = timeRegex.exec(line);
    }
  }

  result.sort((a, b) => a.timeMs - b.timeMs);
  return result;
}
