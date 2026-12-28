import { http } from '@kit.NetworkKit';
import { MusicPlugin, PluginFeature, TrackItem } from '../../model/Types';
import { upgradeHttps } from '../HttpUtil';

// 公开的 Jamendo 开发者 demo client_id（CC 授权曲库预览）。
const JAMENDO_CLIENT_ID = '56d30c95';
const UA = 'PRTS-Audio-Terminal/1.0';

async function httpGetJson<T>(url: string, timeoutMs: number = 8000): Promise<T> {
  const req = http.createHttp();
  const header: Record<string, string> = { 'User-Agent': UA };
  try {
    const options: http.HttpRequestOptions = {
      method: http.RequestMethod.GET,
      header: header,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
    };
    const res = await req.request(url, options);
    if (res.responseCode < 200 || res.responseCode >= 300) {
      throw new Error(`HTTP ${res.responseCode}`);
    }
    return JSON.parse(String(res.result)) as T;
  } finally {
    req.destroy();
  }
}

async function httpPostJson<T>(url: string, extraData: string, timeoutMs: number = 8000): Promise<T> {
  const req = http.createHttp();
  const header: Record<string, string> = {
    'User-Agent': UA,
    'Content-Type': 'application/json',
  };
  try {
    const options: http.HttpRequestOptions = {
      method: http.RequestMethod.POST,
      header: header,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
      extraData: extraData,
    };
    const res = await req.request(url, options);
    if (res.responseCode < 200 || res.responseCode >= 300) {
      throw new Error(`HTTP ${res.responseCode}`);
    }
    return JSON.parse(String(res.result)) as T;
  } finally {
    req.destroy();
  }
}

async function httpGetText(url: string, timeoutMs: number = 15000): Promise<string> {
  const req = http.createHttp();
  const header: Record<string, string> = { 'User-Agent': UA };
  try {
    const options: http.HttpRequestOptions = {
      method: http.RequestMethod.GET,
      header: header,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      expectDataType: http.HttpDataType.STRING,
    };
    const res = await req.request(url, options);
    if (res.responseCode < 200 || res.responseCode >= 300) {
      throw new Error(`HTTP ${res.responseCode}`);
    }
    return String(res.result);
  } finally {
    req.destroy();
  }
}

interface JamendoTrack {
  id?: string;
  name?: string;
  artist_name?: string;
  album_name?: string;
  duration?: number;
  album_image?: string;
  image?: string;
  audio?: string;
  audiodownload?: string;
}

interface JamendoResponse {
  results?: JamendoTrack[];
}

function mapJamendoTrack(t: JamendoTrack): TrackItem {
  const audio = t.audio || t.audiodownload || '';
  const item: TrackItem = {
    id: `jm_${t.id ?? ''}`,
    pluginId: 'builtin_jamendo',
    title: t.name || 'Unknown',
    artist: t.artist_name || 'Unknown Artist',
    album: t.album_name || '',
    durationMs: t.duration && t.duration > 0 ? Math.round(t.duration * 1000) : 0,
    coverUrl: t.album_image || t.image || '',
    audioUrl: audio,
  };
  return item;
}

class JamendoPlugin implements MusicPlugin {
  id: string = 'builtin_jamendo';
  name: string = 'Jamendo CC';
  version: string = '1.0.0';
  author: string = 'Builtin';
  description: string = 'Creative Commons 免版税独立音乐平台（开箱可用）';
  isBuiltin: boolean = true;
  supportedFeatures: PluginFeature[] = ['search', 'getMediaSource'];

  async searchTracks(query: string, page: number, limit: number): Promise<TrackItem[]> {
    const clean = query.trim();
    if (!clean) {
      return [];
    }
    const offset = (Math.max(1, page) - 1) * limit;
    const url =
      `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}` +
      `&format=json&limit=${limit}&offset=${offset}` +
      `&namesearch=${encodeURIComponent(clean)}&audioformat=mp32`;
    const payload = await httpGetJson<JamendoResponse>(url, 8000);
    const results = payload.results ?? [];
    const out: TrackItem[] = [];
    for (let i = 0; i < results.length; i++) {
      out.push(mapJamendoTrack(results[i]));
    }
    return out;
  }

