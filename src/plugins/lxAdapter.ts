import {
  MediaSourceResult,
  MusicPlugin,
  SearchTracksResult,
  TrackMeta,
} from '@/types';
import { loadSettings } from '@/db/settingsStorage';
import { searchVkeysTencent } from './builtin/qqVkeysPlugin';

interface NativeLxSandbox {
  loadScript(pluginId: string, code: string, metaJson: string): Promise<string>;
  invokeMusicUrl(
    pluginId: string,
    source: string,
    quality: string,
    musicInfoJson: string
  ): Promise<string>;
  unloadScript(pluginId: string): void;
}

function getNativeLxSandbox(): NativeLxSandbox | undefined {
  try {
    // Lazy require keeps pure-Node Jest unit tests decoupled from react-native runtime
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const RN = require('react-native') as {
      Platform?: { OS?: string };
      NativeModules?: { LxSandbox?: NativeLxSandbox };
    };
    if (RN?.Platform?.OS !== 'android' && RN?.Platform?.OS !== 'ios') {
      return undefined;
    }
    return RN.NativeModules?.LxSandbox;
  } catch {
    return undefined;
  }
}

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const LX_EVENT_NAMES = {
  request: 'request',
  inited: 'inited',
  updateAlert: 'updateAlert',
} as const;

type LxPlatform = 'tx' | 'wy' | 'kw' | 'kg' | 'mg';

interface LxSourceDecl {
  type?: string;
  actions?: string[];
  qualitys?: string[];
}

interface LxInitedPayload {
  openDevTools?: boolean;
  status?: boolean;
  sources?: Record<string, LxSourceDecl>;
}

