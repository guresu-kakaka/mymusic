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

  // 1) 官方试听标记：完整可播歌曲不会返回 freeTrialInfo，只要 end>0 即视为试听片段。
  const trial = data.freeTrialInfo;
  if (trial && Number(trial.end) > 0) {
    return true;
  }

  // 2) 返回时长（毫秒）明显短于搜索元数据；阈值放宽到 35%，避免元数据偏差误伤。
  const gotMs = Number(data.time ?? 0);
  if (totalMs > 0 && gotMs > 0 && gotMs < totalMs * 0.35) {
    return true;
  }

  // 3) 文件大小辅助：320kbps 约 40KB/s，不足预期 20% 才视为片段（放宽以兼容 128k/VBR）。
  const size = Number(data.size ?? 0);
  if (totalMs > 0 && size > 0) {
    const expectedBytes = (totalMs / 1000) * 40000;
    if (size < expectedBytes * 0.2) {
      return true;
    }
  }

  return false;
}

/** 单个取流端点的诊断信息，用于失败时在错误条/日志中定位是接口故障还是试听。 */
export interface MscdEndpointDiag {
  name: string;
  ok: boolean;
  status: number;
  ms: number;
  detail: string;
}

export interface MscdResolveResult {
  urls: string[];
  diag: MscdEndpointDiag[];
}

interface EndpointResult {
  status: number;
  detail: string;
  url?: string;
}

/**
 * 按优先级返回可播放的候选直链与逐端点诊断。播放层会在 prepared 后用真实时长
 * 二次校验，试听/截断候选会被自动跳过并尝试下一个。
 */