  async resolvePlayUrl(track: TrackItem): Promise<string | null> {
    if (track.audioUrl && /^https?:\/\//i.test(track.audioUrl)) {
      return track.audioUrl;
    }
    const rawId = track.id.startsWith('jm_') ? track.id.slice(3) : track.id;
    const url =
      `https://api.jamendo.com/v3.0/tracks/?client_id=${JAMENDO_CLIENT_ID}` +
      `&format=json&id=${encodeURIComponent(rawId)}&audioformat=mp32`;
    const payload = await httpGetJson<JamendoResponse>(url, 8000);
    const first = payload.results && payload.results.length > 0 ? payload.results[0] : undefined;
    const audio = first?.audio || first?.audiodownload || '';
    return audio ? audio : null;
  }
}

interface ArchiveDoc {
  identifier?: string;
  title?: string;
  creator?: string | string[];
}

interface ArchiveResponseData {
  numFound?: number;
  docs?: ArchiveDoc[];
}

interface ArchiveSearchResponse {
  response?: ArchiveResponseData;
}

interface ArchiveFile {
  name?: string;
  format?: string;
  length?: string;
}

interface ArchiveMetadata {
  files?: ArchiveFile[];
}

function parseLengthToMs(length?: string): number {
  if (!length) {
    return 0;
  }
  if (length.includes(':')) {
    const parts = length.split(':').map(Number);
    if (parts.some((n: number) => Number.isNaN(n))) {
      return 0;
    }
    if (parts.length === 2) {
      return (parts[0] * 60 + parts[1]) * 1000;
    }
    if (parts.length === 3) {
      return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    }
  }
  const sec = Number(length);
  return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;
}

class InternetArchivePlugin implements MusicPlugin {
  id: string = 'builtin_internet_archive';
  name: string = 'Internet Archive';
  version: string = '1.0.0';
  author: string = 'Builtin';
  description: string = '开源公共领域与免费音频档案库（免 Key）';
  isBuiltin: boolean = true;
  supportedFeatures: PluginFeature[] = ['search', 'getMediaSource'];

  async searchTracks(query: string, page: number, limit: number): Promise<TrackItem[]> {
    const clean = query.trim();
    if (!clean) {
      return [];
    }
    const offset = (Math.max(1, page) - 1) * limit;
    const q = encodeURIComponent(
      `(${clean}) AND mediatype:(audio) AND format:(VBR MP3 OR MP3 OR Ogg Vorbis)`
    );
    const url =
      `https://archive.org/advancedsearch.php?q=${q}` +
      `&fl[]=identifier&fl[]=title&fl[]=creator` +
      `&rows=${limit}&start=${offset}&output=json`;
    const data = await httpGetJson<ArchiveSearchResponse>(url, 9000);
    const docs = data.response?.docs ?? [];
    const out: TrackItem[] = [];
    for (let i = 0; i < docs.length; i++) {
      const doc = docs[i];
      const creator = Array.isArray(doc.creator)
        ? doc.creator.join(', ')
        : (doc.creator || 'Internet Archive');
      const identifier = doc.identifier || '';
      const item: TrackItem = {
        id: `ia_${identifier}`,
        pluginId: 'builtin_internet_archive',
        title: doc.title || identifier || 'Unknown',
        artist: creator,
        album: 'Internet Archive Audio',
        durationMs: 0,
        coverUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
        audioUrl: '',
      };
      out.push(item);
    }
    return out;
  }

  async resolvePlayUrl(track: TrackItem): Promise<string | null> {
    const identifier = track.id.startsWith('ia_') ? track.id.slice(3) : track.id;
    if (!identifier) {
      return null;
    }
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;
    const data = await httpGetJson<ArchiveMetadata>(metaUrl, 9000);
    const files = data.files ?? [];
    let audioFile: ArchiveFile | undefined = undefined;
    for (let i = 0; i < files.length; i++) {
      const name = files[i].name || '';
      if (/\.mp3$/i.test(name) && !name.includes('_64kb')) {
        audioFile = files[i];
        break;
      }
    }
    if (!audioFile) {
      for (let i = 0; i < files.length; i++) {
        const name = files[i].name || '';
        if (/\.mp3$/i.test(name)) {
          audioFile = files[i];
          break;
        }
      }
    }
    if (!audioFile) {
      for (let i = 0; i < files.length; i++) {
        const name = files[i].name || '';
        if (/\.(m4a|ogg|flac)$/i.test(name)) {
          audioFile = files[i];
          break;
        }
      }
    }
    if (!audioFile || !audioFile.name) {
      return null;
    }
    return `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(audioFile.name)}`;
  }
}