type LxRequestHandler = (payload: {
  source: string;
  action: string;
  info: {
    type?: string;
    musicInfo: Record<string, unknown>;
  };
}) => Promise<unknown> | unknown;

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  try {
    return decodeURIComponent(escape(bin));
  } catch {
    return bin;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += BASE64_CHARS[(n >> 18) & 63];
    out += BASE64_CHARS[(n >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[n & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.max(0, (len * 3) / 4 - padding));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = BASE64_CHARS.indexOf(clean[i]);
    const c2 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c4 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    const n = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (p < out.length) out[p++] = (n >> 16) & 255;
    if (p < out.length) out[p++] = (n >> 8) & 255;
    if (p < out.length) out[p++] = n & 255;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Lightweight pure-JS Buffer shim compatible with React Native Hermes.
 */
class HermesBuffer extends Uint8Array {
  static fromInput(
    input: string | ArrayLike<number> | ArrayBuffer | Uint8Array,
    encoding = 'utf8'
  ): HermesBuffer {
    if (typeof input === 'string') {
      const enc = encoding.toLowerCase();
      if (enc === 'base64') return new HermesBuffer(base64ToBytes(input));
      if (enc === 'hex') return new HermesBuffer(hexToBytes(input));
      return new HermesBuffer(utf8ToBytes(input));
    }
    if (input instanceof Uint8Array) {
      return new HermesBuffer(input);
    }
    if (input instanceof ArrayBuffer) {
      return new HermesBuffer(new Uint8Array(input));
    }
    return new HermesBuffer(input);
  }

  static alloc(size: number): HermesBuffer {
    return new HermesBuffer(size);
  }

  static isBuffer(obj: unknown): boolean {
    return obj instanceof HermesBuffer || obj instanceof Uint8Array;
  }

  static concat(list: Uint8Array[]): HermesBuffer {
    const total = list.reduce((sum, item) => sum + item.length, 0);
    const out = new HermesBuffer(total);
    let offset = 0;
    for (const item of list) {
      out.set(item, offset);
      offset += item.length;
    }
    return out;
  }

  toString(encoding = 'utf8'): string {
    const enc = encoding.toLowerCase();
    if (enc === 'base64') return bytesToBase64(this);
    if (enc === 'hex') return bytesToHex(this);
    return bytesToUtf8(this);
  }
}

const BufferShim = Object.assign(
  function BufferCompat(input: string | Uint8Array | number[], encoding?: string) {
    return HermesBuffer.fromInput(input, encoding);
  },
  {
    from: (
      input: string | ArrayLike<number> | ArrayBuffer | Uint8Array,
      encoding?: string
    ) => HermesBuffer.fromInput(input, encoding),
    alloc: (size: number) => HermesBuffer.alloc(size),
    isBuffer: (obj: unknown) => HermesBuffer.isBuffer(obj),
    concat: (list: Uint8Array[]) => HermesBuffer.concat(list),
    byteLength: (str: string) => utf8ToBytes(str).length,
  }
);

/**
 * Pure-JS RFC 1321 MD5 implementation for Hermes (used by lx.utils.crypto.md5).
 */
export function pureMd5(input: string): string {
  const bytes = utf8ToBytes(input);
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = (F << s[i]) | (F >>> (32 - s[i]));
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return bytesToHex(out);
}

function formatInterval(durationMs?: number): string {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) return '00:00';
  const totalSec = Math.round(durationMs / 1000);
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function stableSlug(name: string, fallback?: string): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  if (ascii.length >= 3) return `lx_${ascii}`;
  if (fallback && /^[a-z0-9_-]+$/i.test(fallback)) return fallback;
  return `lx_${pureMd5(name || 'source').slice(0, 10)}`;
}

export function isLxMusicScript(code: string): boolean {
  const hasCommonJsPlugin =
    /module\.exports\s*=/.test(code) &&
    /\b(searchTracks|getMediaSource|search)\b/.test(code);
  if (hasCommonJsPlugin) return false;

  const hasLxApi =
    /\bglobalThis\.lx\b/.test(code) ||
    /\blx\.(on|send|request|EVENT_NAMES)\b/.test(code) ||
    /\bEVENT_NAMES\s*\.\s*(inited|request)\b/.test(code);
  if (hasLxApi) return true;

  // Obfuscated LX Music scripts (e.g., fish_music) hide globalThis['lx'] via string tables,
  // but always carry the standard LX JSDoc header (@name + @version) without module.exports.
  const header = code.slice(0, 1500);
  const hasLxHeader = /@name\s+/.test(header) && /@version\s+/.test(header);
  return hasLxHeader;
}

export function parseLxScriptMeta(
  code: string,
  fallbackId?: string
): {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
} {
  const header = code.slice(0, 2000);
  const grab = (tag: string): string | undefined => {
    const m = header.match(new RegExp(`@${tag}\\s+([^\\r\\n]+)`));
    return m?.[1]?.trim();
  };
  const name = grab('name') || fallbackId || 'LX Music 音源';
  const version = grab('version') || '1.0.0';
  const author = grab('author');
  const description = grab('description');
  const id = stableSlug(name, fallbackId);
  return { id, name, version, author, description };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchQQForLx(
  pluginId: string,
  query: string,
  page: number,
  limit: number
): Promise<TrackMeta[]> {
  // Primary: live vkeys QQ Music search (Tencent deprecated c.y.qq.com client_search_cp)
  try {
    const vkeysItems = await searchVkeysTencent(query, page, limit, pluginId);
    if (vkeysItems.length > 0) {
      return vkeysItems;
    }
  } catch {
    // Fall through to legacy endpoint
  }

  const url =
    `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?w=${encodeURIComponent(query)}` +
    `&p=${encodeURIComponent(String(page))}&n=${encodeURIComponent(String(limit))}` +
    `&format=json&cr=1&new_json=1`;

  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://y.qq.com/',
      },
    },
    7000
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data?: {
      song?: {
        list?: Array<{
          mid?: string;
          id?: number;
          name?: string;
          singer?: Array<{ name?: string }>;
          album?: { name?: string; mid?: string };
          interval?: number;
          file?: { media_mid?: string };
        }>;
      };
    };
  };
  const list = data?.data?.song?.list ?? [];
  return list
    .filter((s) => Boolean(s.mid && s.name))
    .map((s) => {
      const singer =
        (s.singer ?? [])
          .map((a) => a.name)
          .filter(Boolean)
          .join(' / ') || 'Unknown Artist';
      const albumMid = s.album?.mid;
      const coverUrl = albumMid
        ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`
        : undefined;
      const durationMs =
        typeof s.interval === 'number' && s.interval > 0
          ? s.interval * 1000
          : undefined;
      return {
        id: String(s.mid),
        pluginId,
        title: String(s.name),
        artist: singer,
        album: s.album?.name || undefined,
        durationMs,
        coverUrl,
        extra: {
          lxSource: 'tx',
          songmid: String(s.mid),
          mediaMid: s.file?.media_mid || String(s.mid),
          numericId: s.id,
          albumMid,
        },
      };
    });
}

async function searchNeteaseForLx(
  pluginId: string,
  query: string,
  page: number,
  limit: number
): Promise<TrackMeta[]> {
  const offset = Math.max(0, (page - 1) * limit);
  const body =
    `s=${encodeURIComponent(query)}&type=1&limit=${encodeURIComponent(String(limit))}` +
    `&offset=${encodeURIComponent(String(offset))}&total=true`;
  const res = await fetchWithTimeout(
    'https://music.163.com/api/cloudsearch/pc',
    {
      method: 'POST',
      headers: {
        'User-Agent': DESKTOP_UA,
        Referer: 'https://music.163.com/',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    },
    7000
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    result?: {
      songs?: Array<{
        id?: number;
        name?: string;
        ar?: Array<{ name?: string }>;
        al?: { name?: string; picUrl?: string };
        dt?: number;
      }>;
    };
  };
  const songs = data?.result?.songs ?? [];
  return songs
    .filter((s) => Boolean(s.id && s.name))
    .map((s) => {
      const pic = s.al?.picUrl || '';
      const coverUrl = pic
        ? pic.startsWith('http://')
          ? `https://${pic.slice(7)}`
          : pic
        : undefined;
      return {
        id: String(s.id),
        pluginId,
        title: String(s.name),
        artist:
          (s.ar ?? [])
            .map((a) => a.name)
            .filter(Boolean)
            .join(' / ') || 'Unknown Artist',
        album: s.al?.name || undefined,
        durationMs: typeof s.dt === 'number' && s.dt > 0 ? s.dt : undefined,
        coverUrl,
        extra: {
          lxSource: 'wy',
          songmid: String(s.id),
          numericId: s.id,
        },
      };
    });
}