export async function resolveMscdAudioCandidatesDetailed(
  track: TrackItem,
  settings: AppSettings
): Promise<MscdResolveResult> {
  if (track.pluginId === 'builtin_podcast' && track.audioUrl) {
    return {
      urls: [track.audioUrl],
      diag: [{ name: 'podcast', ok: true, status: 200, ms: 0, detail: 'direct audioUrl' }],
    };
  }

  const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
  const neteaseBase = normalizeBase(settings.mscdNeteaseBaseUrl, 'https://zm.wwoyun.cn/');
  const br = settings.mscdQuality || 320;
  const brLevel = br >= 2000 ? 999000 : br >= 320 ? 320000 : br >= 192 ? 192000 : 128000;

  const candidates: string[] = [];
  const diag: MscdEndpointDiag[] = [];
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

  const runEndpoint = async (
    name: string,
    fn: () => Promise<EndpointResult | null>
  ): Promise<void> => {
    const started = Date.now();
    try {
      const r = await fn();
      const ms = Date.now() - started;
      if (r) {
        diag.push({
          name,
          ok: r.status >= 200 && r.status < 300,
          status: r.status,
          ms,
          detail: r.detail,
        });
        if (r.url) {
          push(r.url);
        }
      } else {
        diag.push({ name, ok: false, status: 0, ms, detail: 'empty response' });
      }
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      diag.push({ name, ok: false, status: 0, ms: Date.now() - started, detail: msg });
    }
  };

  const describeItem = (item: NeteaseUrlDataItem | undefined, trial: boolean): string => {
    if (!item) {
      return 'data empty';
    }
    return `fee=${item.fee ?? '-'} time=${item.time ?? 0} size=${item.size ?? 0} ` +
      `trialEnd=${item.freeTrialInfo?.end ?? 0} trial=${trial ? 1 : 0} url=${item.url ? 'yes' : 'no'}`;
  };

  // 1. NetEase /song/url（拒绝试听片段）
  await runEndpoint('wwoyun/song/url', async (): Promise<EndpointResult | null> => {
    const url = `${neteaseBase}song/url?id=${encodeURIComponent(track.id)}&br=${brLevel}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { status: res.statusCode, detail: `HTTP ${res.statusCode} ${res.body.slice(0, 120)}` };
    }
    const payload = JSON.parse(res.body) as NeteaseUrlPayload;
    const item = payload.data && payload.data.length > 0 ? payload.data[0] : undefined;
    const trial = isTrialAudio(item, track);
    if (!trial && item?.url) {
      return { status: res.statusCode, detail: describeItem(item, false), url: item.url };
    }
    return { status: res.statusCode, detail: describeItem(item, trial) };
  });

  // 2. NetEase /song/url/v1（部分后端支持，同样拒绝试听）
  await runEndpoint('wwoyun/song/url/v1', async (): Promise<EndpointResult | null> => {
    const level = br >= 2000 ? 'lossless' : br >= 320 ? 'exhigh' : 'standard';
    const url = `${neteaseBase}song/url/v1?id=${encodeURIComponent(track.id)}&level=${level}`;
    const res = await httpRequestText(url, http.RequestMethod.GET, undefined, undefined, 7000);
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { status: res.statusCode, detail: `HTTP ${res.statusCode} ${res.body.slice(0, 120)}` };
    }
    const payload = JSON.parse(res.body) as NeteaseUrlPayload;
    const item = payload.data && payload.data.length > 0 ? payload.data[0] : undefined;
    const trial = isTrialAudio(item, track);
    if (!trial && item?.url) {
      return { status: res.statusCode, detail: describeItem(item, false), url: item.url };
    }
    return { status: res.statusCode, detail: describeItem(item, trial) };
  });

  // 3. Meting 302 直链（AVPlayer 跟随重定向；播放层用真实时长二次校验）
  const sep = metingBase.includes('?') ? '&' : '?';
  push(`${metingBase}${sep}server=netease&type=url&id=${encodeURIComponent(track.id)}&br=${br}`);
  diag.push({
    name: 'meting/302',
    ok: true,
    status: 0,
    ms: 0,
    detail: 'queued (AVPlayer follows redirect)',
  });

  return { urls: candidates, diag };
}

/** 兼容旧调用：仅返回候选直链。 */
export async function resolveMscdAudioCandidates(
  track: TrackItem,
  settings: AppSettings
): Promise<string[]> {
  const result = await resolveMscdAudioCandidatesDetailed(track, settings);
  return result.urls;
}

// 兼容旧调用：返回第一个候选
export async function resolveMscdAudioUrl(
  track: TrackItem,
  settings: AppSettings
): Promise<string> {
  const list = await resolveMscdAudioCandidates(track, settings);
  return list.length > 0 ? list[0] : '';
}

function normLyricText(raw: string): string {
  return (raw ?? '').toLowerCase().replace(/[\s\(\)（）\[\]【】\-\_·,，.。!！?？'"]/g, '');
}

// 去掉破折号后的影视/专辑后缀、各类括号（Live/电台/粤语版/翻自…等）与书名号，取核心歌名用于跨源匹配。
function coreTitle(raw: string): string {
  let text = (raw ?? '');
  // 先取第一个破折号/竖线前的主标题，丢弃“-《你很》电影片头曲”这类描述后缀
  const parts = text.split(/[-—–|｜]/);
  text = parts[0] ?? text;
  // 去各类括号及内部内容
  text = text.replace(/[（(【\[〈「"][^（）()【】\[\]〈「」」]*[）)】\]〉」"]/g, '');
  // 去书名号《》〈〉及内部内容
  text = text.replace(/《[^》]*》/g, '').replace(/〈[^〉]*〉/g, '');
  text = text.replace(/[\s\-_·,，.。!！?？]/g, '');
  return text.trim().toLowerCase();
}

function lyricMatchScore(targetTitle: string, targetArtist: string, cand: TrackItem): number {
  const tCore = coreTitle(targetTitle);
  const cCore = coreTitle(cand.title);
  if (!tCore || !cCore) {
    return 0;
  }
  let score = 0;
  if (tCore === cCore) {
    score = 2;
  } else if (tCore.includes(cCore) || cCore.includes(tCore)) {
    // 较短核心词长度 >= 2，避免单字误配
    const short = Math.min(tCore.length, cCore.length);
    if (short >= 2) {
      score = 1;
    }
  }
  if (score === 0) {
    return 0;
  }
  const aNorm = normLyricText(targetArtist);
  const cArt = normLyricText(cand.artist);
  if (aNorm && cArt) {
    if (aNorm === cArt) {
      score += 2;
    } else if (aNorm.includes(cArt) || cArt.includes(aNorm)) {
      score += 1;
    }
  }
  return score;
}

// 按网易歌曲 id 取歌词：先直连网易歌词接口，空则回退配置的 Meting 后端。
async function fetchLyricById(netEaseId: string, settings: AppSettings): Promise<LyricLine[]> {
  if (!netEaseId) {
    return [];
  }
  try {
    const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(netEaseId)}&lv=1&kv=1&tv=-1`;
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
    // 继续 Meting 回退
  }

  try {
    const metingBase = normalizeBase(settings.mscdMetingBaseUrl, 'https://api.qijieya.cn/meting/');
    const sep = metingBase.includes('?') ? '&' : '?';
    const lrcUrl = `${metingBase}${sep}server=netease&type=lrc&id=${encodeURIComponent(netEaseId)}`;
    const res = await httpRequestText(lrcUrl, http.RequestMethod.GET, undefined, undefined, 6000);
    if (res.statusCode >= 200 && res.statusCode < 300 && res.body.trim()) {
      return parseLrc(res.body);
    }
  } catch {
    // 忽略
  }
  return [];
}

export async function fetchTrackLyrics(
  track: TrackItem,
  settings: AppSettings
): Promise<LyricLine[]> {
  if (track.pluginId === 'builtin_podcast') {
    return [];
  }
  console.info(`[LyricFallback] start plugin=${track.pluginId} id=${track.id} title=${track.title} artist=${track.artist}`);

  // MSCD 曲目 id 即网易歌曲 id，直接按 id 取词。
  if (track.pluginId === 'builtin_mscd') {
    return fetchLyricById(track.id, settings);
  }

  // 非网易源（QQ音乐/酷我等）自带 id 查不到歌词：按歌名在网易曲库检索同曲，复用其歌词。
  try {
    console.info(`[LyricFallback] enter search fallback`);
    const query = coreTitle(track.title) || track.title;
    const candidates = await searchMscdTracks(query, settings, 10, 0);
    console.info(`[LyricFallback] candidates=${candidates.length}`);
    let best: TrackItem | null = null;
    let bestScore = 0;
    for (let i = 0; i < candidates.length; i++) {
      const score = lyricMatchScore(track.title, track.artist, candidates[i]);
      if (score > bestScore) {
        bestScore = score;
        best = candidates[i];
      }
    }
    if (best && bestScore >= 2) {
      console.info(`[LyricFallback] best id=${best.id} score=${bestScore}`);
      const fallback = await fetchLyricById(best.id, settings);
      console.info(`[LyricFallback] fallback lines=${fallback.length}`);
      if (fallback.length > 0) {
        return fallback;
      }
    } else {
      console.info(`[LyricFallback] no match bestScore=${bestScore}`);
    }
  } catch (e) {
    console.error(`[LyricFallback] error ${String(e)}`);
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