interface VkeysSearchItem {
  id?: number | string;
  mid?: string;
  vid?: string;
  song?: string;
  album?: string;
  singer?: string;
  cover?: string;
  interval?: string;
}

interface VkeysSearchPayload {
  code?: number;
  data?: VkeysSearchItem[];
}

interface VkeysLinkData {
  url?: string;
}

interface VkeysLinkPayload {
  code?: number;
  data?: VkeysLinkData | null;
}

function parseVkeysInterval(raw?: string): number {
  if (!raw) {
    return 0;
  }
  const text = raw.trim();
  const minMatch = text.match(/(\d+)\s*分/);
  const secMatch = text.match(/(\d+)\s*秒/);
  if (minMatch || secMatch) {
    const m = minMatch ? Number(minMatch[1]) : 0;
    const s = secMatch ? Number(secMatch[1]) : 0;
    return (m * 60 + s) * 1000;
  }
  const colon = text.match(/(\d{1,2}):(\d{1,2})/);
  if (colon) {
    return (Number(colon[1]) * 60 + Number(colon[2])) * 1000;
  }
  const sec = Number(text);
  return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0;
}

class VkeysTencentPlugin implements MusicPlugin {
  id: string = 'builtin_vkeys_tencent';
  name: string = 'QQ音乐 (Vkeys)';
  version: string = '1.0.0';
  author: string = 'Builtin';
  description: string = 'QQ音乐搜索与直链解析（Vkeys 公益接口）';
  isBuiltin: boolean = true;
  supportedFeatures: PluginFeature[] = ['search', 'getMediaSource'];

  async searchTracks(query: string, _page: number, _limit: number): Promise<TrackItem[]> {
    const clean = query.trim();
    if (!clean) {
      return [];
    }
    const url = `https://api.vkeys.cn/v2/music/tencent?word=${encodeURIComponent(clean)}`;
    const req = http.createHttp();
    try {
      const res = await req.request(url, {
        method: http.RequestMethod.GET,
        header: { 'User-Agent': UA },
        connectTimeout: 8000,
        readTimeout: 8000,
        expectDataType: http.HttpDataType.STRING,
      });
      const body = String(res.result ?? '');
      let payload: VkeysSearchPayload;
      try {
        payload = JSON.parse(body) as VkeysSearchPayload;
      } catch {
        console.error('[Vkeys] json parse fail');
        return [];
      }
      const list = payload.data ?? [];
      console.info(`[Vkeys] code=${payload.code} items=${list.length}`);
      const out: TrackItem[] = [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const mid = item.mid ?? '';
        const title = (item.song ?? '').trim();
        if (!mid || !title) {
          continue;
        }
        out.push({
          id: `vtx_${mid}`,
          pluginId: this.id,
          title: title,
          artist: (item.singer ?? '未知歌手').trim(),
          album: (item.album ?? '').trim(),
          durationMs: parseVkeysInterval(item.interval),
          coverUrl: upgradeHttps(item.cover ?? ''),
          audioUrl: '',
          extra: { lxSource: 'tx', songmid: mid, numericId: item.id ?? '' },
        });
      }
      return out;
    } finally {
      req.destroy();
    }
  }

  async resolvePlayUrl(track: TrackItem): Promise<string | null> {
    const mid = String(track.extra?.songmid ?? '').trim();
    if (!mid) {
      return null;
    }
    const qualities: number[] = [10, 9, 8];
    for (let i = 0; i < qualities.length; i++) {
      const url =
        `https://api.vkeys.cn/music/tencent/song/link?mid=${encodeURIComponent(mid)}` +
        `&quality=${qualities[i]}`;
      try {
        const payload = await httpGetJson<VkeysLinkPayload>(url, 8000);
        const raw = payload.data?.url ?? '';
        if (raw && /^https?:\/\//i.test(raw)) {
          return upgradeHttps(raw);
        }
      } catch {
        // 该档失败则降档重试
      }
    }
    return null;
  }
}