function preferredLxQualities(declared?: string[]): string[] {
  const supported =
    declared && declared.length > 0 ? declared : ['320k', '128k', 'flac'];
  const br = loadSettings().mscdQuality ?? 320;
  const order =
    br >= 2000
      ? ['flac', 'flac24bit', '320k', '128k']
      : br >= 320
        ? ['320k', '128k', 'flac']
        : ['128k', '320k', 'flac'];
  const matched = order.filter((q) => supported.includes(q));
  return matched.length > 0 ? matched : supported.slice(0, 2);
}

function mapLxQualityTag(q: string): 'standard' | 'high' | 'lossless' {
  if (q.includes('flac') || q.includes('hires') || q.includes('master')) {
    return 'lossless';
  }
  if (q === '320k') return 'high';
  return 'standard';
}

function inferMimeType(url: string, quality: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('.flac') || quality.includes('flac')) return 'audio/flac';
  if (lower.includes('.m4a') || lower.includes('.mp4')) return 'audio/mp4';
  return 'audio/mpeg';
}

/**
 * Loads an LX Music (洛雪音乐) custom audio source script into a PRTS MusicPlugin.
 * Automatically bridges QQ Music (tx) & NetEase (wy) search + lyrics so imported LX
 * scripts work out-of-the-box in PRTS Audio Terminal.
 */
