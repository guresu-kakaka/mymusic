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

interface NeteaseSearchResult {
  songs?: NeteaseSongObj[];
}

interface NeteaseSearchPayload {
  result?: NeteaseSearchResult;
}

interface NeteaseTrialInfo {
  start?: number;
  end?: number;
}

interface NeteaseUrlDataItem {
  url?: string;
  time?: number;
  size?: number;
  fee?: number;
  freeTrialInfo?: NeteaseTrialInfo | null;
}

interface NeteaseUrlPayload {
  data?: NeteaseUrlDataItem[];
}

interface NeteaseLyricBody {
  lyric?: string;
}

interface NeteaseLyricPayload {
  lrc?: NeteaseLyricBody;
  tlyric?: NeteaseLyricBody;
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
  limit: number = 20,
  offset: number = 0
): Promise<TrackItem[]> {
  const clean = query.trim();
  if (!clean) {
    return [];
  }

  // 1. Direct fast NetEase PC CloudSearch
  try {
    const form =
      `s=${encodeURIComponent(clean)}&type=1&limit=${limit}&offset=${offset}&total=true`;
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
    const url = `${base}cloudsearch?keywords=${encodeURIComponent(clean)}&type=1&limit=${limit}&offset=${offset}`;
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

/**
 * 判断 /song/url 返回的是否为版权试听片段（30/45 秒）。
 * 网易对 fee=1 的版权歌会返回非空 url，但带 freeTrialInfo 且 time/size 明显偏小，
 * 不能只判断 url 是否存在。
 */
function isTrialAudio(data: NeteaseUrlDataItem | undefined, track: TrackItem): boolean {
  if (!data || !data.url) {
    return true;
  }
  const totalMs = track.durationMs && track.durationMs > 0 ? track.durationMs : 0;

  // 1) 明确的试听标记：freeTrialInfo.end 为试听结束秒数
  const trial = data.freeTrialInfo;
  if (trial && Number(trial.end) > 0) {
    const start = Number(trial.start ?? 0);
    const trialMs = Math.max(0, Number(trial.end) - start) * 1000;
    if (totalMs <= 0 || trialMs < totalMs * 0.6) {
      return true;
    }
  }

  // 2) 返回时长（毫秒）明显短于搜索元数据
  const gotMs = Number(data.time ?? 0);
  if (totalMs > 0 && gotMs > 0 && gotMs < totalMs * 0.6) {
    return true;
  }

  // 3) 文件大小辅助：320kbps 约 40KB/s，不足预期 30% 视为片段（阈值放宽以免误伤 128k）
  const size = Number(data.size ?? 0);
  if (totalMs > 0 && size > 0) {
    const expectedBytes = (totalMs / 1000) * 40000;
    if (size < expectedBytes * 0.3) {
      return true;
    }
  }

  return false;
}

/**
 * 按优先级返回可播放的候选直链。播放层会在 prepared 后用真实时长二次校验，
 * 试听/截断候选会被自动跳过并尝试下一个。
 */
export async function resolveMscdAudioCandidates(
  track: TrackItem,
  settings: AppSettings
): Promise<string[]> {
  if (track.pluginId === 'builtin_podcast' && track.audioUrl) {
    return [track.audioUrl];
  }

  const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
  const neteaseBase = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/');
  const br = settings.mscdQuality || 320;
  const brLevel = br >= 2000 ? 999000 : br >= 320 ? 320000 : br >= 192 ? 192000 : 128000;

  const candidates: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string): void => {
    if (!raw || !raw.startsWith('http')) {
      return;
    }
    const url = upgradeHttps(raw);
    if (!seen.has(url)) {
      seen.add(url);
      candidates.push(url);
    }
  };

  // 1. NetEase /song/url（拒绝试听片段）
  try {
    const url = `${neteaseBase}song/url?id=${encodeURIComponent(track.id)}&br=${brLevel}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const payload = JSON.parse(res.body) as NeteaseUrlPayload;
      const item = payload.data && payload.data.length > 0 ? payload.data[0] : undefined;
      if (item && !isTrialAudio(item, track)) {
        push(item.url ?? '');
      }
    }
  } catch {
    // Continue to v1 / meting
  }

  // 2. NetEase /song/url/v1（部分后端支持，同样拒绝试听）
  try {
    const level = br >= 2000 ? 'lossless' : br >= 320 ? 'exhigh' : 'standard';
    const url = `${neteaseBase}song/url/v1?id=${encodeURIComponent(track.id)}&level=${level}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const payload = JSON.parse(res.body) as NeteaseUrlPayload;
      const item = payload.data && payload.data.length > 0 ? payload.data[0] : undefined;
      if (item && !isTrialAudio(item, track)) {
        push(item.url ?? '');
      }
    }
  } catch {
    // Continue to Meting redirect URL
  }

  // 3. Meting 302 直链（AVPlayer 跟随重定向；播放层用真实时长二次校验）
  const sep = metingBase.includes('?') ? '&' : '?';
  push(`${metingBase}${sep}server=netease&type=url&id=${encodeURIComponent(track.id)}&br=${br}`);

  return candidates;
}

// 兼容旧调用：返回第一个候选
export async function resolveMscdAudioUrl(
  track: TrackItem,
  settings: AppSettings
): Promise<string> {
  const list = await resolveMscdAudioCandidates(track, settings);
  return list.length > 0 ? list[0] : '';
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
    const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(track.id)}&lv=1&kv=1&tv=-1`;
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
        const lines = parseLrc(rawLrc);
        const transRaw = data.tlyric?.lyric ?? '';
        if (transRaw.trim()) {
          mergeTranslation(lines, parseLrc(transRaw));
        }
        return lines;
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

// 将翻译歌词按时间戳对齐到原文行：优先精确匹配，否则取 600ms 内最近的一行。
function mergeTranslation(original: LyricLine[], translated: LyricLine[]): void {
  if (original.length === 0 || translated.length === 0) {
    return;
  }
  const exact = new Map<number, string>();
  for (let i = 0; i < translated.length; i++) {
    exact.set(translated[i].timeMs, translated[i].text);
  }
  for (let i = 0; i < original.length; i++) {
    const t = original[i].timeMs;
    let matched: string | undefined = exact.get(t);
    if (matched === undefined) {
      let bestTime = -1;
      let bestDiff = 600;
      for (let j = 0; j < translated.length; j++) {
        const diff = Math.abs(translated[j].timeMs - t);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestTime = translated[j].timeMs;
        }
      }
      if (bestTime >= 0) {
        matched = exact.get(bestTime);
      }
    }
    if (matched !== undefined && matched.length > 0) {
      original[i].translated = matched;
    }
  }
}