interface OiapiKuwoItem {
  song?: string;
  singer?: string;
  time?: string;
  album?: string;
  rid?: string;
  picture?: string;
}

interface OiapiKuwoSearchData {
  items?: OiapiKuwoItem[];
}

interface OiapiKuwoSearchPayload {
  code?: number;
  message?: string;
  data?: OiapiKuwoSearchData;
}

interface OiapiKuwoLinkData {
  url?: string;
}

interface OiapiKuwoLinkPayload {
  code?: number;
  data?: OiapiKuwoLinkData | null;
}

function parseKuwoSeconds(raw?: string): number {
  if (!raw) {
    return 0;
  }
  const n = Number(raw.trim());
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
}

function kuwoNumericId(rid?: string): string {
  if (!rid) {
    return '';
  }
  const m = rid.match(/\d+/);
  return m ? m[0] : '';
}

class OiapiKuwoPlugin implements MusicPlugin {
  id: string = 'builtin_oiapi_kuwo';
  name: string = '酷我 (OIAPI)';
  version: string = '1.0.0';
  author: string = 'Builtin';
  description: string = '酷我音乐搜索与直链解析（OIAPI 公益接口）';
  isBuiltin: boolean = true;
  supportedFeatures: PluginFeature[] = ['search', 'getMediaSource'];

  async searchTracks(query: string, _page: number, _limit: number): Promise<TrackItem[]> {
    const clean = query.trim();
    if (!clean) {
      return [];
    }
    try {
      const payload = await httpPostJson<OiapiKuwoSearchPayload>(
        'https://oiapi.net/api/Kuwo', JSON.stringify({ msg: clean, limit: 20, page: 1 }), 8000);
      const list = payload.data?.items ?? [];
      console.info(`[OiapiKuwo] code=${payload.code} items=${list.length}`);
      const out: TrackItem[] = [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const title = (item.song ?? '').trim();
        const rid = (item.rid ?? '').trim();
        if (!title) {
          continue;
        }
        out.push({
          id: `kw_${kuwoNumericId(rid) || i}`,
          pluginId: this.id,
          title: title,
          artist: (item.singer ?? '未知歌手').trim(),
          album: (item.album ?? '').trim(),
          durationMs: parseKuwoSeconds(item.time),
          coverUrl: upgradeHttps(item.picture ?? ''),
          audioUrl: '',
          extra: { kw: clean, pos: i + 1, rid: rid },
        });
      }
      return out;
    } catch {
      console.error('[OiapiKuwo] search fail');
      return [];
    }
  }

  async resolvePlayUrl(track: TrackItem): Promise<string | null> {
    const rid = track.extra?.rid ?? '';
    const num = kuwoNumericId(rid);
    // 1) 海棠取流（按酷我 rid，独立 id 稳定）
    if (num) {
      try {
        const p = await httpGetJson<OiapiKuwoLinkPayload>(
          `https://musicapi.haitangw.net/music/kw.php?id=${encodeURIComponent(num)}`, 8000);
        const raw = p.data?.url ?? '';
        if (raw && /^https?:\/\//i.test(raw)) {
          return upgradeHttps(raw);
        }
      } catch {
        // 回退 OIAPI 自身解析
      }
    }
    // 2) OIAPI 按关键词 + 序号解析
    const kw = track.extra?.kw ?? '';
    const pos = track.extra?.pos ?? 0;
    if (kw && pos > 0) {
      try {
        const p = await httpPostJson<OiapiKuwoLinkPayload>(
          'https://oiapi.net/api/Kuwo', JSON.stringify({ msg: kw, n: pos, br: 2 }), 8000);
        const raw = p.data?.url ?? '';
        if (raw && /^https?:\/\//i.test(raw)) {
          return upgradeHttps(raw);
        }
      } catch {
        // 无可用流
      }
    }
    return null;
  }
}

export const vkeysTencentPlugin: MusicPlugin = new VkeysTencentPlugin();
export const oiapiKuwoPlugin: MusicPlugin = new OiapiKuwoPlugin();
export const jamendoPlugin: MusicPlugin = new JamendoPlugin();
export const internetArchivePlugin: MusicPlugin = new InternetArchivePlugin();

export { httpGetText };
