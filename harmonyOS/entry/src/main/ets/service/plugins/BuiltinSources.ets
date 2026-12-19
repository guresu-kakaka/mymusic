import { i18n } from '../I18n';
import { http } from '@kit.NetworkKit';
import { MusicPlugin, PluginFeature, TrackItem } from '../../model/Types';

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
  get description(): string {
    return i18n.str($r('app.string.builtin_001'));
  }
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
  get description(): string {
    return i18n.str($r('app.string.builtin_002'));
  }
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

export const jamendoPlugin: MusicPlugin = new JamendoPlugin();
export const internetArchivePlugin: MusicPlugin = new InternetArchivePlugin();

export { httpGetText };