export function loadLxMusicPlugin(
  code: string,
  fallbackId?: string
): MusicPlugin {
  const meta = parseLxScriptMeta(code, fallbackId);
  const nativeSandbox = getNativeLxSandbox();

  // Android native Chromium V8 WebView path: zero Hermes runtime parser limits,
  // full ES2024 + async/await support, and non-blocking app bootstrap.
  if (nativeSandbox) {
    let nativeSources: Record<string, LxSourceDecl> | null = null;
    let loadPromise: Promise<void> | null = null;

    const ensureNativeReady = async (): Promise<void> => {
      if (nativeSources) return;
      if (!loadPromise) {
        loadPromise = nativeSandbox
          .loadScript(meta.id, code, JSON.stringify(meta))
          .then((sourcesJson) => {
            try {
              nativeSources = JSON.parse(sourcesJson || '{}') as Record<
                string,
                LxSourceDecl
              >;
            } catch {
              nativeSources = {};
            }
          })
          .catch((err) => {
            loadPromise = null;
            throw err;
          });
      }
      await loadPromise;
    };

    const getSupportedPlatforms = (): LxPlatform[] => {
      const keys = Object.keys(nativeSources ?? {});
      const supported = (['tx', 'wy', 'mg', 'kw', 'kg'] as LxPlatform[]).filter(
        (k) => keys.includes(k)
      );
      return supported.length > 0 ? supported : ['tx', 'wy'];
    };

    const invokeNativeUrl = async (
      platform: LxPlatform,
      musicInfo: Record<string, unknown>
    ): Promise<MediaSourceResult | null> => {
      await ensureNativeReady();
      const declared = nativeSources?.[platform]?.qualitys;
      const qualities = preferredLxQualities(declared);

      for (const q of qualities) {
        try {
          const url = await nativeSandbox.invokeMusicUrl(
            meta.id,
            platform,
            q,
            JSON.stringify(musicInfo)
          );
          if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
            const cleanUrl = url.trim();
            return {
              url: cleanUrl,
              quality: mapLxQualityTag(q),
              mimeType: inferMimeType(cleanUrl, q),
            };
          }
        } catch {
          // Try next quality
        }
      }
      return null;
    };

    return {
      id: meta.id,
      name: `${meta.name} [LX]`,
      version: meta.version,
      author: meta.author,
      description: meta.description || 'LX Music（洛雪音乐）自定义音源插件',
      isBuiltin: false,
      supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

      async searchTracks(
        query: string,
        page = 1,
        limit = 20
      ): Promise<SearchTracksResult> {
        const clean = query.trim();
        if (!clean) return { items: [], hasMore: false };
        await ensureNativeReady().catch(() => {});

        const platforms = getSupportedPlatforms();
        const useTx = platforms.includes('tx');
        const useWy = platforms.includes('wy');

        const [txItems, wyItems] = await Promise.all([
          useTx || !useWy
            ? searchQQForLx(meta.id, clean, page, limit).catch(() => [])
            : Promise.resolve([]),
          useWy
            ? searchNeteaseForLx(meta.id, clean, page, Math.min(limit, 12)).catch(
                () => []
              )
            : Promise.resolve([]),
        ]);

        const merged: TrackMeta[] = [];
        const maxLen = Math.max(txItems.length, wyItems.length);
        for (let i = 0; i < maxLen; i++) {
          if (txItems[i]) merged.push(txItems[i]);
          if (wyItems[i]) merged.push(wyItems[i]);
        }

        return {
          items: merged.slice(0, limit),
          hasMore: merged.length >= limit,
        };
      },

      async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
        await ensureNativeReady();
        const platforms = getSupportedPlatforms();
        const extra = (track.extra ?? {}) as Record<string, unknown>;
        const rawSource = typeof extra.lxSource === 'string' ? extra.lxSource : '';

        const musicInfo: Record<string, unknown> = {
          name: track.title,
          singer: track.artist,
          songmid: String(extra.songmid ?? track.id),
          mediaId: String(extra.mediaMid ?? extra.songmid ?? track.id),
          strMediaMid: String(extra.mediaMid ?? extra.songmid ?? track.id),
          id: extra.numericId ?? track.id,
          albumName: track.album ?? '',
          interval: formatInterval(track.durationMs),
        };

        if (
          (rawSource === 'tx' ||
            rawSource === 'wy' ||
            rawSource === 'mg' ||
            rawSource === 'kw' ||
            rawSource === 'kg') &&
          platforms.includes(rawSource)
        ) {
          const direct = await invokeNativeUrl(rawSource, musicInfo);
          if (direct) return direct;
        }

        if (platforms.includes('wy') && /^\d+$/.test(track.id)) {
          const wyDirect = await invokeNativeUrl('wy', musicInfo);
          if (wyDirect) return wyDirect;
        }

        if (platforms.includes('tx')) {
          const txMatches = await searchQQForLx(
            meta.id,
            `${track.title} ${track.artist}`.trim(),
            1,
            3
          ).catch(() => []);
          const best = txMatches[0];
          if (best) {
            const bExtra = (best.extra ?? {}) as Record<string, unknown>;
            const txResult = await invokeNativeUrl('tx', {
              name: best.title,
              singer: best.artist,
              songmid: String(bExtra.songmid ?? best.id),
              mediaId: String(bExtra.mediaMid ?? best.id),
              strMediaMid: String(bExtra.mediaMid ?? best.id),
              id: bExtra.numericId ?? best.id,
              albumName: best.album ?? '',
              interval: formatInterval(best.durationMs),
            });
            if (txResult) return txResult;
          }
        }

        return null;
      },

      async getLyric(track: TrackMeta): Promise<string | null> {
        const extra = (track.extra ?? {}) as Record<string, unknown>;
        const source = typeof extra.lxSource === 'string' ? extra.lxSource : '';

        if (source === 'tx') {
          try {
            const url =
              `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=` +
              `${encodeURIComponent(String(extra.songmid ?? track.id))}&format=json&nobase64=1`;
            const res = await fetchWithTimeout(
              url,
              {
                headers: {
                  'User-Agent': DESKTOP_UA,
                  Referer: 'https://y.qq.com/',
                },
              },
              6000
            );
            if (res.ok) {
              const data = (await res.json()) as { lyric?: string };
              if (data?.lyric?.trim()) return data.lyric.trim();
            }
          } catch {
            // Ignore
          }
        }

        if (source === 'wy' || /^\d+$/.test(track.id)) {
          try {
            const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(
              track.id
            )}&lv=1&tv=-1`;
            const res = await fetchWithTimeout(
              url,
              {
                headers: {
                  'User-Agent': DESKTOP_UA,
                  Referer: 'https://music.163.com/',
                },
              },
              6000
            );
            if (res.ok) {
              const data = (await res.json()) as { lrc?: { lyric?: string } };
              if (data?.lrc?.lyric?.trim()) return data.lrc.lyric.trim();
            }
          } catch {
            // Ignore
          }
        }

        return null;
      },
    };
  }

  let requestHandler: LxRequestHandler | null = null;
  let initedPayload: LxInitedPayload | null = null;
  let resolveInit!: () => void;
  const initPromise = new Promise<void>((res) => {
    resolveInit = res;
  });

  const lx = {
    EVENT_NAMES: LX_EVENT_NAMES,
    version: '2.0.0',
    env: 'mobile',
    currentScriptInfo: {
      name: meta.name,
      description: meta.description ?? '',
      version: meta.version,
      author: meta.author ?? '',
      homepage: '',
      rawScript: code,
    },
    on(eventName: string, handler: LxRequestHandler) {
      if (eventName === LX_EVENT_NAMES.request && typeof handler === 'function') {
        requestHandler = handler;
      }
    },
    send(eventName: string, data?: LxInitedPayload) {
      if (eventName === LX_EVENT_NAMES.inited && data) {
        initedPayload = data;
        resolveInit();
      }
      return Promise.resolve();
    },
    request(
      url: string,
      optionsOrCb?:
        | {
            method?: string;
            headers?: Record<string, string>;
            body?: unknown;
            form?: Record<string, string>;
            timeout?: number;
          }
        | ((err: Error | null, resp: unknown, body: unknown) => void),
      maybeCb?: (err: Error | null, resp: unknown, body: unknown) => void
    ) {
      const opts =
        typeof optionsOrCb === 'function' ? {} : optionsOrCb ?? {};
      const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
      const controller = new AbortController();
      const timeoutMs = Math.min(opts.timeout ?? 10000, 15000);
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const method = (opts.method ?? 'GET').toUpperCase();
      const headers: Record<string, string> = {
        'User-Agent': DESKTOP_UA,
        ...(opts.headers ?? {}),
      };

      let bodyStr: string | undefined;
      if (opts.form && typeof opts.form === 'object') {
        bodyStr = Object.entries(opts.form)
          .map(
            ([k, v]) =>
              `${encodeURIComponent(k)}=${encodeURIComponent(String(v ?? ''))}`
          )
          .join('&');
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else if (opts.body !== undefined && opts.body !== null) {
        if (typeof opts.body === 'string') {
          bodyStr = opts.body;
        } else {
          bodyStr = JSON.stringify(opts.body);
          if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json';
          }
        }
      }

      fetch(url, {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : bodyStr,
        signal: controller.signal,
        redirect: 'follow',
      })
        .then(async (res) => {
          clearTimeout(timer);
          const rawText = await res.text();
          let parsed: unknown = rawText;
          try {
            parsed = JSON.parse(rawText);
          } catch {
            // Keep raw text
          }
          const respHeaders: Record<string, string> = {};
          res.headers.forEach((v: string, k: string) => {
            respHeaders[k.toLowerCase()] = v;
          });
          const respObj = {
            statusCode: res.status,
            statusMessage: res.statusText ?? '',
            headers: respHeaders,
            body: parsed,
            raw: rawText,
          };
          cb?.(null, respObj, parsed);
        })
        .catch((err: unknown) => {
          clearTimeout(timer);
          const error = err instanceof Error ? err : new Error(String(err));
          cb?.(error, null, null);
        });

      return () => {
        clearTimeout(timer);
        controller.abort();
      };
    },
    utils: {
      buffer: {
        from: BufferShim.from,
        bufToString: (buf: Uint8Array, format = 'utf8') =>
          HermesBuffer.fromInput(buf).toString(format),
      },
      crypto: {
        md5: (str: string) => pureMd5(String(str)),
        randomBytes: (size: number) => {
          const out = new HermesBuffer(size);
          for (let i = 0; i < size; i++) {
            out[i] = Math.floor(Math.random() * 256);
          }
          return out;
        },
        aesEncrypt: () => new HermesBuffer(0),
        rsaEncrypt: () => new HermesBuffer(0),
      },
      zlib: {
        inflate: async (buf: Uint8Array) => buf,
        deflate: async (buf: Uint8Array) => buf,
      },
    },
  };

  const standardAtob = (s: string): string => {
    const bytes = base64ToBytes(s);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return bin;
  };
  const standardBtoa = (s: string): string => {
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      bytes[i] = s.charCodeAt(i) & 0xff;
    }
    return bytesToBase64(bytes);
  };

  const sandboxGlobal: Record<string, unknown> = {
    lx,
    Buffer: BufferShim,
    fetch,
    setTimeout,
    clearTimeout,
    atob: standardAtob,
    btoa: standardBtoa,
    console: {
      log: () => {},
      warn: () => {},
      error: () => {},
    },
  };
  sandboxGlobal.globalThis = sandboxGlobal;
  sandboxGlobal.window = sandboxGlobal;
  sandboxGlobal.self = sandboxGlobal;

  const runner = new Function(
    'globalThis',
    'lx',
    'window',
    'self',
    'Buffer',
    'atob',
    'btoa',
    'process',
    'require',
    'console',
    code
  );
  runner(
    sandboxGlobal,
    lx,
    sandboxGlobal,
    sandboxGlobal,
    BufferShim,
    sandboxGlobal.atob,
    sandboxGlobal.btoa,
    undefined,
    undefined,
    sandboxGlobal.console
  );

  const ensureReady = async (): Promise<void> => {
    if (initedPayload && requestHandler) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        initPromise,
        new Promise<void>((r) => {
          timer = setTimeout(r, 2500);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!requestHandler) {
      throw new Error(`LX 音源「${meta.name}」未注册 request 处理器`);
    }
  };

  const getSupportedPlatforms = (): LxPlatform[] => {
    const keys = Object.keys(initedPayload?.sources ?? {});
    const supported = (['tx', 'wy', 'mg', 'kw', 'kg'] as LxPlatform[]).filter(
      (k) => keys.includes(k)
    );
    return supported.length > 0 ? supported : ['tx', 'wy'];
  };

  const invokeMusicUrl = async (
    platform: LxPlatform,
    musicInfo: Record<string, unknown>
  ): Promise<MediaSourceResult | null> => {
    await ensureReady();
    if (!requestHandler) return null;

    const declared = initedPayload?.sources?.[platform]?.qualitys;
    const qualities = preferredLxQualities(declared);

    for (const q of qualities) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const res = await Promise.race([
          Promise.resolve(
            requestHandler({
              source: platform,
              action: 'musicUrl',
              info: {
                type: q,
                musicInfo,
              },
            })
          ),
          new Promise<never>((_, rej) => {
            timer = setTimeout(() => rej(new Error('LX musicUrl timeout')), 10000);
          }),
        ]);
        if (typeof res === 'string' && /^https?:\/\//i.test(res.trim())) {
          const url = res.trim();
          return {
            url,
            quality: mapLxQualityTag(q),
            mimeType: inferMimeType(url, q),
          };
        }
      } catch {
        // Try next quality
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    return null;
  };

  return {
    id: meta.id,
    name: `${meta.name} [LX]`,
    version: meta.version,
    author: meta.author,
    description: meta.description || 'LX Music（洛雪音乐）自定义音源插件',
    isBuiltin: false,
    supportedFeatures: ['search', 'getMediaSource', 'getLyric'],

    async searchTracks(
      query: string,
      page = 1,
      limit = 20
    ): Promise<SearchTracksResult> {
      const clean = query.trim();
      if (!clean) return { items: [], hasMore: false };
      await ensureReady();

      const platforms = getSupportedPlatforms();
      const useTx = platforms.includes('tx');
      const useWy = platforms.includes('wy');

      const [txItems, wyItems] = await Promise.all([
        useTx || !useWy
          ? searchQQForLx(meta.id, clean, page, limit).catch(() => [])
          : Promise.resolve([]),
        useWy
          ? searchNeteaseForLx(meta.id, clean, page, Math.min(limit, 12)).catch(
              () => []
            )
          : Promise.resolve([]),
      ]);

      // Put TX results first (best compatibility with fish/helloworld), interleave WY
      const merged: TrackMeta[] = [];
      const maxLen = Math.max(txItems.length, wyItems.length);
      for (let i = 0; i < maxLen; i++) {
        if (txItems[i]) merged.push(txItems[i]);
        if (wyItems[i]) merged.push(wyItems[i]);
      }

      return {
        items: merged.slice(0, limit),
        hasMore: merged.length >= limit,
      };
    },

    async getMediaSource(track: TrackMeta): Promise<MediaSourceResult | null> {
      await ensureReady();
      const platforms = getSupportedPlatforms();
      const extra = (track.extra ?? {}) as Record<string, unknown>;
      const rawSource = typeof extra.lxSource === 'string' ? extra.lxSource : '';

      const musicInfo: Record<string, unknown> = {
        name: track.title,
        singer: track.artist,
        songmid: String(extra.songmid ?? track.id),
        mediaId: String(extra.mediaMid ?? extra.songmid ?? track.id),
        strMediaMid: String(extra.mediaMid ?? extra.songmid ?? track.id),
        id: extra.numericId ?? track.id,
        albumName: track.album ?? '',
        interval: formatInterval(track.durationMs),
      };

      // 1. Direct match for tracks returned by this LX plugin
      if (
        (rawSource === 'tx' || rawSource === 'wy' || rawSource === 'mg' || rawSource === 'kw' || rawSource === 'kg') &&
        platforms.includes(rawSource)
      ) {
        const direct = await invokeMusicUrl(rawSource, musicInfo);
        if (direct) return direct;
      }

      // 2. Cross-plugin fallback: if track is from WY/MSCD, try WY directly
      if (platforms.includes('wy') && /^\d+$/.test(track.id)) {
        const wyDirect = await invokeMusicUrl('wy', musicInfo);
        if (wyDirect) return wyDirect;
      }

      // 3. Cross-plugin fallback: look up on TX by title + artist
      if (platforms.includes('tx')) {
        const txMatches = await searchQQForLx(
          meta.id,
          `${track.title} ${track.artist}`.trim(),
          1,
          3
        ).catch(() => []);
        const best = txMatches[0];
        if (best) {
          const bExtra = (best.extra ?? {}) as Record<string, unknown>;
          const txResult = await invokeMusicUrl('tx', {
            name: best.title,
            singer: best.artist,
            songmid: String(bExtra.songmid ?? best.id),
            mediaId: String(bExtra.mediaMid ?? best.id),
            strMediaMid: String(bExtra.mediaMid ?? best.id),
            id: bExtra.numericId ?? best.id,
            albumName: best.album ?? '',
            interval: formatInterval(best.durationMs),
          });
          if (txResult) return txResult;
        }
      }

      return null;
    },

    async getLyric(track: TrackMeta): Promise<string | null> {
      const extra = (track.extra ?? {}) as Record<string, unknown>;
      const source = typeof extra.lxSource === 'string' ? extra.lxSource : '';

      if (source === 'tx') {
        try {
          const url =
            `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=` +
            `${encodeURIComponent(String(extra.songmid ?? track.id))}&format=json&nobase64=1`;
          const res = await fetchWithTimeout(
            url,
            {
              headers: {
                'User-Agent': DESKTOP_UA,
                Referer: 'https://y.qq.com/',
              },
            },
            6000
          );
          if (res.ok) {
            const data = (await res.json()) as { lyric?: string };
            if (data?.lyric?.trim()) return data.lyric.trim();
          }
        } catch {
          // Ignore
        }
      }

      if (source === 'wy' || /^\d+$/.test(track.id)) {
        try {
          const url = `https://music.163.com/api/song/lyric?id=${encodeURIComponent(
            track.id
          )}&lv=1&tv=-1`;
          const res = await fetchWithTimeout(
            url,
            {
              headers: {
                'User-Agent': DESKTOP_UA,
                Referer: 'https://music.163.com/',
              },
            },
            6000
          );
          if (res.ok) {
            const data = (await res.json()) as { lrc?: { lyric?: string } };
            if (data?.lrc?.lyric?.trim()) return data.lrc.lyric.trim();
          }
        } catch {
          // Ignore
        }
      }

      return null;
    },
  };
}
